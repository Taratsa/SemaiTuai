import { db, dictionaryWords } from "@semai-tuai/db";
import { dictionaryLanguageSchema, dictionaryWordSchema } from "@semai-tuai/shared";
import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { requireUser } from "../access";
import { HttpError, readJson } from "../http";

function language(c: Context) {
  const parsed = dictionaryLanguageSchema.safeParse(c.req.param("language"));
  if (!parsed.success) throw new HttpError(404, "Kamus tidak tersedia untuk bahasa ini");
  return parsed.data;
}

export const dictionaryRoutes = new Hono();

// Public: the guest editor checks spelling too.
dictionaryRoutes.get("/dictionary/:language", async (c) => {
  const rows = await db.select({ word: dictionaryWords.word }).from(dictionaryWords).where(eq(dictionaryWords.language, language(c)));
  return c.json({ words: rows.map((row) => row.word) });
});

dictionaryRoutes.post("/dictionary/:language", async (c) => {
  const user = await requireUser(c);
  const code = language(c);
  const { word } = await readJson(c, dictionaryWordSchema);
  await db
    .insert(dictionaryWords)
    .values({ language: code, word: word.replaceAll("’", "'"), createdBy: user.id })
    .onConflictDoNothing();
  return c.json({ ok: true }, 201);
});
