ALTER TABLE "guest_links" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "guest_links" CASCADE;--> statement-breakpoint
ALTER TABLE "guest_submissions" DROP CONSTRAINT IF EXISTS "guest_submissions_link_id_guest_links_id_fk";
--> statement-breakpoint
DROP INDEX "guest_submissions_link_status_idx";--> statement-breakpoint
CREATE INDEX "guest_submissions_book_status_idx" ON "guest_submissions" USING btree ("book_id","status");--> statement-breakpoint
ALTER TABLE "guest_submissions" DROP COLUMN "link_id";