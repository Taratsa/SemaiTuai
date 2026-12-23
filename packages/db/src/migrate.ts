import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "./index";

const here = path.dirname(fileURLToPath(import.meta.url));

await migrate(db, { migrationsFolder: process.env.MIGRATIONS_DIR ?? path.join(here, "../drizzle") });
await pool.end();
console.log("[db] migrations applied");
