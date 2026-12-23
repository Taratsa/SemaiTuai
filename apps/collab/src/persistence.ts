import { createHash } from "node:crypto";
import {
  books,
  chapterRevisions,
  chapters,
  chapterYjs,
  db,
  user,
} from "@semai-tuai/db";
import {
  applyMarkdownToYDoc,
  countCharChanges,
  jsonToMarkdown,
  markdownToJson,
  countWordsFromMarkdown,
  yDocToMarkdown,
} from "@semai-tuai/editor-schema";
import { chapterIdFromDocName } from "@semai-tuai/shared";
import { toRole } from "@semai-tuai/shared/permissions";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import * as Y from "yjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CollabContext {
  userId: string;
  role: string;
  chapterId: string;
  bookId: string;
}

export function chapterIdForDocument(documentName: string): string {
  const chapterId = chapterIdFromDocName(documentName);
  if (!chapterId || !UUID_RE.test(chapterId)) {
    throw new Error("Dokumen tidak dikenal");
  }
  return chapterId;
}

/** Every active account may edit chapter text; adding, removing and publishing stay with editors (API). */
export async function authorizeChapter(
  documentName: string,
  tokenUserId: string,
): Promise<CollabContext> {
  const chapterId = chapterIdForDocument(documentName);
  const [row] = await db
    .select({
      chapterId: chapters.id,
      bookId: chapters.bookId,
      role: user.role,
    })
    .from(chapters)
    .innerJoin(books, eq(books.id, chapters.bookId))
    .innerJoin(user, eq(user.id, tokenUserId))
    .where(and(eq(chapters.id, chapterId), or(isNull(user.banned), eq(user.banned, false))))
    .limit(1);

  if (!row) throw new Error("Akses ditolak");
  const role = toRole(row.role);
  return {
    userId: tokenUserId,
    role,
    chapterId: row.chapterId,
    bookId: row.bookId,
  };
}

async function currentMarkdownForChapter(chapterId: string): Promise<string> {
  const [row] = await db
    .select({ markdown: chapterRevisions.markdown })
    .from(chapters)
    .innerJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.id, chapterId))
    .limit(1);
  if (row) return row.markdown;

  const [latest] = await db
    .select({ markdown: chapterRevisions.markdown })
    .from(chapterRevisions)
    .where(eq(chapterRevisions.chapterId, chapterId))
    .orderBy(desc(chapterRevisions.createdAt))
    .limit(1);
  return latest?.markdown ?? "";
}

export async function loadDocument(documentName: string, document: Y.Doc): Promise<Y.Doc> {
  const chapterId = chapterIdForDocument(documentName);
  const [saved] = await db
    .select({ state: chapterYjs.state })
    .from(chapterYjs)
    .where(eq(chapterYjs.chapterId, chapterId))
    .limit(1);

  if (saved?.state && saved.state.byteLength > 0) {
    Y.applyUpdate(document, saved.state);
    return document;
  }

  const markdown = await currentMarkdownForChapter(chapterId);
  applyMarkdownToYDoc(document, markdown);
  return document;
}

export async function persistDocument(
  documentName: string,
  document: Y.Doc,
  userId: string | null,
  submissionId: string | null = null,
  onCapture?: () => void,
): Promise<boolean> {
  const chapterId = chapterIdForDocument(documentName);
  let materialized = false;

  await db.transaction(async (tx) => {
    const [chapter] = await tx
      .select({
        currentRevisionId: chapters.currentRevisionId,
        materializationError: chapters.materializationError,
      })
      .from(chapters)
      .where(eq(chapters.id, chapterId))
      .limit(1)
      .for("update");
    // Deleted while still open somewhere.
    if (!chapter) return;

    // Capture the document only after the row lock: concurrent saves wait their turn and
    // must not write a snapshot taken earlier over a newer state.
    onCapture?.();
    const state = Y.encodeStateAsUpdate(document);
    const now = new Date();
    let markdown: string | null = null;
    let materializationError: string | null = null;
    try {
      markdown = yDocToMarkdown(document);
    } catch (error) {
      materializationError = error instanceof Error ? error.message : "Gagal mengubah bab menjadi Markdown";
      console.error(`[collab] materialization failed for ${documentName}:`, error);
    }
    const contentHash = markdown === null ? null : createHash("sha256").update(markdown).digest("hex");
    const wordCount = markdown === null ? 0 : countWordsFromMarkdown(markdown);
    materialized = markdown !== null;

    await tx
      .insert(chapterYjs)
      .values({ chapterId, state, updatedAt: now })
      .onConflictDoUpdate({
        target: chapterYjs.chapterId,
        set: { state, updatedAt: now },
      });

    if (markdown === null || contentHash === null) {
      await tx
        .update(chapters)
        .set({ materializationError, updatedAt: now })
        .where(eq(chapters.id, chapterId));
      return;
    }

    let currentHash: string | null = null;
    let previous: string | null = null;
    if (chapter.currentRevisionId) {
      const [revision] = await tx
        .select({ contentHash: chapterRevisions.contentHash, markdown: chapterRevisions.markdown })
        .from(chapterRevisions)
        .where(eq(chapterRevisions.id, chapter.currentRevisionId))
        .limit(1);
      currentHash = revision?.contentHash ?? null;
      previous = revision?.markdown ?? null;
    }

    if (currentHash !== contentHash) {
      const revisionId = crypto.randomUUID();
      // Normalise first, so re-formatting imported text is not credited to whoever saved next.
      const changes = previous === null ? { added: 0, deleted: 0 } : countCharChanges(jsonToMarkdown(markdownToJson(previous)), markdown);
      await tx
        .insert(chapterRevisions)
        .values({
          id: revisionId,
          chapterId,
          markdown,
          contentHash,
          wordCount,
          createdBy: userId,
          submissionId,
          charsAdded: changes.added,
          charsDeleted: changes.deleted,
          createdAt: now,
        });
      await tx
        .update(chapters)
        .set({ currentRevisionId: revisionId, materializationError: null, updatedAt: now })
        .where(eq(chapters.id, chapterId));
    } else if (chapter.materializationError !== null) {
      await tx
        .update(chapters)
        .set({ materializationError: null })
        .where(eq(chapters.id, chapterId));
    }
  });
  // False when only the live state was kept and no Markdown revision could be made.
  return materialized;
}
