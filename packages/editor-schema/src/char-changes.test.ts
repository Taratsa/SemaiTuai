import { expect, test } from "bun:test";
import { countCharChanges } from "./char-changes";

test("counts insertions, deletions, and replacements by character", () => {
  expect(countCharChanges("satu\ndua", "satu\ndua")).toEqual({ added: 0, deleted: 0 });
  expect(countCharChanges("satu", "satu!")).toEqual({ added: 1, deleted: 0 });
  expect(countCharChanges("satu\ndua", "satu\ndua\ntiga")).toEqual({ added: 5, deleted: 0 });
  expect(countCharChanges("satu\ndua\ntiga", "satu\ntiga")).toEqual({ added: 0, deleted: 4 });
  expect(countCharChanges("harga naik", "harga turun").deleted).toBeGreaterThan(0);
});

test("two distant typos in a long chapter cost two characters, not the chapter", () => {
  const lines = Array.from({ length: 3000 }, (_, i) => `Paragraf nomor ${i} berisi teks yang cukup panjang.`);
  const edited = [...lines];
  edited[10] += "x";
  edited[2900] += "y";
  expect(countCharChanges(lines.join("\n"), edited.join("\n"))).toEqual({ added: 2, deleted: 0 });
});
