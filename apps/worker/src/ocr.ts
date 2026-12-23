import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { assets, books, chapterRevisions, chapters, db, guestSubmissions, sourceFiles } from "@semai-tuai/db";
import { countWordsFromMarkdown, jsonToMarkdown, markdownToJson } from "@semai-tuai/editor-schema";
import { OCR_ENGINE_LABELS, OCR_ENGINES, type OcrEngine } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import type { Job } from "bullmq";
import { and, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { workerConfig } from "./config";
import { cleanOcrMarkdown, detachDataImages, splitChapters, type OcrPage } from "./ocr-markdown";
import { runCommand, tailOutput } from "./tools";

/** PaddleOCR serving reads only the first 10 pages of a PDF by default. */
const PAGES_PER_REQUEST = 10;
const REQUEST_TIMEOUT_MS = 10 * 60_000;

const storage = getStorage();

async function post(engine: OcrEngine, pathname: string, contentType: string, body: BodyInit): Promise<unknown> {
  const { url, key } = workerConfig.ocr[engine];
  if (!url) throw new Error(`Alamat server ${OCR_ENGINE_LABELS[engine]} belum diatur`);
  const response = await fetch(`${url.replace(/\/+$/, "")}${pathname}`, {
    method: "POST",
    headers: { "content-type": contentType, ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((error: Error) => {
    throw new Error(`Server ${OCR_ENGINE_LABELS[engine]} tidak dapat dihubungi: ${error.message}`);
  });
  if (!response.ok) {
    throw new Error(`Server ${OCR_ENGINE_LABELS[engine]} menjawab ${response.status}: ${tailOutput(await response.text(), 300)}`);
  }
  return response.json();
}

async function recognize(engine: OcrEngine, pdf: Buffer): Promise<OcrPage[]> {
  if (engine === "turboocr") {
    const data = (await post(engine, "/ocr/pdf?markdown=1&as_pages=1&dpi=150", "application/pdf", new Uint8Array(pdf))) as {
      pages: { page_index: number; markdown: string }[];
    };
    return data.pages.sort((a, b) => a.page_index - b.page_index).map((page) => detachDataImages(page.markdown));
  }
  const data = (await post(engine, "/layout-parsing", "application/json", JSON.stringify({ file: pdf.toString("base64"), fileType: 0, visualize: false }))) as {
    result: { layoutParsingResults: { markdown: { text: string; images?: Record<string, string> } }[] };
  };
  return data.result.layoutParsingResults.map(({ markdown }) => ({
    markdown: markdown.text,
    images: Object.entries(markdown.images ?? {}).map(([ref, encoded]) => ({ ref, bytes: Buffer.from(encoded, "base64") })),
  }));
}

/** Stores a page's figures as book assets and returns its cleaned Markdown. */
async function importPage(bookId: string, page: OcrPage, pageNumber: number, stored: string[]): Promise<string> {
  const ids = new Map<string, string>();
  for (const image of page.images) {
    const { data, info } = await sharp(image.bytes).webp({ quality: 90 }).toBuffer({ resolveWithObject: true });
    const id = crypto.randomUUID();
    const storageKey = `assets/${bookId}/${id}.webp`;
    await storage.writeBytes(storageKey, data);
    await db.insert(assets).values({ id, bookId, storageKey, mimeType: "image/webp", width: info.width, height: info.height, sourcePageNumber: pageNumber });
    ids.set(image.ref, id);
    stored.push(id);
  }
  return cleanOcrMarkdown(page.markdown, ids, `Gambar halaman ${pageNumber}`);
}

/** Appends the result as new chapters. Existing text is never changed. */
async function saveChapters(bookId: string, userId: string, pages: string[]): Promise<number> {
  const drafts = splitChapters(pages);
  await db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: chapters.id, title: chapters.title, position: chapters.position, markdown: chapterRevisions.markdown })
      .from(chapters)
      .leftJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
      .where(eq(chapters.bookId, bookId));
    let position = Math.max(-1, ...existing.map((chapter) => chapter.position)) + 1;

    // A new book's untouched "Bab 1" placeholder gives way to the OCR text.
    const [only] = existing;
    if (existing.length === 1 && only && only.markdown?.trim() === `# ${only.title}`) {
      const [proposal] = await tx.select({ id: guestSubmissions.id }).from(guestSubmissions).where(eq(guestSubmissions.chapterId, only.id)).limit(1);
      if (!proposal) {
        await tx.delete(chapters).where(eq(chapters.id, only.id));
        position = 0;
      }
    }

    for (const draft of drafts) {
      const chapterId = crypto.randomUUID();
      const revisionId = crypto.randomUUID();
      const markdown = jsonToMarkdown(markdownToJson(draft.markdown));
      await tx.insert(chapters).values({ id: chapterId, bookId, title: draft.title, position: position++, currentRevisionId: revisionId });
      await tx.insert(chapterRevisions).values({
        id: revisionId,
        chapterId,
        markdown,
        contentHash: createHash("sha256").update(markdown).digest("hex"),
        wordCount: countWordsFromMarkdown(markdown),
        createdBy: userId,
      });
    }
    await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, bookId));
  });
  return drafts.length;
}

export async function processOcr(job: Job): Promise<{ chapters: number }> {
  const { bookId, sourceFileId, userId, engine } = job.data as { bookId: string; sourceFileId: string; userId: string; engine: OcrEngine };
  if (!OCR_ENGINES.includes(engine)) throw new Error("Mesin OCR tidak dikenal");
  const [source] = await db
    .select()
    .from(sourceFiles)
    .where(and(eq(sourceFiles.id, sourceFileId), eq(sourceFiles.bookId, bookId)))
    .limit(1);
  if (!source) throw new Error("Berkas sumber tidak ditemukan");

  const setStatus = (values: Partial<typeof sourceFiles.$inferInsert>) =>
    db.update(sourceFiles).set(values).where(eq(sourceFiles.id, sourceFileId));
  const workDir = storage.absolutePath(storage.tempKey("ocr"));
  const figures: string[] = [];
  try {
    await mkdir(workDir, { recursive: true });
    await setStatus({ ocrStatus: "running", ocrPagesDone: 0, ocrError: null });
    const pdfPath = storage.absolutePath(source.storageKey);
    const pages: string[] = [];
    for (let first = 1; first <= source.pageCount; first += PAGES_PER_REQUEST) {
      const last = Math.min(source.pageCount, first + PAGES_PER_REQUEST - 1);
      const part = path.join(workDir, "part.pdf");
      const split = await runCommand(workerConfig.qpdfBin, ["--warning-exit-0", pdfPath, "--pages", ".", `${first}-${last}`, "--", part], {
        timeoutMs: workerConfig.toolTimeoutMs,
      });
      if (split.code !== 0) throw new Error(`qpdf gagal memotong PDF: ${tailOutput(split.stderr)}`);
      const results = await recognize(engine, await readFile(part));
      if (results.length !== last - first + 1) throw new Error(`Server OCR mengembalikan ${results.length} halaman untuk halaman ${first}–${last}`);
      for (const [index, page] of results.entries()) pages.push(await importPage(bookId, page, first + index, figures));
      await setStatus({ ocrPagesDone: last });
    }
    const total = await saveChapters(bookId, userId, pages);
    await setStatus({ ocrStatus: "done" });
    return { chapters: total };
  } catch (error) {
    // No chapter was written, so the figures stored so far are unreferenced.
    if (figures.length > 0) {
      await db.delete(assets).where(inArray(assets.id, figures)).catch(() => {});
      await Promise.all(figures.map((id) => storage.remove(`assets/${bookId}/${id}.webp`).catch(() => {})));
    }
    const message = error instanceof Error ? error.message : "OCR gagal";
    await setStatus({ ocrStatus: "failed", ocrError: message.slice(0, 500) }).catch(() => {});
    throw error;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
