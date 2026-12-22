ALTER TABLE "invitation" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "member" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "organization" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "invitation" CASCADE;--> statement-breakpoint
DROP TABLE "member" CASCADE;--> statement-breakpoint
DROP TABLE "organization" CASCADE;--> statement-breakpoint
DROP INDEX "books_organization_id_idx";--> statement-breakpoint
ALTER TABLE "books" DROP COLUMN "organization_id";--> statement-breakpoint
ALTER TABLE "session" DROP COLUMN "active_organization_id";--> statement-breakpoint
UPDATE "user" SET "role" = CASE "role" WHEN 'superadmin' THEN 'superadmin' WHEN 'admin' THEN 'editor' ELSE 'contributor' END;
