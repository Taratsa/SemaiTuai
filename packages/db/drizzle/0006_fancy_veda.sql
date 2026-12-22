ALTER TABLE "chapter_revisions" ADD COLUMN "chars_added" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chapter_revisions" ADD COLUMN "chars_deleted" integer DEFAULT 0 NOT NULL;