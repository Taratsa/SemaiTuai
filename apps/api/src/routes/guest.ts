import { createHash } from "node:crypto";
import { passesTurnstile, TURNSTILE_FAILED } from "@semai-tuai/auth/turnstile";
import { assets, books, chapterRevisions, chapters, db, guestSubmissions, sourceFiles, sourcePages, user as users } from "@semai-tuai/db";
import { checkUntrustedContent, countWordsFromMarkdown, jsonToMarkdown, markdownToJson } from "@semai-tuai/editor-schema";
import {
  type ReviewQueue,
  guestSubmissionSchema,
  reviewSubmissionSchema,
  type GuestBook,
  type GuestChapter,
  type SubmissionReview,
  type SubmissionStatus,
  type SubmissionSummary,
} from "@semai-tuai/shared";
import { canEditBook, toRole } from "@semai-tuai/shared/permissions";
import { getStorage } from "@semai-tuai/storage";
import { diff3Merge } from "node-diff3";
import { and, asc, count, desc, eq, inArray, max, isNull, lt } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requireBookAccess, requireUser } from "../access";
import { loadPageMap } from "../page-map";
import { applyToCollabChapter, flushCollabChapters } from "../collab-client";
import { HttpError, parseUuid, readJson, requireUuidParam } from "../http";
import { serializeSourceFile } from "../serializers";

const storage = getStorage();
const MAX_PENDING_PER_BOOK = 50;

/** One canonical spelling, so comparisons and diffs only show real changes. */
const normalize = (markdown: string): string => jsonToMarkdown(markdownToJson(markdown));

interface Scope {
  bookId: string;
  member: { id: string; name: string } | null;
}

/**
 * Who is contributing, and to which book. The path segment is `public-<bookId>` (book open in the
 * collection) or `member-<bookId>` (signed-in contributor).
 */
async function requireScope(c: Context): Promise<Scope> {
  const key = c.req.param("token") ?? "";
  const [, kind, id] = /^(public|member)-(.+)$/.exec(key) ?? [];
  if (kind === "member") {
    const { user, book } = await requireBookAccess(c, parseUuid(id!), "view");
    return { bookId: book.id, member: { id: user.id, name: user.name } };
  }
  if (kind === "public") {
    const [book] = await db
      .select({ id: books.id })
      .from(books)
      .where(and(eq(books.id, parseUuid(id!)), eq(books.publicContrib, true), eq(books.status, "active")))
      .limit(1);
    if (!book) throw new HttpError(404, "Buku ini tidak terbuka untuk kontribusi");
    return { bookId: book.id, member: null };
  }
  throw new HttpError(404, "Buku tidak ditemukan");
}

// Per-address brake on anonymous proposals. One API process, so memory is enough.
const recent = new Map<string, number[]>();
function limitByAddress(c: Context, kind: "submission" | "draft" = "submission"): void {
  const address = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "local";
  const now = Date.now();
  const key = `${kind}:${address}`;
  const hits = (recent.get(key) ?? []).filter((time) => now - time < 3_600_000);
  if (hits.length >= (kind === "draft" ? 30 : 10)) throw new HttpError(429, "Terlalu banyak kiriman. Coba lagi nanti.");
  recent.set(key, [...hits, now]);
}

async function requireBookChapter(bookId: string, chapterId: string) {
  const [chapter] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.bookId, bookId)))
    .limit(1);
  if (!chapter) throw new HttpError(404, "Bab tidak ditemukan");
  return chapter;
}

async function currentRevision(chapterId: string) {
  await flushCollabChapters([chapterId]);
  const [row] = await db
    .select({ id: chapterRevisions.id, markdown: chapterRevisions.markdown })
    .from(chapters)
    .innerJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.id, chapterId))
    .limit(1);
  if (!row) throw new HttpError(409, "Bab ini belum memiliki teks tersimpan");
  return row;
}

function fileResponse(key: string, contentType: string): Response {
  return new Response(Bun.file(storage.absolutePath(key)), {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const guestRoutes = new Hono();

// ---- Contributors: visitors on open books, and signed-in editors. ----

guestRoutes.get("/guest/:token", async (c) => {
  const scope = await requireScope(c);
  const [book] = await db.select().from(books).where(eq(books.id, scope.bookId)).limit(1);
  if (!book) throw new HttpError(404, "Buku tidak ditemukan");
  const [source] = await db.select().from(sourceFiles).where(eq(sourceFiles.bookId, book.id)).limit(1);
  const pages = await db.select().from(sourcePages).where(eq(sourcePages.bookId, book.id)).orderBy(asc(sourcePages.pageNumber));
  const list = await db
    .select({ id: chapters.id, title: chapters.title })
    .from(chapters)
    .where(eq(chapters.bookId, book.id))
    .orderBy(asc(chapters.position));
  const response: GuestBook = {
    member: scope.member !== null,
    title: book.title,
    author: book.author,
    language: book.language,
    sourceFile: source ? serializeSourceFile(source) : null,
    pages: pages.map(({ pageNumber, width, height }) => ({ pageNumber, width, height })),
    chapters: list,
  };
  return c.json(response);
});

guestRoutes.get("/guest/:token/page-map", async (c) => {
  const scope = await requireScope(c);
  return c.json(await loadPageMap(scope.bookId));
});

guestRoutes.get("/guest/:token/chapters/:chapterId", async (c) => {
  const scope = await requireScope(c);
  const chapter = await requireBookChapter(scope.bookId, requireUuidParam(c, "chapterId"));
  const revision = await currentRevision(chapter.id);
  const response: GuestChapter = { baseRevisionId: revision.id, markdown: revision.markdown };
  return c.json(response);
});

guestRoutes.get("/guest/:token/pages/:pageNumber/:variant", async (c) => {
  const scope = await requireScope(c);
  const pageNumber = Number(c.req.param("pageNumber"));
  const variant = c.req.param("variant");
  if (!Number.isInteger(pageNumber) || (variant !== "image" && variant !== "thumb")) {
    throw new HttpError(404, "Halaman tidak ditemukan");
  }
  const [page] = await db
    .select()
    .from(sourcePages)
    .where(and(eq(sourcePages.bookId, scope.bookId), eq(sourcePages.pageNumber, pageNumber)))
    .limit(1);
  if (!page) throw new HttpError(404, "Halaman tidak ditemukan");
  return fileResponse(variant === "image" ? page.imageKey : page.thumbKey, "image/webp");
});

guestRoutes.get("/guest/:token/assets/:assetId", async (c) => {
  const scope = await requireScope(c);
  const assetId = requireUuidParam(c, "assetId");
  const [asset] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), eq(assets.bookId, scope.bookId)))
    .limit(1);
  if (!asset) throw new HttpError(404, "Aset tidak ditemukan");
  return fileResponse(asset.storageKey, asset.mimeType);
});

const submissionLimit = bodyLimit({
  maxSize: 1024 * 1024,
  onError: () => {
    throw new HttpError(413, "Bab ini terlalu panjang untuk dikirim");
  },
});

/** Markdown from outside: book figures and web links only, in the canonical spelling. */
async function acceptMarkdown(bookId: string, input: string): Promise<string> {
  const json = markdownToJson(input);
  const check = checkUntrustedContent(json);
  if (check.problem) throw new HttpError(422, check.problem);
  if (check.assetIds.length > 0) {
    const owned = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.bookId, bookId), inArray(assets.id, check.assetIds)));
    if (owned.length !== check.assetIds.length) throw new HttpError(422, "Gambar harus berupa figur dari buku ini");
  }
  const markdown = jsonToMarkdown(json);
  return markdown;
}

const MAX_DRAFTS_PER_BOOK = 50;
const DRAFT_LIFETIME_MS = 30 * 24 * 3_600_000;

/** A draft can only be changed by whoever holds its id, in the same book and account. */
function ownDraft(scope: Scope, id: string) {
  return and(
    eq(guestSubmissions.id, id),
    eq(guestSubmissions.bookId, scope.bookId),
    eq(guestSubmissions.status, "draft"),
    scope.member ? eq(guestSubmissions.userId, scope.member.id) : isNull(guestSubmissions.userId),
  );
}

/** Unsent work, copied to the server so editors can see it. It cannot be approved. */
guestRoutes.post("/guest/:token/drafts", submissionLimit, async (c) => {
  const scope = await requireScope(c);
  const input = await readJson(c, guestSubmissionSchema);
  let base: string | null = null;
  if (input.chapterId) {
    await requireBookChapter(scope.bookId, input.chapterId);
    const [revision] = await db
      .select({ markdown: chapterRevisions.markdown })
      .from(chapterRevisions)
      .where(and(eq(chapterRevisions.id, input.baseRevisionId ?? "00000000-0000-4000-8000-000000000000"), eq(chapterRevisions.chapterId, input.chapterId)))
      .limit(1);
    if (!revision) throw new HttpError(409, "Muat ulang bab sebelum menyimpan");
    base = revision.markdown;
  }
  const markdown = await acceptMarkdown(scope.bookId, input.markdown);
  // Back to the original text: there is nothing to show.
  if (base !== null && markdown === normalize(base)) {
    if (input.draftId) await db.delete(guestSubmissions).where(ownDraft(scope, input.draftId));
    return c.json({ id: null });
  }

  const values = {
    chapterId: input.chapterId ?? null,
    newTitle: input.chapterId ? "" : input.newTitle || "Tanpa judul",
    baseRevisionId: input.chapterId ? input.baseRevisionId : null,
    guestName: scope.member?.name ?? (input.guestName || "Tamu tanpa nama"),
    note: input.note,
    markdown,
    createdAt: new Date(),
  };
  if (input.draftId) {
    const [updated] = await db.update(guestSubmissions).set(values).where(ownDraft(scope, input.draftId)).returning({ id: guestSubmissions.id });
    if (updated) return c.json({ id: updated.id });
  }

  if (!scope.member) limitByAddress(c, "draft");
  const drafts = and(eq(guestSubmissions.bookId, scope.bookId), eq(guestSubmissions.status, "draft"));
  await db.delete(guestSubmissions).where(and(drafts, lt(guestSubmissions.createdAt, new Date(Date.now() - DRAFT_LIFETIME_MS))));
  const [open] = await db.select({ total: count() }).from(guestSubmissions).where(drafts);
  if ((open?.total ?? 0) >= MAX_DRAFTS_PER_BOOK) throw new HttpError(429, "Terlalu banyak draf untuk buku ini");
  const [row] = await db
    .insert(guestSubmissions)
    .values({ ...values, bookId: scope.bookId, userId: scope.member?.id ?? null, status: "draft" })
    .returning({ id: guestSubmissions.id });
  if (!row) throw new HttpError(500, "Draf gagal disimpan");
  return c.json({ id: row.id }, 201);
});

guestRoutes.delete("/guest/:token/drafts/:draftId", async (c) => {
  const scope = await requireScope(c);
  await db.delete(guestSubmissions).where(ownDraft(scope, requireUuidParam(c, "draftId")));
  return c.json({ ok: true });
});

guestRoutes.post("/guest/:token/submissions", submissionLimit, async (c) => {
  const scope = await requireScope(c);
  const input = await readJson(c, guestSubmissionSchema);
  const guestName = scope.member?.name ?? input.guestName;
  if (!guestName) throw new HttpError(400, "Masukkan nama Anda");

  let base = "";
  if (input.chapterId) {
    await requireBookChapter(scope.bookId, input.chapterId);
    const [revision] = await db
      .select({ markdown: chapterRevisions.markdown })
      .from(chapterRevisions)
      .where(and(eq(chapterRevisions.id, input.baseRevisionId ?? "00000000-0000-4000-8000-000000000000"), eq(chapterRevisions.chapterId, input.chapterId)))
      .limit(1);
    if (!revision) throw new HttpError(409, "Muat ulang bab sebelum mengirim");
    base = revision.markdown;
  } else if (!input.newTitle) {
    throw new HttpError(400, "Beri judul untuk bab baru");
  }

  const markdown = await acceptMarkdown(scope.bookId, input.markdown);
  if (input.chapterId && markdown === normalize(base)) throw new HttpError(422, "Anda belum mengubah apa pun");

  if (!scope.member) {
    limitByAddress(c);
    if (!(await passesTurnstile(c.req.raw, "guest_submit"))) throw new HttpError(403, TURNSTILE_FAILED);
  }
  const [pending] = await db
    .select({ total: count() })
    .from(guestSubmissions)
    .where(and(eq(guestSubmissions.bookId, scope.bookId), eq(guestSubmissions.status, "pending")));
  if ((pending?.total ?? 0) >= MAX_PENDING_PER_BOOK) {
    throw new HttpError(429, "Terlalu banyak usulan menunggu tinjauan. Coba lagi nanti.");
  }

  if (input.draftId) await db.delete(guestSubmissions).where(ownDraft(scope, input.draftId));
  const [row] = await db
    .insert(guestSubmissions)
    .values({
      bookId: scope.bookId,
      userId: scope.member?.id ?? null,
      chapterId: input.chapterId ?? null,
      newTitle: input.chapterId ? "" : input.newTitle,
      baseRevisionId: input.chapterId ? input.baseRevisionId : null,
      guestName,
      note: input.note,
      markdown,
    })
    .returning({ id: guestSubmissions.id });
  if (!row) throw new HttpError(500, "Usulan gagal disimpan");
  return c.json({ id: row.id }, 201);
});

guestRoutes.get("/guest/:token/submissions/:submissionId", async (c) => {
  const scope = await requireScope(c);
  const [row] = await db
    .select({ status: guestSubmissions.status, reviewNote: guestSubmissions.reviewNote })
    .from(guestSubmissions)
    .where(and(eq(guestSubmissions.id, requireUuidParam(c, "submissionId")), eq(guestSubmissions.bookId, scope.bookId)))
    .limit(1);
  if (!row) throw new HttpError(404, "Kiriman tidak ditemukan");
  return c.json(row);
});

// ---- Editors: review. ----

const summaryColumns = {
  id: guestSubmissions.id,
  chapterId: guestSubmissions.chapterId,
  chapterTitle: chapters.title,
  newTitle: guestSubmissions.newTitle,
  guestName: guestSubmissions.guestName,
  note: guestSubmissions.note,
  status: guestSubmissions.status,
  createdAt: guestSubmissions.createdAt,
  reviewNote: guestSubmissions.reviewNote,
};

function toSummary(row: {
  id: string;
  chapterId: string | null;
  chapterTitle: string | null;
  newTitle: string;
  guestName: string;
  note: string;
  status: string;
  createdAt: Date;
  reviewNote: string;
}): SubmissionSummary {
  const { newTitle, ...rest } = row;
  return {
    ...rest,
    chapterTitle: row.chapterTitle ?? `Bab baru: ${newTitle}`,
    status: row.status as SubmissionStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Everything waiting for an editor's decision. */
guestRoutes.get("/reviews", async (c) => {
  const user = await requireUser(c);
  if (!canEditBook(user.role)) return c.json({ canReview: false, submissions: [], books: [] } satisfies ReviewQueue);

  const [submissions, pendingBooks] = await Promise.all([
    db
      .select({ ...summaryColumns, bookId: books.id, bookTitle: books.title, userId: guestSubmissions.userId, userRole: users.role })
      .from(guestSubmissions)
      .innerJoin(books, eq(books.id, guestSubmissions.bookId))
      .leftJoin(chapters, eq(chapters.id, guestSubmissions.chapterId))
      .leftJoin(users, eq(users.id, guestSubmissions.userId))
      .where(eq(guestSubmissions.status, "pending"))
      .orderBy(asc(guestSubmissions.createdAt))
      .limit(100),
    db
      .select({ id: books.id, title: books.title, proposedBy: users.name, userRole: users.role, createdAt: books.createdAt })
      .from(books)
      .innerJoin(users, eq(users.id, books.createdBy))
      .where(eq(books.status, "pending"))
      .orderBy(asc(books.createdAt)),
  ]);
  return c.json({
    canReview: true,
    submissions: submissions.map(({ bookId, bookTitle, userId, userRole, ...row }) => ({
      ...toSummary(row),
      bookId,
      bookTitle,
      role: userId ? toRole(userRole) : "guest",
    })),
    books: pendingBooks.map(({ userRole, ...book }) => ({ ...book, role: toRole(userRole), createdAt: book.createdAt.toISOString() })),
  } satisfies ReviewQueue);
});

guestRoutes.get("/books/:bookId/submissions", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "edit");
  const rows = await db
    .select(summaryColumns)
    .from(guestSubmissions)
    .leftJoin(chapters, eq(chapters.id, guestSubmissions.chapterId))
    .where(eq(guestSubmissions.bookId, bookId))
    .orderBy(desc(guestSubmissions.createdAt))
    .limit(100);
  return c.json({ submissions: rows.map(toSummary) });
});

async function loadReview(c: Context): Promise<SubmissionReview & { userId: string; bookId: string }> {
  const id = parseUuid(c.req.param("submissionId") ?? "");
  const [row] = await db
    .select({ ...summaryColumns, bookId: guestSubmissions.bookId, markdown: guestSubmissions.markdown, base: chapterRevisions.markdown })
    .from(guestSubmissions)
    .leftJoin(chapters, eq(chapters.id, guestSubmissions.chapterId))
    .leftJoin(chapterRevisions, eq(chapterRevisions.id, guestSubmissions.baseRevisionId))
    .where(eq(guestSubmissions.id, id))
    .limit(1);
  if (!row) throw new HttpError(404, "Usulan tidak ditemukan");
  const { user } = await requireBookAccess(c, row.bookId, "edit");

  const { bookId, markdown, base, ...summary } = row;
  if (!row.chapterId) return { ...toSummary(summary), current: "", result: markdown, conflict: false, userId: user.id, bookId };

  const current = normalize((await currentRevision(row.chapterId)).markdown);
  // Three-way merge: the proposed changes on top of whatever the chapter says now.
  const regions = diff3Merge(current.split("\n"), normalize(base ?? "").split("\n"), markdown.split("\n"));
  const conflict = regions.some((region) => region.conflict);
  const result = conflict ? markdown : normalize(regions.flatMap((region) => region.ok ?? []).join("\n"));
  return { ...toSummary(summary), current, result, conflict, userId: user.id, bookId };
}

/** Adds an approved new chapter at the end of the book. */
async function createProposedChapter(bookId: string, title: string, markdown: string, userId: string, submissionId: string): Promise<void> {
  const chapterId = crypto.randomUUID();
  const revisionId = crypto.randomUUID();
  await db.transaction(async (tx) => {
    const [last] = await tx.select({ position: max(chapters.position) }).from(chapters).where(eq(chapters.bookId, bookId));
    await tx.insert(chapters).values({ id: chapterId, bookId, title, position: (last?.position ?? -1) + 1, currentRevisionId: revisionId });
    await tx.insert(chapterRevisions).values({
      id: revisionId,
      chapterId,
      markdown,
      contentHash: createHash("sha256").update(markdown).digest("hex"),
      wordCount: countWordsFromMarkdown(markdown),
      createdBy: userId,
      submissionId,
      charsAdded: markdown.length,
    });
  });
}

guestRoutes.get("/submissions/:submissionId", async (c) => {
  const { userId: _userId, bookId: _bookId, ...review } = await loadReview(c);
  return c.json(review);
});

guestRoutes.post("/submissions/:submissionId/review", async (c) => {
  const review = await loadReview(c);
  const input = await readJson(c, reviewSubmissionSchema);
  if (input.decision === "approve" && input.expectedCurrent !== review.current) {
    throw new HttpError(409, "Bab berubah saat Anda meninjau. Periksa perbedaan terbaru, lalu coba lagi.");
  }

  // Claim first, so two admins cannot both apply the same submission.
  const claimed = await db
    .update(guestSubmissions)
    .set({
      status: input.decision === "approve" ? "approved" : "rejected",
      reviewedBy: review.userId,
      reviewedAt: new Date(),
      reviewNote: input.decision === "reject" ? input.note : "",
    })
    .where(and(eq(guestSubmissions.id, review.id), eq(guestSubmissions.status, "pending")))
    .returning({ id: guestSubmissions.id });
  if (claimed.length === 0) throw new HttpError(409, "Kiriman ini sudah ditinjau");

  if (input.decision === "approve") {
    try {
      if (review.chapterId) {
        await applyToCollabChapter({
          chapterId: review.chapterId,
          expected: review.current,
          markdown: review.result,
          userId: review.userId,
          submissionId: review.id,
        });
      } else {
        const title = review.chapterTitle.replace(/^Bab baru: /, "");
        await createProposedChapter(review.bookId, title, review.result, review.userId, review.id);
      }
    } catch (error) {
      await db
        .update(guestSubmissions)
        .set({ status: "pending", reviewedBy: null, reviewedAt: null })
        .where(eq(guestSubmissions.id, review.id));
      throw error;
    }
  }
  return c.json({ ok: true });
});

