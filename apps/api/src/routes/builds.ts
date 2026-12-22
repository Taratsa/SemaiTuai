import { chapterRevisions, chapters, books, builds, db } from "@semai-tuai/db";
import { buildSnapshotSchema, type BuildSnapshot } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireBookAccess, requireUser } from "../access";
import { flushCollabChapters } from "../collab-client";
import { HttpError, requireUuidParam } from "../http";
import { enqueueBuildEpub } from "../queue";
import { serializeBuild, serializeBuildDetail } from "../serializers";

const storage = getStorage();
const ASSET_REF_RE = /asset:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

function downloadFilename(title: string): { ascii: string; encoded: string } {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 80);
  return {
    ascii: `${slug || "buku"}.epub`,
    encoded: encodeURIComponent(`${title}.epub`),
  };
}

export const buildRoutes = new Hono();

buildRoutes.post("/books/:bookId/builds", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const { user, book } = await requireBookAccess(c, bookId, "build");

  const chapterList = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(eq(chapters.bookId, book.id))
    .orderBy(chapters.position);
  if (chapterList.length === 0) throw new HttpError(409, "Tambahkan setidaknya satu bab sebelum membuat EPUB");

  await flushCollabChapters(chapterList.map((chapter) => chapter.id));

  const rows = await db
    .select({ chapter: chapters, revision: chapterRevisions })
    .from(chapters)
    .leftJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.bookId, book.id))
    .orderBy(chapters.position);

  const snapshotChapters: BuildSnapshot["chapters"] = [];
  const assetIds = new Set<string>();

  for (const row of rows) {
    if (!row.revision) {
      throw new HttpError(
        409,
        `Bab "${row.chapter.title}" belum memiliki Markdown tersimpan. Buka di editor, lalu coba lagi.`,
      );
    }
    snapshotChapters.push({
      chapterId: row.chapter.id,
      title: row.chapter.title,
      position: row.chapter.position,
      revisionId: row.revision.id,
      contentHash: row.revision.contentHash,
    });
    for (const match of row.revision.markdown.matchAll(ASSET_REF_RE)) {
      const assetId = match[1];
      if (assetId) assetIds.add(assetId);
    }
  }

  const snapshot = buildSnapshotSchema.parse({
    bookId: book.id,
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    language: book.language,
    publisher: book.publisher,
    rights: book.rights,
    description: book.description,
    chapters: snapshotChapters,
    assetIds: [...assetIds],
  });

  const [build] = await db
    .insert(builds)
    .values({
      bookId: book.id,
      status: "queued",
      requestedBy: user.id,
      snapshot,
      log: "",
    })
    .returning();
  if (!build) throw new HttpError(500, "Gagal memulai pembuatan EPUB");

  try {
    await enqueueBuildEpub(build.id, book.id);
  } catch (error) {
    console.error("[api] failed to queue EPUB build", error);
    const [failed] = await db
      .update(builds)
      .set({ status: "failed", error: "Gagal mengantrekan pembuatan EPUB", finishedAt: new Date() })
      .where(eq(builds.id, build.id))
      .returning();
    throw new HttpError(503, `Gagal mengantrekan pembuatan EPUB: ${failed?.error ?? "Redis tidak tersedia"}`);
  }

  return c.json({ build: serializeBuildDetail(build) }, 201);
});

buildRoutes.get("/books/:bookId/builds", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  await requireBookAccess(c, bookId, "view");
  const rows = await db
    .select()
    .from(builds)
    .where(eq(builds.bookId, bookId))
    .orderBy(desc(builds.createdAt))
    .limit(30);
  return c.json({ builds: rows.map(serializeBuild) });
});

buildRoutes.get("/builds/:buildId", async (c) => {
  const buildId = requireUuidParam(c, "buildId");
  await requireUser(c);
  const [build] = await db.select().from(builds).where(eq(builds.id, buildId)).limit(1);
  if (!build) throw new HttpError(404, "Pembuatan EPUB tidak ditemukan");
  await requireBookAccess(c, build.bookId, "view");
  return c.json({ build: serializeBuildDetail(build) });
});

buildRoutes.get("/builds/:buildId/download", async (c) => {
  const buildId = requireUuidParam(c, "buildId");
  await requireUser(c);
  const [build] = await db.select().from(builds).where(eq(builds.id, buildId)).limit(1);
  if (!build) throw new HttpError(404, "Pembuatan EPUB tidak ditemukan");
  const { book } = await requireBookAccess(c, build.bookId, "view");
  if (build.status !== "succeeded" || !build.artifactKey) {
    throw new HttpError(409, "Pembuatan ini belum memiliki EPUB yang dapat diunduh");
  }

  const file = Bun.file(storage.absolutePath(build.artifactKey));
  if (!(await file.exists())) throw new HttpError(404, "Berkas EPUB tidak ada di penyimpanan");
  const names = downloadFilename(book.title);

  return new Response(file, {
    headers: {
      "Content-Type": "application/epub+zip",
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${names.ascii}"; filename*=UTF-8''${names.encoded}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
