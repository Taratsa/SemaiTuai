import { expect, test } from "bun:test";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type NSpell from "nspell";
import { findSpellingErrors } from "./spellcheck";

const schema = getSchema([StarterKit]);
const known: Record<string, true> = { menurut: true, dia: true, datang: true, di: true };
const spell = { correct: (word: string) => Object.hasOwn(known, word.toLowerCase()) } as NSpell;

function flagged(...paragraphs: string[]): string[] {
  const doc = schema.node(
    "doc",
    null,
    paragraphs.map((text) => schema.node("paragraph", null, [schema.text(text)])),
  );
  return findSpellingErrors(doc, spell).map((error) => error.checkedWord);
}

test("treats capitalised words in mid-sentence as names", () => {
  expect(flagged("Menurut Wiranto, dia datang di Klender.")).toEqual([]);
});

test("treats a sentence-opening name as known when it also appears mid-sentence", () => {
  expect(flagged("Wiranto datang.", "Menurut Wiranto dia datang.")).toEqual([]);
});

test("still flags typos in lower case and at the start of a sentence", () => {
  expect(flagged("Mneurut dia. “Dtang” dia dtang.")).toEqual(["Mneurut", "Dtang", "dtang"]);
});

test("skips acronyms", () => {
  expect(flagged("TGPF datang.")).toEqual([]);
});
