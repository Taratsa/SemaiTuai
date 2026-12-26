import type { Role } from "./permissions";
import { z } from "zod";
import { id as indonesianLocale } from "zod/locales";

// Indonesian text for zod's built-in validation messages.
z.config(indonesianLocale());

export const APP_NAME = "semai-tuai";

export const BUILD_QUEUE = "semai-tuai-pipeline";
export const JOB_RENDER_PDF = "render-pdf";
export const JOB_BUILD_EPUB = "build-epub";
export const JOB_IMPORT_EPUB = "import-epub";
export const JOB_OCR = "ocr";
export const OCR_ENGINES = ["turboocr", "paddleocr"] as const;
export type OcrEngine = (typeof OCR_ENGINES)[number];
export const OCR_ENGINE_LABELS: Record<OcrEngine, string> = { turboocr: "TurboOCR", paddleocr: "PaddleOCR" };
export const ocrRequestSchema = z.object({ engine: z.enum(OCR_ENGINES) });
export type OcrStatus = "queued" | "running" | "done" | "failed";
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export * from "./cover";
export const MAX_EPUB_BYTES = 100 * 1024 * 1024;

export const CHAPTER_KINDS = ["front_matter", "chapter", "back_matter"] as const;
export type ChapterKind = (typeof CHAPTER_KINDS)[number];

export const SOURCE_STATUSES = ["uploaded", "processing", "ready", "failed"] as const;
export type SourceStatus = (typeof SOURCE_STATUSES)[number];

export const BUILD_STATUSES = ["queued", "running", "succeeded", "failed"] as const;
export type BuildStatus = (typeof BUILD_STATUSES)[number];

export const LANGUAGE_SUGGESTIONS = [
  { code: "en", label: "Inggris" },
  { code: "id", label: "Indonesia" },
  { code: "ms", label: "Melayu" },
  { code: "nl", label: "Belanda" },
  { code: "fr", label: "Prancis" },
  { code: "de", label: "Jerman" },
  { code: "es", label: "Spanyol" },
  { code: "pt", label: "Portugis" },
  { code: "ar", label: "Arab" },
  { code: "zh", label: "Tionghoa" },
  { code: "ja", label: "Jepang" },
] as const;

const trimmedString = (max: number) => z.string().trim().max(max);

export const bookFieldsSchema = z.object({
  title: trimmedString(200).min(1, "Judul wajib diisi"),
  subtitle: trimmedString(300).optional().default(""),
  author: trimmedString(300).optional().default(""),
  language: trimmedString(35)
    .min(2, "Gunakan tag bahasa BCP 47")
    .regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Gunakan tag bahasa seperti en atau id")
    .optional()
    .default("en"),
  publisher: trimmedString(200).optional().default(""),
  rights: trimmedString(300).optional().default(""),
  description: trimmedString(4000).optional().default(""),
});

/** Languages that ship a spellcheck dictionary. */
export const dictionaryLanguageSchema = z.enum(["en", "id"]);
export type DictionaryLanguage = z.infer<typeof dictionaryLanguageSchema>;

export const dictionaryWordSchema = z.object({
  word: trimmedString(64).regex(/^[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*$/u, "Kamus hanya menerima satu kata"),
});

export const createBookSchema = bookFieldsSchema;
export type CreateBookInput = z.infer<typeof createBookSchema>;

export const updateBookSchema = bookFieldsSchema;
export type UpdateBookInput = z.infer<typeof updateBookSchema>;

export const createChapterSchema = z.object({
  title: trimmedString(200).min(1).optional(),
  kind: z.enum(CHAPTER_KINDS).optional().default("chapter"),
  sourcePageStart: z.number().int().min(1).nullable().optional(),
  sourcePageEnd: z.number().int().min(1).nullable().optional(),
});
export type CreateChapterInput = z.infer<typeof createChapterSchema>;

export const updateChapterSchema = z.object({
  title: trimmedString(200).min(1),
});
export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;

export const cropFigureSchema = z
  .object({
    pageNumber: z.number().int().min(1),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(0.02).max(1),
    height: z.number().min(0.02).max(1),
    alt: trimmedString(300).optional().default(""),
    caption: trimmedString(500).optional().default(""),
  })
  .refine((value) => value.x + value.width <= 1.0001 && value.y + value.height <= 1.0001, {
    message: "Area potongan harus berada di dalam halaman",
    path: ["width"],
  });
export type CropFigureInput = z.infer<typeof cropFigureSchema>;

export const buildSnapshotSchema = z.object({
  bookId: z.string(),
  title: z.string(),
  subtitle: z.string(),
  author: z.string(),
  language: z.string(),
  publisher: z.string(),
  rights: z.string(),
  description: z.string(),
  chapters: z.array(
    z.object({
      chapterId: z.string(),
      title: z.string(),
      position: z.number().int(),
      revisionId: z.string(),
      contentHash: z.string(),
    }),
  ),
  assetIds: z.array(z.string()),
  coverKey: z.string().nullable().default(null),
  /** Original PDF/scan filename the source-page markers point at, shown as `pageBreakSource`. */
  pageBreakSource: z.string().nullable().default(null),
});
export type BuildSnapshot = z.infer<typeof buildSnapshotSchema>;

export interface BuildSummary {
  id: string;
  bookId: string;
  status: BuildStatus;
  error: string | null;
  log: string;
  requestedBy: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  artifactSize: number | null;
  sha256: string | null;
}

export interface SourceFileInfo {
  id: string;
  originalName: string;
  byteSize: number;
  sha256: string;
  pageCount: number;
  status: SourceStatus;
  error: string | null;
  ocrStatus: OcrStatus | null;
  ocrPagesDone: number;
  ocrError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PageInfo {
  pageNumber: number;
  width: number;
  height: number;
}

export interface ChapterText {
  id: string;
  markdown: string;
}

export interface ChapterSummary {
  id: string;
  bookId: string;
  title: string;
  position: number;
  kind: ChapterKind;
  currentRevisionId: string | null;
  wordCount: number;
  materializationError: string | null;
  sourcePageStart: number | null;
  sourcePageEnd: number | null;
  updatedAt: string;
}

export interface BookSummary {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  language: string;
  publisher: string;
  rights: string;
  description: string;
  /** "pending" until an editor approves a book proposed by a contributor. */
  status: string;
  publicContrib: boolean;
  publicListed: boolean;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  pageCount: number;
  chapterCount: number;
  sourceStatus: SourceStatus | null;
  latestBuild: BuildSummary | null;
}

export interface BookDetail extends BookSummary {
  role: string;
  pages: PageInfo[];
  chapters: ChapterSummary[];
  sourceFile: SourceFileInfo | null;
  /** Uploaded cover; null means one is generated from the book details. */
  coverUrl: string | null;
}

export interface AssetInfo {
  id: string;
  bookId: string;
  mimeType: string;
  width: number;
  height: number;
  alt: string;
  caption: string;
  sourcePageNumber: number | null;
  createdAt: string;
}

export interface CropFigureResponse {
  asset: AssetInfo;
}

export interface EpubMessage {
  id: string;
  severity: string;
  message: string;
  suggestion: string;
  path: string;
  /** -1 when the finding is not tied to a position. */
  line: number;
  column: number;
}

export interface EpubReport {
  /** EPUB version whose rules were applied. */
  checker: string;
  messages: EpubMessage[];
}

export interface BuildDetail extends BuildSummary {
  snapshot: BuildSnapshot | null;
  report: EpubReport | null;
}

export interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    image: string | null;
  };
}

export function docNameForChapter(chapterId: string): string {
  return `chapter:${chapterId}`;
}

export function chapterIdFromDocName(docName: string): string | null {
  if (!docName.startsWith("chapter:")) return null;
  const id = docName.slice("chapter:".length);
  return id.length > 0 ? id : null;
}

export function assetIdFromSrc(src: string): string | null {
  if (!src.startsWith("asset://")) return null;
  const id = src.slice("asset://".length);
  return id.length > 0 ? id : null;
}

export function assetMarkdownSrc(assetId: string): string {
  return `asset://${assetId}`;
}

export function assetContentUrl(assetId: string): string {
  return `/api/assets/${assetId}/content`;
}

export function pageImageUrl(bookId: string, pageNumber: number, variant: "image" | "thumb" = "image"): string {
  return `/api/books/${bookId}/pages/${pageNumber}/${variant}`;
}

export function buildDownloadUrl(buildId: string): string {
  return `/api/builds/${buildId}/download`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace(".", ",")} GB`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Stateless collab messages. A client sends SAVE_REQUEST; the server announces every write. */
/** A room that carries only who is in a chapter, never its text, so visitors may join it. */
export const PRESENCE_PREFIX = "presence:";

/** What the collab server publishes for each person; it sets `name` for accounts and `guest` itself. */
export interface PresenceUser {
  name: string;
  color: string;
  guest: boolean;
}

export const SAVE_REQUEST = "save";
export type SaveMessage =
  /** `snapshot` is the base64 Yjs snapshot that was written, so a client knows if it covers its own copy. */
  { type: "saved"; snapshot: string; at: string } | { type: "save-failed" };

export interface RevisionSummary {
  id: string;
  createdAt: string;
  /** The last person typing when this version was saved, or the author of an approved proposal. */
  author: string;
  wordCount: number;
  charsAdded: number;
  charsDeleted: number;
}

export interface RevisionDiff {
  /** The version saved before this one; empty for the first. */
  before: string;
  after: string;
}

export const SUBMISSION_STATUSES = ["draft", "pending", "approved", "rejected"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const MAX_GUEST_MARKDOWN = 200_000;

export const guestSubmissionSchema = z.object({
  /** Omitted when proposing a new chapter. */
  chapterId: z.uuid().optional(),
  /** The server copy of the unsent work, replaced by this save or submission. */
  draftId: z.uuid().optional(),
  baseRevisionId: z.uuid().optional(),
  newTitle: trimmedString(200).optional().default(""),
  guestName: trimmedString(80).optional().default(""),
  note: trimmedString(1000).optional().default(""),
  markdown: z.string().max(MAX_GUEST_MARKDOWN, "Bab ini terlalu panjang untuk dikirim"),
});

export const reviewSubmissionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("approve"), expectedCurrent: z.string() }),
  z.object({ decision: z.literal("reject"), note: trimmedString(1000).optional().default("") }),
]);

export interface SubmissionSummary {
  id: string;
  /** Null for a proposed new chapter. */
  chapterId: string | null;
  chapterTitle: string;
  guestName: string;
  note: string;
  status: SubmissionStatus;
  createdAt: string;
  reviewNote: string;
}

export interface SubmissionReview extends SubmissionSummary {
  /** The live chapter right now. */
  current: string;
  /** What approving would write. */
  result: string;
  /** True when the guest's edits overlap newer changes, so `result` replaces the chapter. */
  conflict: boolean;
}

/** Who proposed an item: a visitor without an account, or an account with this role. */
export type ProposerRole = Role | "guest";

export interface ReviewQueue {
  /** False for contributors; the lists are then empty. */
  canReview: boolean;
  submissions: (SubmissionSummary & { bookId: string; bookTitle: string; role: ProposerRole })[];
  /** Books proposed by contributors, waiting for approval. */
  books: { id: string; title: string; proposedBy: string; role: ProposerRole; createdAt: string }[];
}

export interface GuestBook {
  /** True for a signed-in contributor, whose account name is used. */
  member: boolean;
  title: string;
  author: string;
  language: string;
  sourceFile: SourceFileInfo | null;
  pages: PageInfo[];
  chapters: { id: string; title: string }[];
}

export interface GuestChapter {
  baseRevisionId: string;
  markdown: string;
}

/** Comparable words of manuscript or PDF text: lowercased, punctuation and hyphenated line breaks removed. */
export function matchWords(text: string): string[] {
  return text.toLowerCase().replace(/(\p{L})-\r?\n\s*(\p{L})/gu, "$1$2").match(/[\p{L}\p{N}]+/gu) ?? [];
}

export interface PageTarget {
  chapterId: string;
  /** First words of the page as found in the manuscript; empty when a source-page marker places it. */
  words: string[];
}

/** Keyed by page number. */
export type PageMap = Record<string, PageTarget>;

export interface CollectionBook {
  id: string;
  title: string;
  author: string;
  description: string;
  pageCount: number;
  chapterCount: number;
  wordCount: number;
  updatedAt: string;
  /** Display names of everyone who wrote or contributed. */
  contributors: string[];
  completed: boolean;
  openForContributions: boolean;
  /** False for a book only signed-in people can see here. */
  published: boolean;
  /** The viewer is signed in and can open the book. */
  mine: boolean;
}

export interface FinishedBook {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
  description: string;
  pageCount: number;
  chapterCount: number;
  wordCount: number;
  updatedAt: string;
  /** Display names of everyone who wrote or contributed. */
  contributors: string[];
  openForContributions: boolean;
  coverUrl: string | null;
  epub: {
    url: string;
    finishedAt: string | null;
    size: number | null;
  } | null;
  /** The viewer is signed in and can open the book. */
  mine: boolean;
}

export interface LeaderboardEntry {
  name: string;
  guest: boolean;
  added: number;
  deleted: number;
  total: number;
  books: number;
}

export interface ChangeEntry {
  bookId: string;
  book: string;
  actor: string;
  action: string;
  detail: string;
  approvedBy: string | null;
  at: string;
  /** Last revision behind a text change, for fetching its diff; null for other actions. */
  revisionId: string | null;
}
