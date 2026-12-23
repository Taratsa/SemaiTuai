import { chapterRevisions, db, guestSubmissions, user } from "@semai-tuai/db";
import type { RevisionDiff, RevisionSummary } from "@semai-tuai/shared";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { requireChapterAccess } from "../access";
import { logActivity } from "../activity";
import { applyToCollabChapter, flushCollabChapters } from "../collab-client";
import { HttpError, requireUuidParam } from "../http";

const MAX_LISTED = 200;

export const historyRoutes = new Hono();

historyRoutes.get("/chapters/:chapterId/revisions", async (c) => {
  const { chapter } = await requireChapterAccess(c, requireUuidParam(c, "chapterId"), "view");
  // So that what is on screen right now is in the list.
  await flushCollabChapters([chapter.id]);
  const rows = await db
    .select({
      id: chapterRevisions.id,
      createdAt: chapterRevisions.createdAt,
      author: sql<string>`coalesce(${guestSubmissions.guestName}, ${user.name}, 'Tim redaksi')`,
      wordCount: chapterRevisions.wordCount,
      charsAdded: chapterRevisions.charsAdded,
      charsDeleted: chapterRevisions.charsDeleted,
    })
    .from(chapterRevisions)
    .leftJoin(user, eq(user.id, chapterRevisions.createdBy))
    .leftJoin(guestSubmissions, eq(guestSubmissions.id, chapterRevisions.submissionId))
    .where(eq(chapterRevisions.chapterId, chapter.id))
    .orderBy(desc(chapterRevisions.createdAt))
    .limit(MAX_LISTED);
  const revisions: RevisionSummary[] = rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
  return c.json({ revisions });
});

/** Puts an old version back. It is saved as a new version, so the replaced text stays in the history. */
historyRoutes.post("/chapters/:chapterId/revisions/:revisionId/restore", async (c) => {
  const { user: actor, chapter } = await requireChapterAccess(c, requireUuidParam(c, "chapterId"), "edit");
  const [revision] = await db
    .select({ markdown: chapterRevisions.markdown, createdAt: chapterRevisions.createdAt })
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.id, requireUuidParam(c, "revisionId")), eq(chapterRevisions.chapterId, chapter.id)))
    .limit(1);
  if (!revision) throw new HttpError(404, "Versi tidak ditemukan");
  await applyToCollabChapter({ chapterId: chapter.id, markdown: revision.markdown, userId: actor.id });
  await logActivity(chapter.bookId, actor.id, "restore_version", chapter.title);
  return c.json({ ok: true });
});

historyRoutes.get("/chapters/:chapterId/revisions/:revisionId", async (c) => {
  const { chapter } = await requireChapterAccess(c, requireUuidParam(c, "chapterId"), "view");
  const [revision] = await db
    .select({ markdown: chapterRevisions.markdown, createdAt: chapterRevisions.createdAt })
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.id, requireUuidParam(c, "revisionId")), eq(chapterRevisions.chapterId, chapter.id)))
    .limit(1);
  if (!revision) throw new HttpError(404, "Versi tidak ditemukan");
  const [previous] = await db
    .select({ markdown: chapterRevisions.markdown })
    .from(chapterRevisions)
    .where(and(eq(chapterRevisions.chapterId, chapter.id), lt(chapterRevisions.createdAt, revision.createdAt)))
    .orderBy(desc(chapterRevisions.createdAt))
    .limit(1);
  const diff: RevisionDiff = { before: previous?.markdown ?? "", after: revision.markdown };
  return c.json(diff);
});
