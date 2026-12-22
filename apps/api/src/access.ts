import { auth } from "@semai-tuai/auth";
import {
  books,
  chapters,
  db,
  sourceFiles,
  type chapterRevisions,
  type sourcePages,
} from "@semai-tuai/db";
import { canEditBook, toRole, type Role } from "@semai-tuai/shared/permissions";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { HttpError } from "./http";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
}

export type BookRow = typeof books.$inferSelect;
export type ChapterRow = typeof chapters.$inferSelect;
export type SourceFileRow = typeof sourceFiles.$inferSelect;
export type SourcePageRow = typeof sourcePages.$inferSelect;
export type RevisionRow = typeof chapterRevisions.$inferSelect;

export async function requireUser(c: Context): Promise<SessionUser> {
  const result = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!result) throw new HttpError(401, "Silakan masuk untuk melanjutkan");
  return {
    id: result.user.id,
    name: result.user.name,
    email: result.user.email,
    image: result.user.image ?? null,
    role: toRole(result.user.role),
  };
}

/** Every signed-in account sees every book; `edit` needs an editor. */
export async function requireBookAccess(
  c: Context,
  bookId: string,
  mode: "view" | "edit" = "view",
): Promise<{ user: SessionUser; role: Role; book: BookRow }> {
  const user = await requireUser(c);
  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book) throw new HttpError(404, "Buku tidak ditemukan");
  if (mode === "edit" && !canEditBook(user.role)) {
    throw new HttpError(403, "Hanya editor yang dapat mengubah langsung; kirim usulan untuk ditinjau");
  }
  return { user, role: user.role, book };
}

export async function requireChapterAccess(
  c: Context,
  chapterId: string,
  mode: "view" | "edit" = "view",
): Promise<{ user: SessionUser; role: Role; book: BookRow; chapter: ChapterRow }> {
  const [chapter] = await db.select().from(chapters).where(eq(chapters.id, chapterId)).limit(1);
  if (!chapter) throw new HttpError(404, "Bab tidak ditemukan");
  const access = await requireBookAccess(c, chapter.bookId, mode);
  return { ...access, chapter };
}
