import type { chapterRevisions, builds, chapters, sourceFiles } from "@semai-tuai/db";
import type {
  BuildDetail,
  BuildStatus,
  BuildSummary,
  ChapterKind,
  ChapterSummary,
  SourceFileInfo,
  SourceStatus,
} from "@semai-tuai/shared";
import { BUILD_STATUSES, SOURCE_STATUSES, type BuildSnapshot } from "@semai-tuai/shared";

export type BuildRow = typeof builds.$inferSelect;
export type ChapterRevisionRow = typeof chapterRevisions.$inferSelect;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function toBuildStatus(value: string): BuildStatus {
  return (BUILD_STATUSES as readonly string[]).includes(value) ? (value as BuildStatus) : "failed";
}

function toSourceStatus(value: string): SourceStatus {
  return (SOURCE_STATUSES as readonly string[]).includes(value) ? (value as SourceStatus) : "failed";
}

function toChapterKind(value: string): ChapterKind {
  return value === "front_matter" || value === "back_matter" ? value : "chapter";
}

export function serializeBuild(row: BuildRow): BuildSummary {
  return {
    id: row.id,
    bookId: row.bookId,
    status: toBuildStatus(row.status),
    error: row.error,
    log: row.log,
    requestedBy: row.requestedBy,
    createdAt: row.createdAt.toISOString(),
    startedAt: iso(row.startedAt),
    finishedAt: iso(row.finishedAt),
    artifactSize: row.artifactSize,
    sha256: row.sha256,
  };
}

export function serializeBuildDetail(row: BuildRow): BuildDetail {
  return {
    ...serializeBuild(row),
    snapshot: (row.snapshot as BuildSnapshot | null) ?? null,
    report: row.report ?? null,
  };
}

export function serializeSourceFile(row: typeof sourceFiles.$inferSelect): SourceFileInfo {
  return {
    id: row.id,
    originalName: row.originalName,
    byteSize: row.byteSize,
    sha256: row.sha256,
    pageCount: row.pageCount,
    status: toSourceStatus(row.status),
    error: row.error,
    ocrStatus: row.ocrStatus as SourceFileInfo["ocrStatus"],
    ocrPagesDone: row.ocrPagesDone,
    ocrError: row.ocrError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeChapter(
  row: typeof chapters.$inferSelect,
  wordCount: number | null | undefined,
): ChapterSummary {
  return {
    id: row.id,
    bookId: row.bookId,
    title: row.title,
    position: row.position,
    kind: toChapterKind(row.kind),
    currentRevisionId: row.currentRevisionId,
    wordCount: wordCount ?? 0,
    materializationError: row.materializationError,
    sourcePageStart: row.sourcePageStart,
    sourcePageEnd: row.sourcePageEnd,
    updatedAt: row.updatedAt.toISOString(),
  };
}
