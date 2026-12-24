import { logActivity } from "../activity";
import { flushCollabChapters } from "../collab-client";
import { loadPageMap } from "../page-map";
import { createHash } from "node:crypto";
import { countWordsFromMarkdown } from "@semai-tuai/editor-schema";
import { canEditBook } from "@semai-tuai/shared/permissions";
import { getStorage } from "@semai-tuai/storage";
import { createBookSchema, createChapterSchema, updateBookSchema, updateChapterSchema, type ChapterText } from "@semai-tuai/shared";
import { books, chapterRevisions, chapters, db, guestSubmissions } from "@semai-tuai/db";
import { and, eq, max } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { requireBookAccess, requireChapterAccess, requireUser } from "../access";
import { getBookDetail, listBookSummaries } from "../book-service";
import { HttpError, readJson, requireUuidParam } from "../http";
import { serializeChapter } from "../serializers";

function titleForNewChapter(kind: "front_matter" | "chapter" | "back_matter", position: number): string {
  if (kind === "front_matter") return "Bagian Depan";
  if (kind === "back_matter") return "Bagian Belakang";
  return `Bab ${position + 1}`;
}

function revisionSeed(title: string): { markdown: string; contentHash: string; wordCount: number } {
  const markdown = `# ${title}\n\n`;
  return {
    markdown,
    contentHash: createHash("sha256").update(markdown).digest("hex"),
    wordCount: countWordsFromMarkdown(markdown),
  };
}

export const bookRoutes = new Hono();

bookRoutes.get("/books", async (c) => {
  await requireUser(c);
  return c.json({ books: await listBookSummaries() });
});

bookRoutes.post("/books", async (c) => {
  const input = await readJson(c, createBookSchema);
  const user = await requireUser(c);
  const { role } = user;

  const bookId = crypto.randomUUID();
  const chapterId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const chapterTitle = "Bab 1";
  const seed = revisionSeed(chapterTitle);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(books).values({
      id: bookId,
      status: canEditBook(role) ? "active" : "pending",
      title: input.title,
      subtitle: input.subtitle,
      author: input.author,
      language: input.language,
      publisher: input.publisher,
      rights: input.rights,
      description: input.description,
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(chapters).values({
      id: chapterId,
      bookId,
      title: chapterTitle,
      position: 0,
      kind: "chapter",
      currentRevisionId: revisionId,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(chapterRevisions).values({
      id: revisionId,
      chapterId,
      markdown: seed.markdown,
      contentHash: seed.contentHash,
      wordCount: seed.wordCount,
      createdBy: user.id,
      createdAt: now,
    });
  });

  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book) throw new HttpError(500, "Buku gagal dibuat");
  return c.json({ book: await getBookDetail(book, role) }, 201);
});

bookRoutes.get("/books/:bookId", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { book, role } = await requireBookAccess(c, bookId, "view");
  return c.json({ book: await getBookDetail(book, role) });
});

bookRoutes.patch("/books/:bookId", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user, book, role } = await requireBookAccess(c, bookId, "edit");
  const parsed = await readJson(c, updateBookSchema);

  const [updated] = await db
    .update(books)
    .set({
      title: parsed.title,
      subtitle: parsed.subtitle,
      author: parsed.author,
      language: parsed.language,
      publisher: parsed.publisher,
      rights: parsed.rights,
      description: parsed.description,
      updatedAt: new Date(),
    })
    .where(eq(books.id, book.id))
    .returning();

  if (!updated) throw new HttpError(404, "Buku tidak ditemukan");
  await logActivity(book.id, user.id, "update_details");
  return c.json({ book: await getBookDetail(updated, role) });
});

bookRoutes.post("/books/:bookId/chapters", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user, book } = await requireBookAccess(c, bookId, "edit");
  const input = await readJson(c, createChapterSchema);

  const [positionRow] = await db
    .select({ maxPosition: max(chapters.position) })
    .from(chapters)
    .where(eq(chapters.bookId, book.id));
  const position = positionRow?.maxPosition == null ? 0 : positionRow.maxPosition + 1;
  const title = input.title ?? titleForNewChapter(input.kind, position);
  const chapterId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  const seed = revisionSeed(title);
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(chapters).values({
      id: chapterId,
      bookId: book.id,
      title,
      position,
      kind: input.kind,
      currentRevisionId: revisionId,
      sourcePageStart: input.sourcePageStart ?? null,
      sourcePageEnd: input.sourcePageEnd ?? null,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(chapterRevisions).values({
      id: revisionId,
      chapterId,
      markdown: seed.markdown,
      contentHash: seed.contentHash,
      wordCount: seed.wordCount,
      createdBy: user.id,
      createdAt: now,
    });
    await tx.update(books).set({ updatedAt: now }).where(eq(books.id, book.id));
  });

  const [row] = await db.select().from(chapters).where(eq(chapters.id, chapterId)).limit(1);
  if (!row) throw new HttpError(500, "Bab gagal dibuat");
  return c.json({ chapter: serializeChapter(row, seed.wordCount) }, 201);
});

bookRoutes.patch("/chapters/:chapterId", async (c) => {
  const chapterId = requireUuidParam(c, "chapterId");
  const { user, chapter } = await requireChapterAccess(c, chapterId, "edit");
  const input = await readJson(c, updateChapterSchema);
  if (input.title !== chapter.title) await logActivity(chapter.bookId, user.id, "rename_chapter", input.title);
  const now = new Date();

  await db
    .update(chapters)
    .set({ title: input.title, updatedAt: now })
    .where(eq(chapters.id, chapter.id));

  const [row] = await db
    .select({ chapter: chapters, wordCount: chapterRevisions.wordCount })
    .from(chapters)
    .leftJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.id, chapter.id))
    .limit(1);

  if (!row) throw new HttpError(404, "Bab tidak ditemukan");
  return c.json({ chapter: serializeChapter(row.chapter, row.wordCount) });
});

/** Removes the chapter with its saved versions; there is no undo. */
bookRoutes.delete("/chapters/:chapterId", async (c) => {
  const { user, chapter } = await requireChapterAccess(c, requireUuidParam(c, "chapterId"), "edit");
  const [pending] = await db
    .select({ id: guestSubmissions.id })
    .from(guestSubmissions)
    .where(and(eq(guestSubmissions.chapterId, chapter.id), eq(guestSubmissions.status, "pending")))
    .limit(1);
  if (pending) throw new HttpError(409, "Bab ini punya usulan yang menunggu tinjauan. Setujui atau tolak dulu.");
  await db.transaction(async (tx) => {
    await tx.delete(chapters).where(eq(chapters.id, chapter.id));
    await tx.update(books).set({ updatedAt: new Date() }).where(eq(books.id, chapter.bookId));
  });
  await logActivity(chapter.bookId, user.id, "delete_chapter", chapter.title);
  return c.json({ ok: true });
});

/** The saved text of every chapter, for searching across the book. */
bookRoutes.get("/books/:bookId/chapter-texts", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "view");
  const open = await db.select({ id: chapters.id }).from(chapters).where(eq(chapters.bookId, bookId));
  // So that what was just typed is found.
  await flushCollabChapters(open.map((chapter) => chapter.id));
  const rows: ChapterText[] = await db
    .select({ id: chapters.id, markdown: chapterRevisions.markdown })
    .from(chapters)
    .innerJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.bookId, bookId));
  return c.json({ chapters: rows });
});

bookRoutes.get("/books/:bookId/page-map", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "view");
  return c.json(await loadPageMap(bookId));
});

bookRoutes.post("/books/:bookId/approve", async (c) => {
  const { user, book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "edit");
  await db.update(books).set({ status: "active", updatedAt: new Date() }).where(eq(books.id, book.id));
  await logActivity(book.id, user.id, "approve_book");
  return c.json({ ok: true });
});

/** Only a proposed book can be rejected (deleted); approved books stay. */
bookRoutes.delete("/books/:bookId", async (c) => {
  const { book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "edit");
  if (book.status !== "pending") throw new HttpError(409, "Hanya buku usulan yang dapat ditolak");
  await db.delete(books).where(eq(books.id, book.id));
  const storage = getStorage();
  for (const prefix of ["pdfs", "pages", "thumbs", "assets", "builds", "covers"]) {
    await storage.removePrefix(`${prefix}/${book.id}`).catch(() => {});
  }
  return c.json({ ok: true });
});

/** Publishing: `listed` shows title, progress, and history; `open` also exposes text and scans to anyone. */
bookRoutes.put("/books/:bookId/collection", async (c) => {
  const { book } = await requireBookAccess(c, requireUuidParam(c, "bookId"), "edit");
  const input = await readJson(c, z.object({ listed: z.boolean().optional(), open: z.boolean().optional(), completed: z.boolean().optional() }));
  if ((input.listed || input.open) && book.status !== "active") throw new HttpError(409, "Setujui buku ini terlebih dahulu");
  const listed = input.open ? true : (input.listed ?? book.publicListed);
  await db
    .update(books)
    .set({ publicListed: listed, publicContrib: listed && (input.open ?? book.publicContrib), completed: input.completed ?? book.completed })
    .where(eq(books.id, book.id));
  return c.json({ ok: true });
});
