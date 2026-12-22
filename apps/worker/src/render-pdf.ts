import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { books, db, sourceFiles, sourcePages } from "@semai-tuai/db";
import { getStorage } from "@semai-tuai/storage";
import type { Job } from "bullmq";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { workerConfig } from "./config";
import { runCommand, tailOutput } from "./tools";

interface RenderPdfJobData {
  bookId: string;
  sourceFileId: string;
}

function readRenderPdfJob(data: unknown): RenderPdfJobData {
  if (typeof data !== "object" || data === null) throw new Error("Data tugas pemrosesan PDF tidak valid");
  const record = data as Record<string, unknown>;
  if (typeof record.bookId !== "string" || typeof record.sourceFileId !== "string") {
    throw new Error("Data tugas pemrosesan PDF tidak valid");
  }
  return { bookId: record.bookId, sourceFileId: record.sourceFileId };
}

const storage = getStorage();

export async function processRenderPdf(job: Job): Promise<{ pages: number }> {
  const { bookId, sourceFileId } = readRenderPdfJob(job.data);
  const [source] = await db
    .select()
    .from(sourceFiles)
    .where(and(eq(sourceFiles.id, sourceFileId), eq(sourceFiles.bookId, bookId)))
    .limit(1);
  if (!source) throw new Error("Berkas sumber tidak ditemukan");

  const workKey = storage.tempKey("render-pdf");
  const workDir = storage.absolutePath(workKey);
  const pdfPath = storage.absolutePath(source.storageKey);
  let pageCount = 0;

  try {
    await mkdir(workDir, { recursive: true });
    await db
      .update(sourceFiles)
      .set({ status: "processing", error: null, updatedAt: new Date() })
      .where(eq(sourceFiles.id, sourceFileId));

    if (!(await storage.exists(source.storageKey))) {
      throw new Error("PDF sumber tidak ada di penyimpanan");
    }

    const check = await runCommand(workerConfig.qpdfBin, ["--check", pdfPath], {
      timeoutMs: workerConfig.toolTimeoutMs,
    });
    if (check.code !== 0) {
      throw new Error(`qpdf menolak PDF: ${tailOutput(check.stderr || check.stdout)}`);
    }

    const info = await runCommand(workerConfig.pdfinfoBin, [pdfPath], {
      timeoutMs: workerConfig.toolTimeoutMs,
    });
    if (info.code !== 0) {
      throw new Error(`pdfinfo tidak dapat membaca PDF: ${tailOutput(info.stderr || info.stdout)}`);
    }
    const pageMatch = /^Pages:\s+(\d+)/m.exec(info.stdout);
    pageCount = pageMatch ? Number.parseInt(pageMatch[1] ?? "0", 10) : 0;
    if (!Number.isFinite(pageCount) || pageCount < 1) {
      throw new Error("PDF tidak memiliki halaman yang dapat dibaca");
    }

    await db
      .update(sourceFiles)
      .set({ pageCount, updatedAt: new Date() })
      .where(eq(sourceFiles.id, sourceFileId));
    await db.delete(sourcePages).where(eq(sourcePages.sourceFileId, sourceFileId));
    await storage.removePrefix(`pages/${bookId}/${sourceFileId}`);
    await storage.removePrefix(`thumbs/${bookId}/${sourceFileId}`);
    await job.updateProgress(3);

    // The text layer (if any) lets the editor follow the scan; image-only PDFs simply yield none.
    const textPath = storage.absolutePath(`pages/${bookId}/${sourceFileId}/text.txt`);
    await mkdir(path.dirname(textPath), { recursive: true });
    await runCommand("pdftotext", ["-enc", "UTF-8", pdfPath, textPath], { timeoutMs: workerConfig.toolTimeoutMs });

    const pageRows: (typeof sourcePages.$inferInsert)[] = [];

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const prefix = path.join(workDir, `page-${pageNumber}`);
      const render = await runCommand(
        workerConfig.pdftoppmBin,
        [
          "-f",
          String(pageNumber),
          "-l",
          String(pageNumber),
          "-singlefile",
          "-jpeg",
          "-jpegopt",
          `quality=${workerConfig.renderQuality}`,
          "-scale-to",
          String(workerConfig.renderScaleTo),
          pdfPath,
          prefix,
        ],
        { timeoutMs: workerConfig.toolTimeoutMs },
      );
      if (render.code !== 0) {
        throw new Error(`pdftoppm gagal pada halaman ${pageNumber}: ${tailOutput(render.stderr || render.stdout)}`);
      }

      const jpegPath = `${prefix}.jpg`;
      const metadata = await sharp(jpegPath).metadata();
      const width = metadata.width ?? 0;
      const height = metadata.height ?? 0;
      if (width < 1 || height < 1) throw new Error(`Hasil halaman ${pageNumber} kosong`);

      const fileStem = String(pageNumber).padStart(4, "0");
      const imageKey = `pages/${bookId}/${sourceFileId}/page-${fileStem}.webp`;
      const thumbKey = `thumbs/${bookId}/${sourceFileId}/page-${fileStem}.webp`;
      const imagePath = storage.absolutePath(imageKey);
      const thumbPath = storage.absolutePath(thumbKey);
      await mkdir(path.dirname(imagePath), { recursive: true });
      await mkdir(path.dirname(thumbPath), { recursive: true });

      await sharp(jpegPath).webp({ quality: 82 }).toFile(imagePath);
      await sharp(jpegPath).resize({ height: 360, withoutEnlargement: true }).webp({ quality: 74 }).toFile(thumbPath);
      await rm(jpegPath, { force: true });

      pageRows.push({
        sourceFileId,
        bookId,
        pageNumber,
        imageKey,
        thumbKey,
        width,
        height,
      });

      await job.updateProgress(5 + Math.round((pageNumber / pageCount) * 90));
    }

    const now = new Date();
    await db.transaction(async (tx) => {
      await tx.insert(sourcePages).values(pageRows);
      await tx
        .update(sourceFiles)
        .set({ status: "ready", pageCount, error: null, updatedAt: now })
        .where(eq(sourceFiles.id, sourceFileId));
      await tx.update(books).set({ updatedAt: now }).where(eq(books.id, bookId));
    });

    await job.updateProgress(100);
    return { pages: pageCount };
  } catch (error) {
    await db.delete(sourcePages).where(eq(sourcePages.sourceFileId, sourceFileId)).catch(() => {});
    await storage.removePrefix(`pages/${bookId}/${sourceFileId}`).catch(() => {});
    await storage.removePrefix(`thumbs/${bookId}/${sourceFileId}`).catch(() => {});
    const message = error instanceof Error ? error.message : "Pemrosesan PDF gagal";
    await db
      .update(sourceFiles)
      .set({ status: "failed", error: message.slice(0, 2000), updatedAt: new Date() })
      .where(eq(sourceFiles.id, sourceFileId))
      .catch(() => {});
    throw error;
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}
