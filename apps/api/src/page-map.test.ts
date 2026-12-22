import { expect, test } from "bun:test";
import { buildPageMap } from "./page-map";

const chapters = [
  { id: "a", markdown: "# Satu\n\nAlpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima." },
  { id: "b", markdown: "# Dua\n\nMereka terus **bergabung** dari berbagai wilayah di sekitar lokasi kejadian itu.\n\n<!-- source-page: 9 -->" },
];

test("locates pages across chapters, ignoring headers and hyphenation", () => {
  const map = buildPageMap(chapters, [
    "Judul Buku\n\nalpha bravo charlie delta echo foxtrot golf hotel",
    "Judul Buku\n\nMereka terus ber-\ngabung dari berbagai wilayah di sekitar lokasi",
    "Halaman gambar tanpa teks yang cocok sama sekali di naskah",
  ]);
  expect(map["1"]).toEqual({ chapterId: "a", words: ["alpha", "bravo", "charlie", "delta", "echo"] });
  expect(map["2"]?.chapterId).toBe("b");
  expect(map["2"]?.words[2]).toBe("bergabung");
  expect(map["3"]).toBeUndefined();
  expect(map["9"]).toEqual({ chapterId: "b", words: [] });
});
