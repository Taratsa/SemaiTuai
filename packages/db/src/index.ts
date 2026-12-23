import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { relations } from "./relations";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ?? "postgres://semai_tuai:semai_tuai@localhost:5432/semai_tuai";

export const pool = new pg.Pool({ connectionString, max: 10 });

export const db = drizzle({ client: pool, relations });

export { relations, schema };
export * from "./schema";
