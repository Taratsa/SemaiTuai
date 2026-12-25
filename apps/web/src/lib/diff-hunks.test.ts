import { expect, test } from "bun:test";
import { diffHunks } from "./diff-hunks";

const text = (before: string, after: string) =>
  diffHunks(before, after).map((hunk) =>
    hunk.map((part) => (part.added ? `{+${part.value}+}` : part.removed ? `[-${part.value}-]` : part.value)).join(""),
  );

const long = "satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas duabelas";

test("a changed word keeps only nearby words of its paragraph", () => {
  expect(text(long, long.replace("enam", "VI"))).toEqual(["… dua tiga empat lima [-enam-]{+VI+} tujuh delapan sembilan sepuluh …"]);
});

test("distant edits in one paragraph become separate hunks", () => {
  const after = long.replace("satu", "I").replace("duabelas", "XII");
  expect(text(long, after)).toEqual(["[-satu-]{+I+} dua tiga empat lima …", "… delapan sembilan sepuluh sebelas [-duabelas-]{+XII+}"]);
});

test("unchanged paragraphs are omitted and new ones shown whole", () => {
  expect(text("tetap\n\nakhir", "tetap\n\nbaru\n\nakhir")).toEqual(["{+baru\n+}"]);
  expect(text("tetap", "tetap")).toEqual([]);
});
