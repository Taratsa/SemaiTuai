import { db, sourceFiles } from "@semai-tuai/db";
import { OCR_ENGINES, ocrRequestSchema, type OcrEngine } from "@semai-tuai/shared";
import { canRunOcr } from "@semai-tuai/shared/permissions";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireBookAccess, requireUser } from "../access";
import { logActivity } from "../activity";
import { config } from "../config";
import { HttpError, readJson, requireUuidParam } from "../http";
import { enqueueOcr } from "../queue";

const configured = (): OcrEngine[] => OCR_ENGINES.filter((engine) => config.ocrUrls[engine]);
const FORBIDDEN = "Hanya superadmin yang dapat menjalankan OCR";

export const ocrRoutes = new Hono();

ocrRoutes.get("/ocr/engines", async (c) => {
  const user = await requireUser(c);
  if (!canRunOcr(user.role)) throw new HttpError(403, FORBIDDEN);
  return c.json({ engines: configured() });
});

ocrRoutes.post("/books/:bookId/ocr", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user, role } = await requireBookAccess(c, bookId, "edit");
  if (!canRunOcr(role)) throw new HttpError(403, FORBIDDEN);
  const { engine } = await readJson(c, ocrRequestSchema);
  if (!config.ocrUrls[engine]) throw new HttpError(409, "Server OCR ini belum dikonfigurasi");

  const [source] = await db.select().from(sourceFiles).where(eq(sourceFiles.bookId, bookId)).limit(1);
  if (!source || source.status !== "ready") throw new HttpError(409, "Unggah PDF dan tunggu sampai selesai diproses");

  // Written before queueing so the worker's "running" is never overwritten.
  const previous = { ocrStatus: source.ocrStatus, ocrPagesDone: source.ocrPagesDone, ocrError: source.ocrError };
  const busy = source.ocrStatus === "running";
  if (!busy) await db.update(sourceFiles).set({ ocrStatus: "queued", ocrPagesDone: 0, ocrError: null }).where(eq(sourceFiles.id, source.id));
  let queued: boolean;
  try {
    queued = await enqueueOcr({ bookId, sourceFileId: source.id, userId: user.id, engine });
  } catch (error) {
    await db.update(sourceFiles).set(previous).where(eq(sourceFiles.id, source.id));
    throw error;
  }
  if (!queued) throw new HttpError(409, "OCR untuk pindaian ini sedang berjalan");
  await logActivity(bookId, user.id, "run_ocr", engine);
  return c.json({ ok: true }, 202);
});
