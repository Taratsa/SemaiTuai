import { logActivity } from "../activity";
import type { AssetInfo, CropFigureResponse } from "@semai-tuai/shared";
import { cropFigureSchema, MAX_IMAGE_BYTES } from "@semai-tuai/shared";
import { assets, db, sourcePages } from "@semai-tuai/db";
import { getStorage } from "@semai-tuai/storage";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import sharp from "sharp";
import { requireBookAccess, requireUser } from "../access";
import { HttpError, readJson, requireUuidParam } from "../http";

const storage = getStorage();

function serializeAsset(row: typeof assets.$inferSelect): AssetInfo {
  return {
    id: row.id,
    bookId: row.bookId,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    alt: row.alt,
    caption: row.caption,
    sourcePageNumber: row.sourcePageNumber,
    createdAt: row.createdAt.toISOString(),
  };
}

export const assetRoutes = new Hono();

assetRoutes.post("/books/:bookId/assets/crop", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user } = await requireBookAccess(c, bookId, "edit");
  const input = await readJson(c, cropFigureSchema);

  const [page] = await db
    .select()
    .from(sourcePages)
    .where(and(eq(sourcePages.bookId, bookId), eq(sourcePages.pageNumber, input.pageNumber)))
    .limit(1);
  if (!page) throw new HttpError(404, "Halaman pindaian tidak ditemukan");

  const imagePath = storage.absolutePath(page.imageKey);
  const file = Bun.file(imagePath);
  if (!(await file.exists())) throw new HttpError(404, "Gambar halaman pindaian tidak ada");

  const inputBuffer = Buffer.from(await file.arrayBuffer());
  const metadata = await sharp(inputBuffer).metadata();
  const imageWidth = metadata.width ?? 0;
  const imageHeight = metadata.height ?? 0;
  if (imageWidth < 2 || imageHeight < 2) throw new HttpError(422, "Gambar halaman pindaian tidak dapat dibaca");

  const left = Math.max(0, Math.min(imageWidth - 1, Math.round(input.x * imageWidth)));
  const top = Math.max(0, Math.min(imageHeight - 1, Math.round(input.y * imageHeight)));
  const width = Math.max(1, Math.min(imageWidth - left, Math.round(input.width * imageWidth)));
  const height = Math.max(1, Math.min(imageHeight - top, Math.round(input.height * imageHeight)));

  const cropped = await sharp(inputBuffer)
    .extract({ left, top, width, height })
    .webp({ quality: 90 })
    .toBuffer({ resolveWithObject: true });

  const assetId = crypto.randomUUID();
  const storageKey = `assets/${bookId}/${assetId}.webp`;
  await storage.writeBytes(storageKey, cropped.data);

  const [row] = await db
    .insert(assets)
    .values({
      id: assetId,
      bookId,
      storageKey,
      mimeType: "image/webp",
      width: cropped.info.width,
      height: cropped.info.height,
      alt: input.alt,
      caption: input.caption,
      sourcePageNumber: input.pageNumber,
    })
    .returning();

  await logActivity(bookId, user.id, "crop_figure", `halaman ${input.pageNumber}`);
  if (!row) throw new HttpError(500, "Gagal menyimpan potongan gambar");
  const response: CropFigureResponse = { asset: serializeAsset(row) };
  return c.json(response, 201);
});

assetRoutes.post(
  "/books/:bookId/assets",
  bodyLimit({ maxSize: MAX_IMAGE_BYTES, onError: (c) => c.json({ error: "Gambar maksimal 10 MB" }, 413) }),
  async (c) => {
    const bookId = requireUuidParam(c, "bookId");
    const { user } = await requireBookAccess(c, bookId, "edit");
    let image: { data: Buffer; info: { width: number; height: number } };
    try {
      image = await sharp(Buffer.from(await c.req.arrayBuffer()))
        .rotate()
        .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 90 })
        .toBuffer({ resolveWithObject: true });
    } catch {
      throw new HttpError(415, "Berkas itu bukan gambar yang dapat dibaca");
    }
    const assetId = crypto.randomUUID();
    const storageKey = `assets/${bookId}/${assetId}.webp`;
    await storage.writeBytes(storageKey, image.data);
    const [row] = await db
      .insert(assets)
      .values({ id: assetId, bookId, storageKey, mimeType: "image/webp", width: image.info.width, height: image.info.height })
      .returning();
    if (!row) throw new HttpError(500, "Gagal menyimpan gambar");
    await logActivity(bookId, user.id, "add_image");
    const response: CropFigureResponse = { asset: serializeAsset(row) };
    return c.json(response, 201);
  },
);

assetRoutes.get("/assets/:assetId/content", async (c) => {
  const assetId = requireUuidParam(c, "assetId");
  await requireUser(c);
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId)).limit(1);
  if (!asset) throw new HttpError(404, "Aset tidak ditemukan");
  await requireBookAccess(c, asset.bookId, "view");

  const file = Bun.file(storage.absolutePath(asset.storageKey));
  if (!(await file.exists())) throw new HttpError(404, "Berkas aset tidak ada");
  return new Response(file, {
    headers: {
      "Content-Type": asset.mimeType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
