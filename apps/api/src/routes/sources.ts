import { logActivity } from "../activity";
import { MAX_EPUB_BYTES } from "@semai-tuai/shared";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";
import { books, db, sourceFiles, sourcePages } from "@semai-tuai/db";
import { canContribute, canEditBook } from "@semai-tuai/shared/permissions";
import { getStorage } from "@semai-tuai/storage";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireOrgAccess, requireBookAccess } from "../access";
import { config } from "../config";
import { HttpError, requireUuidParam } from "../http";
import { importEpub, enqueueRenderPdf } from "../queue";
import { serializeSourceFile } from "../serializers";

const storage = getStorage();

function sanitizeFilename(raw: string | undefined): string {
  let decoded = raw ?? "pindaian.pdf";
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep the raw header value if it was not URI-encoded.
  }
  const base = path.basename(decoded).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const safe = base.length > 0 ? base.slice(0, 180) : "pindaian.pdf";
  return safe.toLowerCase().endsWith(".pdf") ? safe : `${safe}.pdf`;
}

export async function streamToTemp(
  body: ReadableStream<Uint8Array>,
  tempPath: string,
  maxBytes: number,
): Promise<{ size: number; sha256: string }> {
  await mkdir(path.dirname(tempPath), { recursive: true });
  const writer = createWriteStream(tempPath);
  const hash = createHash("sha256");
  const reader = body.getReader();
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      size += value.byteLength;
      if (size > maxBytes) {
        throw new HttpError(413, "Ukuran PDF melebihi batas unggahan");
      }
      hash.update(value);
      if (!writer.write(value)) await once(writer, "drain");
    }
  } catch (error) {
    writer.destroy();
    await rm(tempPath, { force: true });
    throw error;
  }

  writer.end();
  await once(writer, "finish");
  return { size, sha256: hash.digest("hex") };
}

async function hasPdfHeader(filePath: string): Promise<boolean> {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead).toString("latin1").includes("%PDF-");
  } finally {
    await handle.close();
  }
}

export const sourceRoutes = new Hono();

sourceRoutes.post("/books/import", async (c) => {
  const organizationId = c.req.query("organizationId") ?? "";
  const { user, role } = await requireOrgAccess(c, organizationId, { requireEditor: true });
  const body = c.req.raw.body;
  if (!body) throw new HttpError(400, "Unggah EPUB sebagai isi permintaan");

  const uploadKey = storage.tempKey("epub-upload");
  const tempPath = storage.absolutePath(uploadKey);
  const filename = sanitizeFilename(c.req.header("x-filename"));
  try {
    const uploaded = await streamToTemp(body, tempPath, MAX_EPUB_BYTES);
    const header = new Uint8Array(await Bun.file(tempPath).slice(0, 4).arrayBuffer());
    if (uploaded.size === 0 || header[0] !== 0x50 || header[1] !== 0x4b) {
      throw new HttpError(415, "Berkas yang diunggah bukan EPUB");
    }
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }

  // The worker owns the temp file from here and removes it.
  let result: { bookId: string } | null;
  try {
    result = await importEpub({ uploadKey, organizationId, userId: user.id, filename, status: canEditBook(role) ? "active" : "pending" }, 50_000);
  } catch (error) {
    throw new HttpError(422, error instanceof Error ? error.message : "Gagal mengimpor EPUB ini");
  }
  return result ? c.json(result, 201) : c.json({ bookId: null }, 202);
});

sourceRoutes.post("/books/:bookId/source", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user, book, role } = await requireBookAccess(c, bookId, "view");
  // Editors may only attach a scan to their own book that is still waiting for approval.
  if (!canEditBook(role) && !(canContribute(role) && book.status === "pending" && book.createdBy === user.id)) {
    throw new HttpError(403, "Hanya admin yang dapat mengunggah pindaian untuk buku ini");
  }

  const body = c.req.raw.body;
  if (!body) throw new HttpError(400, "Unggah PDF sebagai isi permintaan");
  const contentLength = Number(c.req.header("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > config.maxUploadBytes) {
    throw new HttpError(413, "Ukuran PDF melebihi batas unggahan");
  }

  const originalName = sanitizeFilename(c.req.header("x-filename"));
  const tempKey = storage.tempKey("pdf-upload");
  const tempPath = storage.absolutePath(tempKey);

  let uploaded: { size: number; sha256: string };
  try {
    uploaded = await streamToTemp(body, tempPath, config.maxUploadBytes);
    if (uploaded.size === 0) throw new HttpError(400, "Berkas PDF kosong");
    if (!(await hasPdfHeader(tempPath))) throw new HttpError(415, "Berkas yang diunggah bukan PDF");
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }

  const [oldSource] = await db
    .select()
    .from(sourceFiles)
    .where(eq(sourceFiles.bookId, book.id))
    .limit(1);

  const sourceFileId = crypto.randomUUID();
  const storageKey = `pdfs/${book.id}/${sourceFileId}.pdf`;
  const now = new Date();

  try {
    await storage.move(tempKey, storageKey);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }

  try {
    await db.transaction(async (tx) => {
      if (oldSource) {
        await tx.delete(sourceFiles).where(eq(sourceFiles.id, oldSource.id));
      }
      await tx.insert(sourceFiles).values({
        id: sourceFileId,
        bookId: book.id,
        originalName,
        storageKey,
        mimeType: "application/pdf",
        byteSize: uploaded.size,
        sha256: uploaded.sha256,
        pageCount: 0,
        status: "processing",
        createdAt: now,
        updatedAt: now,
      });
      await tx.update(books).set({ updatedAt: now }).where(eq(books.id, book.id));
    });
  } catch (error) {
    await storage.remove(storageKey).catch(() => {});
    throw error;
  }

  if (oldSource) {
    await Promise.all([
      storage.remove(oldSource.storageKey).catch(() => {}),
      storage.removePrefix(`pages/${book.id}/${oldSource.id}`).catch(() => {}),
      storage.removePrefix(`thumbs/${book.id}/${oldSource.id}`).catch(() => {}),
    ]);
  }

  await logActivity(book.id, user.id, "upload_scan", originalName);
  try {
    await enqueueRenderPdf(book.id, sourceFileId);
  } catch (error) {
    console.error("[api] failed to queue PDF render", error);
    await db
      .update(sourceFiles)
      .set({ status: "failed", error: "Gagal mengantrekan pemrosesan PDF", updatedAt: new Date() })
      .where(eq(sourceFiles.id, sourceFileId));
    throw new HttpError(503, "Gagal mengantrekan pemrosesan PDF. Apakah Redis berjalan?");
  }

  const [row] = await db.select().from(sourceFiles).where(eq(sourceFiles.id, sourceFileId)).limit(1);
  if (!row) throw new HttpError(500, "Unggahan gagal disimpan");
  return c.json({ sourceFile: serializeSourceFile(row) }, 201);
});

sourceRoutes.get("/books/:bookId/source", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "view");
  const [source] = await db
    .select()
    .from(sourceFiles)
    .where(eq(sourceFiles.bookId, bookId))
    .limit(1);
  if (!source) throw new HttpError(404, "Belum ada PDF sumber yang diunggah");
  const file = Bun.file(storage.absolutePath(source.storageKey));
  if (!(await file.exists())) throw new HttpError(404, "Berkas PDF sumber tidak ada");
  const asciiName = source.originalName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return new Response(file, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(source.originalName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

sourceRoutes.get("/books/:bookId/pages/:pageNumber/:variant", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "view");
  const pageNumber = Number(c.req.param("pageNumber"));
  const variant = c.req.param("variant");
  if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new HttpError(404, "Halaman tidak ditemukan");
  if (variant !== "image" && variant !== "thumb") throw new HttpError(404, "Halaman tidak ditemukan");

  const [page] = await db
    .select()
    .from(sourcePages)
    .where(and(eq(sourcePages.bookId, bookId), eq(sourcePages.pageNumber, pageNumber)))
    .limit(1);
  if (!page) throw new HttpError(404, "Halaman tidak ditemukan");

  const key = variant === "image" ? page.imageKey : page.thumbKey;
  const file = Bun.file(storage.absolutePath(key));
  if (!(await file.exists())) throw new HttpError(404, "Gambar halaman tidak ada");

  return new Response(file, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
