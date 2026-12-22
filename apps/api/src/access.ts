import { auth } from "@semai-tuai/auth";
import {
  books,
  chapters,
  db,
  member,
  sourceFiles,
  type chapterRevisions,
  type sourcePages,
} from "@semai-tuai/db";
import { canBuildBook, canContribute, canEditBook, type AppRole } from "@semai-tuai/shared/permissions";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { HttpError } from "./http";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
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
  };
}

export async function getMembershipRole(userId: string, organizationId: string): Promise<string | null> {
  const [row] = await db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, organizationId)))
    .limit(1);
  return row?.role ?? null;
}

export async function requireOrgAccess(
  c: Context,
  organizationId: string,
  options: { requireEditor?: boolean } = {},
): Promise<{ user: SessionUser; role: string }> {
  const user = await requireUser(c);
  const role = await getMembershipRole(user.id, organizationId);
  if (!role) throw new HttpError(404, "Ruang kerja tidak ditemukan");
  if (options.requireEditor && !canContribute(role)) {
    throw new HttpError(403, "Peran Anda tidak mengizinkan membuat atau mengubah buku");
  }
  return { user, role };
}

export async function requireBookAccess(
  c: Context,
  bookId: string,
  mode: "view" | "edit" | "build" = "view",
): Promise<{ user: SessionUser; role: string; book: BookRow }> {
  const user = await requireUser(c);
  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book) throw new HttpError(404, "Buku tidak ditemukan");

  const role = await getMembershipRole(user.id, book.organizationId);
  if (!role) throw new HttpError(404, "Buku tidak ditemukan");
  if (mode === "edit" && !canEditBook(role)) {
    throw new HttpError(403, "Hanya admin yang dapat mengubah langsung; kirim usulan untuk ditinjau");
  }
  if (mode === "build" && !canBuildBook(role)) throw new HttpError(403, "Peran Anda tidak mengizinkan membuat EPUB");
  return { user, role, book };
}

export async function requireChapterAccess(
  c: Context,
  chapterId: string,
  mode: "view" | "edit" = "view",
): Promise<{ user: SessionUser; role: string; book: BookRow; chapter: ChapterRow }> {
  const [chapter] = await db.select().from(chapters).where(eq(chapters.id, chapterId)).limit(1);
  if (!chapter) throw new HttpError(404, "Bab tidak ditemukan");
  const access = await requireBookAccess(c, chapter.bookId, mode);
  return { ...access, chapter };
}

export function roleLabel(role: string): AppRole | null {
  const first = role.split(",")[0]?.trim();
  return first === "owner" || first === "admin" || first === "editor" || first === "reviewer" || first === "viewer"
    ? first
    : null;
}
