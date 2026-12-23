import { expect, test } from "bun:test";
import { jsonToMarkdown, markdownToJson } from "@semai-tuai/editor-schema";
import { cleanOcrMarkdown, detachDataImages, splitChapters } from "./ocr-markdown";

test("tables and figures survive the editor codec", () => {
  const page = detachDataImages(
    '<table><tr><td colspan="2">A &amp; B</td></tr><tr><td>x|y</td><td>2</td></tr></table>\n\n![noise \\(1\\) ] [x\\]](data:image/png;base64,aGk=)',
  );
  expect(page.images).toHaveLength(1);
  const id = "11111111-1111-4111-8111-111111111111";
  const clean = cleanOcrMarkdown(page.markdown.replace("noise", ""), new Map([[page.images[0]?.ref ?? "", id]]), "Gambar");
  const round = jsonToMarkdown(markdownToJson(clean));
  expect(JSON.stringify(markdownToJson(round))).toContain("A & B");
  expect(round).toContain("x\\|y");
  expect(round).toContain(`asset://${id}`);
  expect(round).not.toContain("<td");
});

test("PaddleOCR image tags become figures; unknown ones are dropped", () => {
  const clean = cleanOcrMarkdown('<div style="x"><img src="imgs/a.jpg" /></div>\n<img src="http://evil/x.png">', new Map([["imgs/a.jpg", "id"]]), "G");
  expect(clean).toBe("![G](asset://id)");
});

test("chapters break at BAB headings and at the page limit, with page markers", () => {
  const pages = ["depan", "## BAB 1. Latar", ...Array<string>(30).fill("isi")];
  const chapters = splitChapters(pages);
  expect(chapters.map((chapter) => chapter.title)).toEqual(["Hal. 1–1", "BAB 1. Latar", "Hal. 32–32"]);
  expect(chapters[2]?.markdown).toBe("<!-- source-page: 32 -->\n\nisi");
});
