import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { assets, books, chapterRevisions, chapters, db } from "@semai-tuai/db";
import { countWordsFromMarkdown, jsonToMarkdown, markdownToJson } from "@semai-tuai/editor-schema";
import { getStorage } from "@semai-tuai/storage";
import type { Job } from "bullmq";
import { XMLParser } from "fast-xml-parser";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { workerConfig } from "./config";
import { runCommand, tailOutput } from "./tools";

export interface ImportEpubJobData {
  uploadKey: string;
  userId: string;
  filename: string;
  /** "pending" when the importer's books need approval. */
  status: string;
}

const storage = getStorage();
const MAX_UNPACKED_BYTES = 400 * 1024 * 1024;
const MAX_ENTRIES = 5000;
const MAX_CHAPTERS = 500;

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", removeNSPrefix: true });
type Node = Record<string, unknown>;

const asNode = (value: unknown): Node => (typeof value === "object" && value !== null ? (value as Node) : {});
const asList = (value: unknown): unknown[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);
const textOf = (value: unknown): string => {
  const first = asList(value)[0];
  const text = typeof first === "object" ? asNode(first)["#text"] : first;
  return text === undefined || text === null ? "" : String(text).trim();
};

/** EPUB descriptions are often HTML; the app shows and exports them as text. */
const plainText = (html: string): string =>
  html.replace(/<\/(p|div|li)>|<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "").replace(/\n\s*\n+/g, "\n\n").trim();

/** Resolves an href inside the archive; never leaves the archive root. */
const resolveHref = (fromFile: string, href: string): string =>
  path.posix.join(path.posix.dirname(fromFile), decodeURIComponent(href.split("#")[0] ?? "")).replace(/^(\.\.\/)+/, "");

function unpack(bytes: Uint8Array): Map<string, Uint8Array> {
  let total = 0;
  let entries = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      total += file.originalSize;
      entries += 1;
      if (total > MAX_UNPACKED_BYTES || entries > MAX_ENTRIES) throw new Error("EPUB terlalu besar untuk diimpor");
      return true;
    },
  });
  return new Map(Object.entries(files));
}

export async function processImportEpub(job: Job<ImportEpubJobData>): Promise<{ bookId: string; chapters: number }> {
  const { uploadKey, userId, filename, status } = job.data;
  const bookId = crypto.randomUUID();
  const workDir = storage.absolutePath(storage.tempKey("import-epub"));
  try {
    const files = unpack(new Uint8Array(await readFile(storage.absolutePath(uploadKey))));
    const read = (name: string): string => {
      const data = files.get(name);
      if (!data) throw new Error(`EPUB tidak valid: ${name} tidak ada`);
      return new TextDecoder().decode(data);
    };
    if (files.has("META-INF/encryption.xml") && /EncryptedData/.test(read("META-INF/encryption.xml"))) {
      const algorithms = read("META-INF/encryption.xml").match(/Algorithm="[^"]+"/g) ?? [];
      // Font obfuscation is harmless; anything else means the content is DRM protected.
      if (algorithms.some((item) => !/idpf\.org\/2008\/embedding|ns\.adobe\.com\/pdf\/enc/.test(item))) {
        throw new Error("EPUB ini dilindungi DRM dan tidak dapat diimpor");
      }
    }

    const container = asNode(xml.parse(read("META-INF/container.xml")).container);
    const opfPath = String(asNode(asList(asNode(container.rootfiles).rootfile)[0])["@full-path"] ?? "");
    const opf = asNode(xml.parse(read(opfPath)).package);
    const metadata = asNode(opf.metadata);
    const manifest = new Map(
      asList(asNode(opf.manifest).item).map((item) => {
        const node = asNode(item);
        return [String(node["@id"]), node] as const;
      }),
    );

    await mkdir(workDir, { recursive: true });
    const assetByPath = new Map<string, string>();
    const assetRows: (typeof assets.$inferInsert)[] = [];
    const importImage = async (name: string, alt: string): Promise<string | null> => {
      const existing = assetByPath.get(name);
      if (existing) return existing;
      const data = files.get(name);
      if (!data || !/\.(jpe?g|png|gif|webp)$/i.test(name)) return null;
      const image = await sharp(data).rotate().webp({ quality: 90 }).toBuffer({ resolveWithObject: true }).catch(() => null);
      if (!image) return null;
      const id = crypto.randomUUID();
      const storageKey = `assets/${bookId}/${id}.webp`;
      await storage.writeBytes(storageKey, image.data);
      assetRows.push({ id, bookId, storageKey, mimeType: "image/webp", width: image.info.width, height: image.info.height, alt: alt.slice(0, 300) });
      assetByPath.set(name, `asset://${id}`);
      return `asset://${id}`;
    };

    // EPUB 3 marks the cover on the manifest item; EPUB 2 points to it from a <meta name="cover">.
    const coverId = asList(metadata.meta).map(asNode).find((meta) => meta["@name"] === "cover")?.["@content"];
    const coverItem =
      [...manifest.values()].find((item) => String(item["@properties"] ?? "").split(" ").includes("cover-image")) ??
      manifest.get(String(coverId));
    const coverPath = coverItem ? resolveHref(opfPath, String(coverItem["@href"])) : null;
    const coverData = coverPath ? files.get(coverPath) : undefined;
    let coverKey: string | null = null;
    if (coverData) {
      const webp = await sharp(coverData)
        .rotate()
        .resize({ width: 1600, height: 2560, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .webp({ quality: 90 })
        .toBuffer()
        .catch(() => null);
      if (webp) {
        coverKey = `covers/${bookId}/${crypto.randomUUID()}.webp`;
        await storage.writeBytes(coverKey, webp);
      }
    }

    const parsed: { title: string; markdown: string }[] = [];
    for (const ref of asList(asNode(opf.spine).itemref)) {
      const item = manifest.get(String(asNode(ref)["@idref"]));
      if (!item || String(item["@properties"] ?? "").split(" ").includes("nav")) continue;
      if (parsed.length >= MAX_CHAPTERS) throw new Error("EPUB memiliki terlalu banyak bab");
      const documentPath = resolveHref(opfPath, String(item["@href"]));
      // SVG-wrapped pages (typical covers) become plain images.
      const source = read(documentPath).replace(
        /<svg\b[\s\S]*?<image\b[^>]*?(?:xlink:)?href="([^"]+)"[\s\S]*?<\/svg>/gi,
        '<img src="$1" alt="">',
      );
      const images: { src: string; alt: string }[] = [];
      new HTMLRewriter()
        .on("img", { element: (el) => void images.push({ src: el.getAttribute("src") ?? "", alt: el.getAttribute("alt") ?? "" }) })
        .transform(source);
      // The cover page is already stored as the book cover; importing it too would print it twice.
      if (
        coverKey &&
        images.length === 1 &&
        resolveHref(documentPath, images[0]!.src) === coverPath &&
        !source.replace(/<head\b[\s\S]*?<\/head>|<[^>]*>/gi, "").trim()
      ) {
        continue;
      }
      const replacements = new Map<string, string>();
      for (const image of images) {
        const asset = await importImage(resolveHref(documentPath, image.src), image.alt);
        if (asset) replacements.set(image.src, asset);
      }
      const html = new HTMLRewriter()
        .on("img", {
          element: (el) => {
            const asset = replacements.get(el.getAttribute("src") ?? "");
            if (asset) el.setAttribute("src", asset);
            else el.remove();
          },
        })
        .on("head, script, style, nav", { element: (el) => void el.remove() })
        .transform(source);

      await writeFile(path.join(workDir, "chapter.html"), html, "utf8");
      const result = await runCommand(
        workerConfig.pandocBin,
        ["--sandbox", "--from=html+epub_html_exts", "--to=gfm-raw_html", "--wrap=none", `--lua-filter=${path.join(workerConfig.filterDir, "import-filter.lua")}`, "chapter.html"],
        { cwd: workDir, timeoutMs: workerConfig.toolTimeoutMs },
      );
      if (result.code !== 0) throw new Error(`Gagal mengonversi sebuah bab: ${tailOutput(result.stderr)}`);
      const markdown = jsonToMarkdown(markdownToJson(result.stdout)).trim();
      if (!markdown) continue;
      const heading = /^#{1,3}\s+(.+)$/m.exec(markdown)?.[1]?.replace(/[*_`\\]/g, "").trim();
      parsed.push({ title: (heading || `Bab ${parsed.length + 1}`).slice(0, 200), markdown });
    }
    if (parsed.length === 0) throw new Error("Tidak ada bab yang dapat dibaca dalam EPUB ini");

    const now = new Date();
    const language = textOf(metadata.language);
    await db.transaction(async (tx) => {
      await tx.insert(books).values({
        id: bookId,
        status,
        title: (textOf(metadata.title) || filename.replace(/\.epub$/i, "") || "Buku impor").slice(0, 200),
        author: asList(metadata.creator).map(textOf).filter(Boolean).join(", ").slice(0, 300),
        language: /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language) ? language : "en",
        publisher: textOf(metadata.publisher).slice(0, 200),
        rights: textOf(metadata.rights).slice(0, 300),
        description: plainText(textOf(metadata.description)).slice(0, 4000),
        coverKey,
        createdBy: userId,
        createdAt: now,
        updatedAt: now,
      });
      if (assetRows.length > 0) await tx.insert(assets).values(assetRows);
      for (const [position, chapter] of parsed.entries()) {
        const chapterId = crypto.randomUUID();
        const revisionId = crypto.randomUUID();
        await tx.insert(chapters).values({ id: chapterId, bookId, title: chapter.title, position, kind: "chapter", currentRevisionId: revisionId, createdAt: now, updatedAt: now });
        await tx.insert(chapterRevisions).values({
          id: revisionId,
          chapterId,
          markdown: chapter.markdown,
          contentHash: createHash("sha256").update(chapter.markdown).digest("hex"),
          wordCount: countWordsFromMarkdown(chapter.markdown),
          createdBy: userId,
          createdAt: now,
        });
      }
    });
    return { bookId, chapters: parsed.length };
  } catch (error) {
    await storage.removePrefix(`assets/${bookId}`).catch(() => {});
    await storage.removePrefix(`covers/${bookId}`).catch(() => {});
    throw error;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
    await storage.remove(uploadKey).catch(() => {});
  }
}
