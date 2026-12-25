import { auth } from "@semai-tuai/auth";
import { books, builds, db } from "@semai-tuai/db";
import type { ChangeEntry, CollectionBook, FinishedBook, LeaderboardEntry } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { downloadFilename } from "../download";
import { HttpError, parseUuid, requireUuidParam } from "../http";

const storage = getStorage();

/**
 * Read-only. Visitors see only published books; signed-in people see every book.
 * People are identified by display name, never by email or id.
 */
export const publicRoutes = new Hono();

async function isSignedIn(c: Context): Promise<boolean> {
  return (await auth.api.getSession({ headers: c.req.raw.headers })) !== null;
}

/** SQL condition on the \`books b\` alias. */
function visibleTo(signedIn: boolean): SQL {
  return signedIn ? sql`true` : sql`b.public_listed`;
}

type PublicBookStatsRow = {
  book_id: string;
  chapters: number;
  words: number;
  pages: number;
  contributors: string[] | null;
  updated: Date;
};

async function publicBookStats(condition: SQL): Promise<Map<string, PublicBookStatsRow>> {
  const stats = await db.execute<PublicBookStatsRow>(sql`
    select b.id as book_id,
      (select count(*)::int from chapters c where c.book_id = b.id) as chapters,
      (select coalesce(sum(r.word_count), 0)::int from chapters c join chapter_revisions r on r.id = c.current_revision_id where c.book_id = b.id) as words,
      (select coalesce(max(page_count), 0)::int from source_files s where s.book_id = b.id) as pages,
      (select array_agg(distinct name) from (
        select s.guest_name as name from guest_submissions s where s.book_id = b.id and s.status = 'approved'
        union
        select u.name from chapters c join chapter_revisions r on r.chapter_id = c.id join "user" u on u.id = r.created_by
          where c.book_id = b.id and r.submission_id is null
      ) people) as contributors,
      greatest(b.updated_at, coalesce((select max(r.created_at) from chapters c join chapter_revisions r on r.chapter_id = c.id where c.book_id = b.id), b.updated_at)) as updated
    from books b where ${condition}
  `);
  return new Map(stats.map((row) => [row.book_id, row]));
}

publicRoutes.get("/public/collection", async (c) => {
  const signedIn = await isSignedIn(c);
  const listed = await db
    .select()
    .from(books)
    .where(signedIn ? undefined : eq(books.publicListed, true))
    .orderBy(desc(books.updatedAt));
  const byBook = await publicBookStats(visibleTo(signedIn));
  const list: CollectionBook[] = listed.map((book) => {
    const row = byBook.get(book.id);
    return {
      id: book.id,
      title: book.title,
      author: book.author,
      description: book.description,
      pageCount: row?.pages ?? 0,
      chapterCount: row?.chapters ?? 0,
      wordCount: row?.words ?? 0,
      updatedAt: new Date(row?.updated ?? book.updatedAt).toISOString(),
      contributors: row?.contributors ?? [],
      completed: book.completed,
      openForContributions: book.publicContrib,
      published: book.publicListed,
      mine: signedIn,
    };
  });
  return c.json({ books: list });
});

/** Published, completed books shown on /hasil-kerja, with their latest validated EPUB. */
publicRoutes.get("/public/finished", async (c) => {
  const signedIn = await isSignedIn(c);
  const listed = await db
    .select()
    .from(books)
    .where(and(eq(books.publicListed, true), eq(books.completed, true)))
    .orderBy(desc(books.updatedAt));
  if (listed.length === 0) return c.json({ books: [] });

  const ids = listed.map((book) => book.id);
  const byBook = await publicBookStats(sql`b.public_listed and b.completed`);
  const buildRows = await db
    .selectDistinctOn([builds.bookId], {
      bookId: builds.bookId,
      artifactKey: builds.artifactKey,
      artifactSize: builds.artifactSize,
      finishedAt: builds.finishedAt,
    })
    .from(builds)
    .where(and(inArray(builds.bookId, ids), eq(builds.status, "succeeded")))
    .orderBy(builds.bookId, desc(builds.createdAt));
  const buildsByBook = new Map(buildRows.map((build) => [build.bookId, build]));

  const list: FinishedBook[] = listed.map((book) => {
    const row = byBook.get(book.id);
    const build = buildsByBook.get(book.id);
    const coverVersion = book.coverKey?.split("/").pop();
    return {
      id: book.id,
      title: book.title,
      subtitle: book.subtitle,
      author: book.author,
      publisher: book.publisher,
      description: book.description,
      pageCount: row?.pages ?? 0,
      chapterCount: row?.chapters ?? 0,
      wordCount: row?.words ?? 0,
      updatedAt: new Date(row?.updated ?? book.updatedAt).toISOString(),
      contributors: row?.contributors ?? [],
      openForContributions: book.publicContrib,
      coverUrl: book.coverKey ? `/api/public/books/${book.id}/cover?v=${coverVersion ?? ""}` : null,
      epub: build?.artifactKey
        ? {
            url: `/api/public/books/${book.id}/epub`,
            finishedAt: build.finishedAt?.toISOString() ?? null,
            size: build.artifactSize,
          }
        : null,
      mine: signedIn,
    };
  });
  return c.json({ books: list });
});

publicRoutes.get("/public/books/:bookId/cover", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book || !book.publicListed || !book.coverKey) throw new HttpError(404, "Sampul tidak ditemukan");
  return new Response(Bun.file(storage.absolutePath(book.coverKey)), {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
});

publicRoutes.get("/public/books/:bookId/epub", async (c) => {
  const bookId = requireUuidParam(c, "bookId");
  const [book] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  if (!book || !book.publicListed || !book.completed) throw new HttpError(404, "EPUB tidak ditemukan");
  const [build] = await db
    .select()
    .from(builds)
    .where(and(eq(builds.bookId, book.id), eq(builds.status, "succeeded")))
    .orderBy(desc(builds.createdAt))
    .limit(1);
  if (!build?.artifactKey) throw new HttpError(404, "EPUB belum tersedia");
  const file = Bun.file(storage.absolutePath(build.artifactKey));
  if (!(await file.exists())) throw new HttpError(404, "Berkas EPUB tidak ada di penyimpanan");
  const names = downloadFilename(book.title);
  return new Response(file, {
    headers: {
      "Content-Type": "application/epub+zip",
      "Content-Length": String(file.size),
      "Content-Disposition": `attachment; filename="${names.ascii}"; filename*=UTF-8''${names.encoded}`,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
});

const PAGE_SIZE = 100;

publicRoutes.get("/public/changelog", async (c) => {
  const bookFilter = c.req.query("book");
  const before = new Date(c.req.query("before") ?? "");
  const only = bookFilter ? sql`and b.id = ${parseUuid(bookFilter)}` : sql``;
  const visible = visibleTo(await isSignedIn(c));
  const until = Number.isNaN(before.getTime()) ? new Date(Date.now() + 60_000) : before;
  // Autosaves are grouped per person, chapter, and day (Jakarta time).
  const result = await db.execute<{ book_id: string; book: string; actor: string | null; action: string; detail: string; approved_by: string | null; at: Date; revision_id: string | null }>(sql`
    select * from (
      select b.id as book_id, b.title as book, u.name as actor, 'edit' as action, c.title as detail, null as approved_by, max(r.created_at) as at,
          (array_agg(r.id order by r.created_at desc, r.id desc))[1] as revision_id
        from chapter_revisions r
        join chapters c on c.id = r.chapter_id
        join books b on b.id = c.book_id
        left join "user" u on u.id = r.created_by
        where ${visible} and r.submission_id is null ${only}
        group by b.id, c.id, r.created_by, u.name, (r.created_at at time zone 'Asia/Jakarta')::date
      union all
      select b.id, b.title, s.guest_name, case when s.chapter_id is null then 'new_chapter' else 'contribution' end,
          coalesce(c.title, s.new_title), u.name, s.reviewed_at,
          (select r.id from chapter_revisions r where r.submission_id = s.id order by r.created_at desc limit 1)
        from guest_submissions s
        join books b on b.id = s.book_id
        left join chapters c on c.id = s.chapter_id
        left join "user" u on u.id = s.reviewed_by
        where ${visible} and s.status = 'approved' ${only}
      union all
      select b.id, b.title, u.name, 'build', '', null, d.finished_at, null
        from builds d join books b on b.id = d.book_id left join "user" u on u.id = d.requested_by
        where ${visible} and d.status = 'succeeded' ${only}
      union all
      select b.id, b.title, u.name, a.action, a.detail, null, a.created_at, null
        from activity a join books b on b.id = a.book_id left join "user" u on u.id = a.user_id
        where ${visible} ${only}
    ) events
    where at < ${until.toISOString()}::timestamptz
    order by at desc
    limit ${PAGE_SIZE}
  `);
  const entries: ChangeEntry[] = result.map((row) => ({
    bookId: row.book_id,
    book: row.book,
    actor: row.actor ?? "Tim redaksi",
    action: row.action,
    detail: row.detail,
    approvedBy: row.approved_by,
    at: new Date(row.at).toISOString(),
    revisionId: row.revision_id,
  }));
  return c.json({ entries, next: entries.length === PAGE_SIZE ? entries.at(-1)!.at : null });
});

/**
 * The text behind one changelog line. A day's saves by one person are split wherever someone else
 * saved in between, so each part holds only that person's changes.
 */
publicRoutes.get("/public/changelog/:revisionId", async (c) => {
  const revisionId = requireUuidParam(c, "revisionId");
  const visible = visibleTo(await isSignedIn(c));
  const parts = await db.execute<{ before: string; after: string }>(sql`
    with target as (
      select r.id, r.chapter_id, r.created_by, r.submission_id, r.created_at
        from chapter_revisions r
        join chapters c on c.id = r.chapter_id
        join books b on b.id = c.book_id
        where r.id = ${revisionId} and ${visible}
    ), history as (
      select r.id, r.markdown, r.created_at,
          lag(r.markdown) over w as previous,
          coalesce(r.submission_id is not distinct from t.submission_id
            and (t.submission_id is not null or (r.created_by is not distinct from t.created_by
              and (r.created_at at time zone 'Asia/Jakarta')::date = (t.created_at at time zone 'Asia/Jakarta')::date)), false) as mine
        from chapter_revisions r join target t on t.chapter_id = r.chapter_id
        where (r.created_at, r.id) <= (t.created_at, t.id)
        window w as (order by r.created_at, r.id)
    ), runs as (
      select *, count(*) filter (where not mine) over (order by created_at, id) as run from history
    )
    select coalesce((array_agg(previous order by created_at, id))[1], '') as before,
        (array_agg(markdown order by created_at desc, id desc))[1] as after
      from runs where mine group by run order by run
  `);
  if (parts.length === 0) throw new HttpError(404, "Perubahan tidak ditemukan");
  return c.json({ parts: [...parts] });
});

publicRoutes.get("/public/leaderboard", async (c) => {
  const visible = visibleTo(await isSignedIn(c));
  // An approved proposal is credited to whoever wrote it, not to the approver who saved it.
  const result = await db.execute<{ name: string; guest: boolean; added: number; deleted: number; books: number }>(sql`
    select coalesce(max(u.name), max(s.guest_name), 'Tim redaksi') as name,
      bool_and(s.id is not null and s.user_id is null) as guest,
      sum(r.chars_added)::int as added, sum(r.chars_deleted)::int as deleted, count(distinct b.id)::int as books
    from chapter_revisions r
    join chapters c on c.id = r.chapter_id
    join books b on b.id = c.book_id
    left join guest_submissions s on s.id = r.submission_id
    left join "user" u on u.id = case when s.id is null then r.created_by else s.user_id end
    where ${visible} and r.chars_added + r.chars_deleted > 0 and (u.id is not null or s.id is not null)
    group by coalesce(u.id, 'tamu:' || lower(trim(s.guest_name)))
    order by sum(r.chars_added + r.chars_deleted) desc
    limit 100
  `);
  const entries: LeaderboardEntry[] = result.map((row) => ({ ...row, total: row.added + row.deleted }));
  return c.json({ entries });
});
