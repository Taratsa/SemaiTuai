import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { relations } from "./relations";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ?? "postgres://semai_tuai:semai_tuai@localhost:5432/semai_tuai";

export const client = new SQL({ url: connectionString, max: 10 });

export const db = drizzle({ client, relations });

export { relations, schema };
export * from "./schema";
