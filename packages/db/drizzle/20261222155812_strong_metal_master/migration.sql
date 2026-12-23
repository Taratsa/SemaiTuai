ALTER TABLE "books" ADD COLUMN "cover_key" text;--> statement-breakpoint
ALTER TABLE "source_files" ADD COLUMN "ocr_status" text;--> statement-breakpoint
ALTER TABLE "source_files" ADD COLUMN "ocr_pages_done" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "source_files" ADD COLUMN "ocr_error" text;