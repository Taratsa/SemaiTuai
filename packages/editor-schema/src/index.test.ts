import { describe, expect, test } from "bun:test";
import { getMarkdownCodec, markdownToYDoc, yDocToMarkdown } from "./index";

const codec = getMarkdownCodec();

function roundTrip(markdown: string): string {
  return codec.jsonToMarkdown(codec.markdownToJson(markdown));
}

describe("book Markdown codec", () => {
  test("keeps source-page markers, figures, and tables, and is idempotent", () => {
    const input = [
      "# Chapter One",
      "",
      "Hello **world** and *friends*.",
      "",
      "<!-- source-page: 3 -->",
      "",
      '![A figure](asset://11111111-1111-1111-1111-111111111111 "Fig 1")',
      "",
      "| Name | Year |",
      "| --- | --- |",
      "| Harbour | 1892 |",
      "",
      "- one",
      "- two",
      "",
    ].join("\n");

    const once = roundTrip(input);
    expect(once).toContain("<!-- source-page: 3 -->");
    expect(once).toContain('![A figure](asset://11111111-1111-1111-1111-111111111111 "Fig 1")');
    expect(once).toContain("| Harbour | 1892 |");
    expect(roundTrip(once)).toBe(once);
  });

  test("Markdown survives a trip through a Yjs document", () => {
    const input = "# Title\n\nBody with **bold**.\n\n<!-- source-page: 2 -->\n\nEnd.\n";
    const doc = markdownToYDoc(input);
    const output = yDocToMarkdown(doc);
    doc.destroy();
    expect(output).toContain("# Title");
    expect(output).toContain("Body with **bold**.");
    expect(output).toContain("<!-- source-page: 2 -->");
    expect(output).toContain("End.");
  });

  test("empty Markdown yields an editable document", () => {
    const json = codec.markdownToJson("");
    expect(json.type).toBe("doc");
    expect(json.content?.length).toBeGreaterThan(0);
  });
});
