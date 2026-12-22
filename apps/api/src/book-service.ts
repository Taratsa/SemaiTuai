import type { BookDetail, BookSummary, BuildSummary, PageInfo } from "@semai-tuai/shared";
import {
  books,
  builds,
  chapterRevisions,
  chapters,
  db,
  sourceFiles,
  sourcePages,
} from "@semai-tuai/db";
import { count, desc, eq, inArray } from "drizzle-orm";
import type { BookRow } from "./access";
import { serializeBuild, serializeChapter, serializeSourceFile } from "./serializers";

async function latestBuildsByBook(bookIds: string[]): Promise<Map<string, BuildSummary>> {
  const result = new Map<string, BuildSummary>();
  if (bookIds.length === 0) return result;

  const rows = await db
    .selectDistinctOn([builds.bookId], {
      id: builds.id,
      bookId: builds.bookId,
      status: builds.status,
      requestedBy: builds.requestedBy,
      snapshot: builds.snapshot,
      artifactKey: builds.artifactKey,
      artifactSize: builds.artifactSize,
      sha256: builds.sha256,
      log: builds.log,
      report: builds.report,
      error: builds.error,
      createdAt: builds.createdAt,
      startedAt: builds.startedAt,
      finishedAt: builds.finishedAt,
    })
    .from(builds)
    .where(inArray(builds.bookId, bookIds))
    .orderBy(builds.bookId, desc(builds.createdAt));

  for (const row of rows) {
    result.set(row.bookId, serializeBuild(row));
  }
  return result;
}

export async function listBookSummaries(organizationId: string): Promise<BookSummary[]> {
  const rows = await db
    .select({ book: books, sourceFile: sourceFiles })
    .from(books)
    .leftJoin(sourceFiles, eq(sourceFiles.bookId, books.id))
    .where(eq(books.organizationId, organizationId))
    .orderBy(desc(books.updatedAt));

  if (rows.length === 0) return [];

  const bookIds = rows.map((row) => row.book.id);
  const chapterCounts = await db
    .select({ bookId: chapters.bookId, total: count() })
    .from(chapters)
    .where(inArray(chapters.bookId, bookIds))
    .groupBy(chapters.bookId);
  const countByBook = new Map(chapterCounts.map((row) => [row.bookId, Number(row.total)]));
  const latestBuilds = await latestBuildsByBook(bookIds);

  return rows.map(({ book, sourceFile }) => {
    const pageCount = sourceFile?.pageCount ?? 0;
    return {
      id: book.id,
      organizationId: book.organizationId,
      title: book.title,
      subtitle: book.subtitle,
      author: book.author,
      language: book.language,
      publisher: book.publisher,
      rights: book.rights,
      description: book.description,
      status: book.status,
      publicContrib: book.publicContrib,
      publicListed: book.publicListed,
      completed: book.completed,
      createdAt: book.createdAt.toISOString(),
      updatedAt: book.updatedAt.toISOString(),
      pageCount,
      chapterCount: countByBook.get(book.id) ?? 0,
      sourceStatus: sourceFile ? serializeSourceFile(sourceFile).status : null,
      latestBuild: latestBuilds.get(book.id) ?? null,
    };
  });
}

export async function getBookDetail(book: BookRow, role: string): Promise<BookDetail> {
  const [sourceFile] = await db
    .select()
    .from(sourceFiles)
    .where(eq(sourceFiles.bookId, book.id))
    .limit(1);

  const pageRows = await db
    .select({
      pageNumber: sourcePages.pageNumber,
      width: sourcePages.width,
      height: sourcePages.height,
    })
    .from(sourcePages)
    .where(eq(sourcePages.bookId, book.id))
    .orderBy(sourcePages.pageNumber);

  const chapterRows = await db
    .select({ chapter: chapters, wordCount: chapterRevisions.wordCount })
    .from(chapters)
    .leftJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.bookId, book.id))
    .orderBy(chapters.position);

  const [latestBuild] = await db
    .select()
    .from(builds)
    .where(eq(builds.bookId, book.id))
    .orderBy(desc(builds.createdAt))
    .limit(1);

  const pages: PageInfo[] = pageRows.map((page) => ({
    pageNumber: page.pageNumber,
    width: page.width,
    height: page.height,
  }));
  const chapterSummaries = chapterRows.map((row) => serializeChapter(row.chapter, row.wordCount));
  const source = sourceFile ? serializeSourceFile(sourceFile) : null;

  return {
    id: book.id,
    organizationId: book.organizationId,
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    language: book.language,
    publisher: book.publisher,
    rights: book.rights,
    description: book.description,
    status: book.status,
    publicContrib: book.publicContrib,
    publicListed: book.publicListed,
    completed: book.completed,
    createdAt: book.createdAt.toISOString(),
    updatedAt: book.updatedAt.toISOString(),
    pageCount: sourceFile?.pageCount ?? 0,
    chapterCount: chapterSummaries.length,
    sourceStatus: source?.status ?? null,
    latestBuild: latestBuild ? serializeBuild(latestBuild) : null,
    role,
    pages,
    chapters: chapterSummaries,
    sourceFile: source,
  };
}
