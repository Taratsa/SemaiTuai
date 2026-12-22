import { expect, test } from "bun:test";
import { checkUntrustedContent, jsonToMarkdown, markdownToJson } from "./index";

const roundTrip = (markdown: string) => jsonToMarkdown(markdownToJson(markdown));

test("inline notes survive a round trip, including brackets and emphasis", () => {
  const source = "Teks^[Lihat *Kompas* [5 Mei], hlm. 2.] lanjut.";
  expect(roundTrip(source)).toBe(source);
});

test("reference notes become inline notes", () => {
  expect(roundTrip("Teks[^1] lanjut.\n\n[^1]: Sumber satu.")).toBe("Teks^[Sumber satu.] lanjut.");
});

test("untrusted content is checked inside notes", () => {
  expect(checkUntrustedContent(markdownToJson("a^[![x](/etc/passwd)]")).problem).not.toBeNull();
  expect(checkUntrustedContent(markdownToJson("a^[[x](javascript:alert(1))]")).problem).not.toBeNull();
});
