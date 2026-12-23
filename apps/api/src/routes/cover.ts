import { books, db } from "@semai-tuai/db";
import { MAX_IMAGE_BYTES } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import sharp from "sharp";
import { requireBookAccess } from "../access";
import { logActivity } from "../activity";
import { HttpError, requireUuidParam } from "../http";

const storage = getStorage();

export const coverRoutes = new Hono();

coverRoutes.get("/books/:bookId/cover", async (c) => {
  const { book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "view");
  if (!book.coverKey) throw new HttpError(404, "Buku ini belum memiliki sampul unggahan");
  return new Response(Bun.file(storage.absolutePath(book.coverKey)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
});

coverRoutes.put(
  "/books/:bookId/cover",
  bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: (c) => c.json({ error: "Gambar sampul maksimal 10 MB" }, 413) }),
  async (c) => {
    const { user, book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "edit");
    let webp: Buffer;
    try {
      webp = await sharp(Buffer.from(await c.req.arrayBuffer()))
        .rotate()
        .resize({ width: 1600, height: 2560, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .webp({ quality: 90 })
        .toBuffer();
    } catch {
      throw new HttpError(415, "Berkas itu bukan gambar yang dapat dibaca");
    }
    // A new name each time: queued builds keep pointing at the cover they froze.
    const coverKey = `covers/${book.id}/${crypto.randomUUID()}.webp`;
    await storage.writeBytes(coverKey, webp);
    await db.update(books).set({ coverKey, updatedAt: new Date() }).where(eq(books.id, book.id));
    await logActivity(book.id, user.id, "update_cover");
    return c.json({ ok: true });
  },
);

coverRoutes.delete("/books/:bookId/cover", async (c) => {
  const { user, book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "edit");
  await db.update(books).set({ coverKey: null, updatedAt: new Date() }).where(eq(books.id, book.id));
  await logActivity(book.id, user.id, "update_cover");
  return c.json({ ok: true });
});
