import type { BuildSnapshot, EpubReport } from "@semai-tuai/shared";
import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
  toDriver(value) {
    return Buffer.from(value);
  },
  fromDriver(value) {
    return new Uint8Array(value);
  },
});

export const books = pgTable(
  "books",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    subtitle: text("subtitle").notNull().default(""),
    author: text("author").notNull().default(""),
    language: text("language").notNull().default("en"),
    publisher: text("publisher").notNull().default(""),
    rights: text("rights").notNull().default(""),
    description: text("description").notNull().default(""),
    status: text("status").notNull().default("active"),
    /** Listed in the public collection, where anyone may propose changes. */
    publicContrib: boolean("public_contrib").notNull().default(false),
    /** Shown on the public collection and change log pages. */
    publicListed: boolean("public_listed").notNull().default(false),
    completed: boolean("completed").notNull().default(false),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("books_organization_id_idx").on(table.organizationId)],
);

export const sourceFiles = pgTable(
  "source_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    originalName: text("original_name").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull().default("application/pdf"),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    pageCount: integer("page_count").notNull().default(0),
    status: text("status").notNull().default("uploaded"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("source_files_book_id_unique").on(table.bookId)],
);

export const sourcePages = pgTable(
  "source_pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceFileId: uuid("source_file_id")
      .notNull()
      .references(() => sourceFiles.id, { onDelete: "cascade" }),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    pageNumber: integer("page_number").notNull(),
    imageKey: text("image_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("source_pages_file_page_unique").on(table.sourceFileId, table.pageNumber),
    index("source_pages_book_page_idx").on(table.bookId, table.pageNumber),
  ],
);

export const chapters = pgTable(
  "chapters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull(),
    kind: text("kind").notNull().default("chapter"),
    currentRevisionId: uuid("current_revision_id"),
    materializationError: text("materialization_error"),
    sourcePageStart: integer("source_page_start"),
    sourcePageEnd: integer("source_page_end"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chapters_book_position_unique").on(table.bookId, table.position),
    index("chapters_book_id_idx").on(table.bookId),
  ],
);

export const chapterRevisions = pgTable(
  "chapter_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chapterId: uuid("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    markdown: text("markdown").notNull(),
    contentHash: text("content_hash").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    /** Set when an approved proposal produced this revision, so credit goes to its author. */
    submissionId: uuid("submission_id"),
    /** Against the previous revision of the chapter; 0 for the first one (new or imported text). */
    charsAdded: integer("chars_added").notNull().default(0),
    charsDeleted: integer("chars_deleted").notNull().default(0),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("chapter_revisions_chapter_created_idx").on(table.chapterId, table.createdAt)],
);

export const chapterYjs = pgTable("chapter_yjs", {
  chapterId: uuid("chapter_id")
    .primaryKey()
    .references(() => chapters.id, { onDelete: "cascade" }),
  state: bytea("state").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    alt: text("alt").notNull().default(""),
    caption: text("caption").notNull().default(""),
    sourcePageNumber: integer("source_page_number"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("assets_book_id_idx").on(table.bookId)],
);

export const builds = pgTable(
  "builds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("queued"),
    requestedBy: text("requested_by").references(() => user.id, { onDelete: "set null" }),
    snapshot: jsonb("snapshot").$type<BuildSnapshot>().notNull(),
    artifactKey: text("artifact_key"),
    artifactSize: bigint("artifact_size", { mode: "number" }),
    sha256: text("sha256"),
    log: text("log").notNull().default(""),
    report: jsonb("report").$type<EpubReport>(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [index("builds_book_created_idx").on(table.bookId, table.createdAt)],
);

export const guestLinks = pgTable(
  "guest_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    label: text("label").notNull().default(""),
    tokenHash: text("token_hash").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("guest_links_token_hash_unique").on(table.tokenHash)],
);

export const guestSubmissions = pgTable(
  "guest_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    /** Set for proposals through a private link; userId for members; neither for the public collection. */
    linkId: uuid("link_id")
      .references(() => guestLinks.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    /** Null for a proposed new chapter. */
    chapterId: uuid("chapter_id").references(() => chapters.id, { onDelete: "cascade" }),
    newTitle: text("new_title").notNull().default(""),
    baseRevisionId: uuid("base_revision_id")
      .references(() => chapterRevisions.id, { onDelete: "cascade" }),
    guestName: text("guest_name").notNull(),
    note: text("note").notNull().default(""),
    markdown: text("markdown").notNull(),
    status: text("status").notNull().default("pending"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("guest_submissions_link_status_idx").on(table.linkId, table.status)],
);

export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    detail: text("detail").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("activity_book_created_idx").on(table.bookId, table.createdAt)],
);
