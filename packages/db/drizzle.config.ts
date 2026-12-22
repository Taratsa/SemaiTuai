import { defineConfig } from "drizzle-kit";

// Paths are relative to packages/db (the db:generate cwd); drizzle-kit mangles absolute ones.
export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://semai_tuai:semai_tuai@localhost:55432/semai_tuai",
  },
});
