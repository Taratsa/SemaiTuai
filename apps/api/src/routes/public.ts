import { auth } from "@semai-tuai/auth";
import { books, db, member } from "@semai-tuai/db";
import type { ChangeEntry, CollectionBook, LeaderboardEntry } from "@semai-tuai/shared";
import { desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { parseUuid } from "../http";

/**
 * Read-only. Visitors see only published books; signed-in people also see their workspaces' books.
 * People are identified by display name, never by email or id.
 */
export const publicRoutes = new Hono();

/** The signed-in viewer's workspaces, if any. */
async function viewerWorkspaces(c: Context): Promise<string[]> {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return [];
  const rows = await db.select({ id: member.organizationId }).from(member).where(eq(member.userId, session.user.id));
  return rows.map((row) => row.id);
}

/** SQL condition on the \`books b\` alias. */
function visibleTo(workspaces: string[]): SQL {
  if (workspaces.length === 0) return sql`b.public_listed`;
  return sql`(b.public_listed or b.organization_id in (${sql.join(workspaces.map((id) => sql`${id}`), sql`, `)}))`;
}

publicRoutes.get("/public/collection", async (c) => {
  const workspaces = await viewerWorkspaces(c);
  const visible = workspaces.length > 0 ? or(eq(books.publicListed, true), inArray(books.organizationId, workspaces)) : eq(books.publicListed, true);
  const listed = await db.select().from(books).where(visible).orderBy(desc(books.updatedAt));
  const stats = await db.execute<{ book_id: string; chapters: number; words: number; pages: number; contributors: string[] | null; updated: Date }>(sql`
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
    from books b where ${visibleTo(workspaces)}
  `);
  const byBook = new Map(stats.rows.map((row) => [row.book_id, row]));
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
      mine: workspaces.includes(book.organizationId),
    };
  });
  return c.json({ books: list });
});

const PAGE_SIZE = 100;

publicRoutes.get("/public/changelog", async (c) => {
  const bookFilter = c.req.query("book");
  const before = new Date(c.req.query("before") ?? "");
  const only = bookFilter ? sql`and b.id = ${parseUuid(bookFilter)}` : sql``;
  const visible = visibleTo(await viewerWorkspaces(c));
  const until = Number.isNaN(before.getTime()) ? new Date(Date.now() + 60_000) : before;
  // Autosaves are grouped per person, chapter, and day (Jakarta time).
  const result = await db.execute<{ book_id: string; book: string; actor: string | null; action: string; detail: string; approved_by: string | null; at: Date }>(sql`
    select * from (
      select b.id as book_id, b.title as book, u.name as actor, 'edit' as action, c.title as detail, null as approved_by, max(r.created_at) as at
        from chapter_revisions r
        join chapters c on c.id = r.chapter_id
        join books b on b.id = c.book_id
        left join "user" u on u.id = r.created_by
        where ${visible} and r.submission_id is null ${only}
        group by b.id, c.id, r.created_by, u.name, (r.created_at at time zone 'Asia/Jakarta')::date
      union all
      select b.id, b.title, s.guest_name, case when s.chapter_id is null then 'new_chapter' else 'contribution' end,
          coalesce(c.title, s.new_title), u.name, s.reviewed_at
        from guest_submissions s
        join books b on b.id = s.book_id
        left join chapters c on c.id = s.chapter_id
        left join "user" u on u.id = s.reviewed_by
        where ${visible} and s.status = 'approved' ${only}
      union all
      select b.id, b.title, u.name, 'build', '', null, d.finished_at
        from builds d join books b on b.id = d.book_id left join "user" u on u.id = d.requested_by
        where ${visible} and d.status = 'succeeded' ${only}
      union all
      select b.id, b.title, u.name, a.action, a.detail, null, a.created_at
        from activity a join books b on b.id = a.book_id left join "user" u on u.id = a.user_id
        where ${visible} ${only}
    ) events
    where at < ${until.toISOString()}::timestamptz
    order by at desc
    limit ${PAGE_SIZE}
  `);
  const entries: ChangeEntry[] = result.rows.map((row) => ({
    bookId: row.book_id,
    book: row.book,
    actor: row.actor ?? "Tim redaksi",
    action: row.action,
    detail: row.detail,
    approvedBy: row.approved_by,
    at: new Date(row.at).toISOString(),
  }));
  return c.json({ entries, next: entries.length === PAGE_SIZE ? entries.at(-1)!.at : null });
});

publicRoutes.get("/public/leaderboard", async (c) => {
  const visible = visibleTo(await viewerWorkspaces(c));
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
  const entries: LeaderboardEntry[] = result.rows.map((row) => ({ ...row, total: row.added + row.deleted }));
  return c.json({ entries });
});
