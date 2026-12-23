ALTER TABLE "guest_submissions" ALTER COLUMN "link_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_submissions" ALTER COLUMN "chapter_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_submissions" ALTER COLUMN "base_revision_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "books" ADD COLUMN "public_contrib" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_submissions" ADD COLUMN "book_id" uuid;--> statement-breakpoint
UPDATE "guest_submissions" s SET "book_id" = c."book_id" FROM "chapters" c WHERE c."id" = s."chapter_id";--> statement-breakpoint
ALTER TABLE "guest_submissions" ALTER COLUMN "book_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_submissions" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "guest_submissions" ADD COLUMN "new_title" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "guest_submissions" ADD CONSTRAINT "guest_submissions_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_submissions" ADD CONSTRAINT "guest_submissions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;