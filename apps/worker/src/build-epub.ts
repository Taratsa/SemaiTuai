import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  assets,
  builds,
  chapterRevisions,
  db,
} from "@semai-tuai/db";
import { buildSnapshotSchema, coverSvg, type BuildSnapshot } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import type { Job } from "bullmq";
import { eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { stringify } from "yaml";
import { workerConfig } from "./config";
import { finalizeEpub } from "./epub-finalize";
import { runCommand, tailOutput } from "./tools";
import { validateEpub } from "./validate-epub";

interface BuildEpubJobData {
  buildId: string;
  bookId: string;
}

function readBuildJob(data: unknown): BuildEpubJobData {
  if (typeof data !== "object" || data === null) throw new Error("Data tugas pembuatan EPUB tidak valid");
  const record = data as Record<string, unknown>;
  if (typeof record.buildId !== "string" || typeof record.bookId !== "string") {
    throw new Error("Data tugas pembuatan EPUB tidak valid");
  }
  return { buildId: record.buildId, bookId: record.bookId };
}

const storage = getStorage();
const ASSET_REF_RE = /asset:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
const MAX_LOG_CHARS = 60_000;

const EPUB_CSS = `@charset "UTF-8";

html { font-size: 100%; }
body {
  font-family: Georgia, "Iowan Old Style", "Palatino Linotype", serif;
  line-height: 1.6;
  margin: 0 auto;
  padding: 0 5%;
  max-width: 38em;
  color: #1c1a17;
  background: #fffdf8;
}
h1, h2, h3, h4 {
  font-family: "Helvetica Neue", Arial, sans-serif;
  line-height: 1.2;
  color: #1c1a17;
  margin-top: 1.6em;
  page-break-after: avoid;
}
h1 { font-size: 1.9em; margin-top: 1.2em; }
h2 { font-size: 1.45em; }
h3 { font-size: 1.2em; }
p { margin: 0 0 0.9em; text-align: left; }
blockquote {
  margin: 1.2em 0;
  padding-left: 1em;
  border-left: 3px solid #c9a98f;
  color: #4a443c;
  font-style: italic;
}
img { max-width: 100%; height: auto; display: block; margin: 1.2em auto; }
figure { margin: 1.4em 0; text-align: center; }
figcaption { font-size: 0.9em; color: #5b5348; margin-top: 0.5em; }
pre, code { font-family: "SFMono-Regular", Consolas, "Liberation Mono", monospace; font-size: 0.9em; }
pre { white-space: pre-wrap; background: #f4efe6; padding: 0.8em; border-radius: 4px; }
table { border-collapse: collapse; width: 100%; margin: 1.2em 0; }
th, td { border: 1px solid #d8cfc2; padding: 0.4em 0.6em; text-align: left; }
th { background: #f4efe6; }
hr { border: 0; border-top: 1px solid #d8cfc2; margin: 2em 0; }
a { color: #a4411f; }
nav#toc ol { list-style: none; padding-left: 1em; }
`;

function extensionForMime(mimeType: string): string {
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/gif") return "gif";
  if (mimeType === "image/svg+xml") return "svg";
  return "bin";
}

function ensureChapterHeading(markdown: string, title: string): string {
  const trimmed = markdown.replace(/^\uFEFF|<!--[\s\S]*?-->/g, "").trimStart();
  // Spaces only: `\s` would cross the newline and count the next paragraph as a bare `#`'s title.
  if (/^#[ \t]+\S/.test(trimmed)) return markdown;
  return `# ${title}\n\n${markdown}`;
}

async function resolveAssetFiles(snapshot: BuildSnapshot, workDir: string): Promise<Map<string, string>> {
  const assetFiles = new Map<string, string>();
  if (snapshot.assetIds.length === 0) return assetFiles;

  const rows = await db.select().from(assets).where(inArray(assets.id, snapshot.assetIds));
  const byId = new Map(rows.map((row) => [row.id, row]));

  await mkdir(path.join(workDir, "assets"), { recursive: true });
  for (const assetId of snapshot.assetIds) {
    const asset = byId.get(assetId);
    if (!asset || asset.bookId !== snapshot.bookId) {
      throw new Error(`Aset gambar ${assetId} tidak ada di buku ini`);
    }
    const sourcePath = storage.absolutePath(asset.storageKey);
    if (!(await storage.exists(asset.storageKey))) {
      throw new Error(`Berkas gambar untuk aset ${assetId} tidak ada di penyimpanan`);
    }
    const relative = `assets/${asset.id}.${extensionForMime(asset.mimeType)}`;
    await copyFile(sourcePath, path.join(workDir, relative));
    assetFiles.set(asset.id, relative);
  }

  return assetFiles;
}

export async function processBuildEpub(job: Job): Promise<{ artifactSize: number }> {
  const data = readBuildJob(job.data);
  const [build] = await db.select().from(builds).where(eq(builds.id, data.buildId)).limit(1);
  if (!build) throw new Error("Pembuatan EPUB tidak ditemukan");

  const workKey = storage.tempKey("build-epub");
  const workDir = storage.absolutePath(workKey);
  let log = "";

  try {
    await mkdir(workDir, { recursive: true });
    await db
      .update(builds)
      .set({ status: "running", startedAt: new Date(), error: null, log: "", report: null, finishedAt: null })
      .where(eq(builds.id, build.id));

    const snapshot = buildSnapshotSchema.parse(build.snapshot);
    const orderedChapters = [...snapshot.chapters].sort((a, b) => a.position - b.position);
    log += `Menyiapkan ${orderedChapters.length} bab untuk "${snapshot.title}"\n`;

    const revisionRows = await db
      .select()
      .from(chapterRevisions)
      .where(inArray(chapterRevisions.id, orderedChapters.map((chapter) => chapter.revisionId)));
    const revisionsById = new Map(revisionRows.map((row) => [row.id, row]));

    const assetFiles = await resolveAssetFiles(snapshot, workDir);
    log += `Menyematkan ${assetFiles.size} aset gambar\n`;

    const chapterFiles: string[] = [];
    for (const [index, chapter] of orderedChapters.entries()) {
      const revision = revisionsById.get(chapter.revisionId);
      if (!revision) throw new Error(`Revisi Markdown tersimpan untuk "${chapter.title}" tidak ada`);
      if (revision.contentHash !== chapter.contentHash) {
        throw new Error(`Revisi Markdown tersimpan untuk "${chapter.title}" berubah setelah pembuatan EPUB diantrekan`);
      }

      let markdown = ensureChapterHeading(revision.markdown, chapter.title);
      markdown = markdown.replace(ASSET_REF_RE, (_match: string, assetId: string) => {
        const relative = assetFiles.get(assetId);
        if (!relative) throw new Error(`Bab "${chapter.title}" merujuk gambar yang tidak ada (${assetId})`);
        return relative;
      });

      const filename = `${String(index + 1).padStart(2, "0")}-chapter.md`;
      await writeFile(path.join(workDir, filename), markdown, "utf8");
      chapterFiles.push(filename);
    }

    const metadata: Record<string, unknown> = {
      title: snapshot.title,
      lang: snapshot.language,
      identifier: `urn:uuid:${snapshot.bookId}`,
    };
    if (snapshot.subtitle) metadata.subtitle = snapshot.subtitle;
    if (snapshot.author) metadata.author = snapshot.author;
    if (snapshot.publisher) metadata.publisher = snapshot.publisher;
    if (snapshot.rights) metadata.rights = snapshot.rights;
    if (snapshot.description) metadata.description = snapshot.description;

    await writeFile(path.join(workDir, "metadata.yaml"), stringify(metadata), "utf8");
    await writeFile(path.join(workDir, "epub.css"), EPUB_CSS, "utf8");

    const coverPath = path.join(workDir, "cover.jpg");
    // JPEG inside the EPUB: many e-readers cannot show a WebP cover.
    const coverSource = snapshot.coverKey ? storage.absolutePath(snapshot.coverKey) : Buffer.from(coverSvg(snapshot));
    const coverInfo = await sharp(coverSource).jpeg({ quality: 90 }).toFile(coverPath);

    const pandocArgs = [
      "--from=markdown+smart-superscript-yaml_metadata_block-pandoc_title_block-raw_attribute-raw_tex",
      `--lua-filter=${path.join(workerConfig.filterDir, "epub-filter.lua")}`,
      "--to=epub3",
      "--output=book.epub",
      "--toc",
      "--toc-depth=2",
      "--split-level=1",
      "--metadata-file=metadata.yaml",
      "--css=epub.css",
      "--epub-cover-image=cover.jpg",
      "--resource-path=.",
      ...chapterFiles,
    ];
    log += `$ ${workerConfig.pandocBin} ${pandocArgs.join(" ")}\n`;
    await job.updateProgress(20);
    const pandoc = await runCommand(workerConfig.pandocBin, pandocArgs, {
      cwd: workDir,
      timeoutMs: workerConfig.toolTimeoutMs,
    });
    if (pandoc.stdout.trim()) log += `${pandoc.stdout.trim()}\n`;
    if (pandoc.stderr.trim()) log += `${pandoc.stderr.trim()}\n`;
    if (pandoc.code !== 0) {
      throw new Error(`Pandoc gagal membuat EPUB: ${tailOutput(pandoc.stderr || pandoc.stdout)}`);
    }

    const epubPath = path.join(workDir, "book.epub");
    const pandocBytes = await readFile(epubPath);
    if (pandocBytes.byteLength < 100) throw new Error("Pandoc menghasilkan EPUB kosong");
    const finalized = finalizeEpub(pandocBytes, {
      title: snapshot.title,
      language: snapshot.language,
      coverWidth: coverInfo.width,
      coverHeight: coverInfo.height,
      pageBreakSource: snapshot.pageBreakSource,
    });
    log += `Metadata aksesibilitas: ${finalized.accessibilityFeatures.join(", ") || "tidak ada"}; `;
    log += `${finalized.pageCount} penanda halaman, ${finalized.chapterTitlesFixed} judul bab, ${finalized.imagesGivenEmptyAlt} gambar dekoratif\n`;
    const epubBytes = finalized.bytes;

    log += "$ epubcheck book.epub\n";
    await job.updateProgress(65);
    const check = await validateEpub(epubBytes, "book.epub");
    log += `${check.report.trim()}\n`;
    await db.update(builds).set({ report: check.details }).where(eq(builds.id, build.id));
    if (!check.valid) {
      throw new Error(`EPUBCheck menolak EPUB: ${tailOutput(check.problems || check.report)}`);
    }

    const sha256 = createHash("sha256").update(epubBytes).digest("hex");
    const artifactKey = `builds/${snapshot.bookId}/${build.id}.epub`;
    await storage.writeBytes(artifactKey, epubBytes);

    await db
      .update(builds)
      .set({
        status: "succeeded",
        artifactKey,
        artifactSize: epubBytes.byteLength,
        sha256,
        log: log.slice(-MAX_LOG_CHARS),
        error: null,
        finishedAt: new Date(),
      })
      .where(eq(builds.id, build.id));

    await job.updateProgress(100);
    return { artifactSize: epubBytes.byteLength };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Pembuatan EPUB gagal";
    log += `\nPembuatan gagal: ${message}\n`;
    await db
      .update(builds)
      .set({
        status: "failed",
        error: message.slice(0, 2000),
        log: log.slice(-MAX_LOG_CHARS),
        finishedAt: new Date(),
      })
      .where(eq(builds.id, build.id))
      .catch(() => {});
    throw error;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
