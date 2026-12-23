import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { client, db } from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));

await migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR ?? path.join(here, "../drizzle") });
await client.close();
console.log("[db] migrations applied");
