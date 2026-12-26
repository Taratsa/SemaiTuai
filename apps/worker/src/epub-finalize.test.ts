import { expect, test } from "bun:test";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import { finalizeEpub } from "./epub-finalize";

const OPF = `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="epub-id-1">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="epub-id-1">urn:uuid:11111111-1111-4111-8111-111111111111</dc:identifier>
    <dc:title>Buku Uji</dc:title>
    <dc:language>id</dc:language>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />
    <item id="cover_xhtml" href="text/cover.xhtml" media-type="application/xhtml+xml" properties="svg" />
    <item id="ch001_xhtml" href="text/ch001.xhtml" media-type="application/xhtml+xml" />
    <item id="ch002_xhtml" href="text/ch002.xhtml" media-type="application/xhtml+xml" />
    <item id="cover_jpg" href="media/cover.jpg" media-type="image/jpeg" properties="cover-image" />
    <item id="file0_webp" href="media/file0.webp" media-type="image/webp" />
  </manifest>
  <spine>
    <itemref idref="cover_xhtml" />
    <itemref idref="nav" />
    <itemref idref="ch001_xhtml" />
    <itemref idref="ch002_xhtml" />
  </spine>
</package>`;

const COVER = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Buku Uji</title></head>
<body id="cover">
<div id="cover-image">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="100%" height="100%" viewBox="0 0 0 0" preserveAspectRatio="xMidYMid">
<image width="0" height="0" xlink:href="../media/cover.jpg" />
</svg>
</div>
</body>
</html>`;

const NAV = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="id" xml:lang="id">
<head><title>Buku Uji</title></head>
<body>
<nav epub:type="toc" id="toc"><ol><li><a href="text/ch001.xhtml">Bab Satu</a></li></ol></nav>
</body>
</html>`;

const CHAPTER_ONE = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="id" xml:lang="id">
<head><title>ch001.xhtml</title></head>
<body epub:type="bodymatter">
<section id="bab-satu" class="level1">
<h1>Bab Satu</h1>
<p><img src="../media/file0.webp" /></p>
<span id="page-7" epub:type="pagebreak" role="doc-pagebreak" aria-label="7"></span>
<p>Isi.</p>
</section>
</body>
</html>`;

const CHAPTER_TWO = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="id" xml:lang="id">
<head><title>ch002.xhtml</title></head>
<body epub:type="bodymatter">
<section id="bab-dua" class="level1">
<h1>Bab Dua</h1>
<figure><img src="../media/file0.webp" alt="Ilustrasi pembuka bab" /><figcaption>Ilustrasi</figcaption></figure>
<span id="page-3" epub:type="pagebreak" role="doc-pagebreak" aria-label="3"></span>
<p>Isi<sup><a href="#fn1" class="footnote-ref" id="fnref1" epub:type="noteref">1</a></sup>.</p>
<aside epub:type="footnote" id="fn1"><p>Catatan.</p></aside>
</section>
</body>
</html>`;

function fixture(): Uint8Array {
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    "EPUB/content.opf": strToU8(OPF),
    "EPUB/nav.xhtml": strToU8(NAV),
    "EPUB/text/cover.xhtml": strToU8(COVER),
    "EPUB/text/ch001.xhtml": strToU8(CHAPTER_ONE),
    "EPUB/text/ch002.xhtml": strToU8(CHAPTER_TWO),
    "EPUB/media/cover.jpg": strToU8("jpg"),
    "EPUB/media/file0.webp": strToU8("webp"),
  };
  return zipSync(files);
}

test("adds page list sorted by page, chapter titles, decorative alt, cover dimensions, and accessibility metadata", () => {
  const result = finalizeEpub(fixture(), {
    title: "Buku Uji",
    language: "id",
    coverWidth: 1400,
    coverHeight: 2170,
    pageBreakSource: "pindaian.pdf",
  });
  const files = unzipSync(result.bytes);
  const opf = strFromU8(files["EPUB/content.opf"]!);
  const nav = strFromU8(files["EPUB/nav.xhtml"]!);
  const ch1 = strFromU8(files["EPUB/text/ch001.xhtml"]!);
  const ch2 = strFromU8(files["EPUB/text/ch002.xhtml"]!);
  const cover = strFromU8(files["EPUB/text/cover.xhtml"]!);

  expect(result.pageCount).toBe(2);
  expect(result.chapterTitlesFixed).toBe(2);
  expect(result.imagesGivenEmptyAlt).toBe(1);
  expect(result.accessibilityFeatures).toEqual([
    "tableOfContents",
    "structuralNavigation",
    "alternativeText",
    "pageBreakMarkers",
    "pageNavigation",
  ]);

  expect(ch1).toContain("<title>Bab Satu</title>");
  expect(ch1).toContain('<img src="../media/file0.webp" alt="" />');
  expect(ch2).toContain('<title>Bab Dua</title>');
  expect(ch2).toContain('alt="Ilustrasi pembuka bab"');
  expect(ch2).toContain('epub:type="noteref" role="doc-noteref"');
  expect(ch2).toContain('epub:type="footnote" id="fn1" role="doc-footnote"');

  expect(cover).toContain('viewBox="0 0 1400 2170"');
  expect(cover).toContain('width="1400" height="2170"');
  expect(cover).toContain('role="img" aria-label="Sampul buku: Buku Uji"');
  expect(cover).toContain('<body id="cover" epub:type="cover">');

  expect(nav).toContain('<nav epub:type="page-list" id="page-list" hidden="hidden"><ol>');
  expect(nav.indexOf("ch002.xhtml#page-3")).toBeLessThan(nav.indexOf("ch001.xhtml#page-7"));
  expect(nav).not.toContain("<meta");

  expect(opf).toContain('<meta property="schema:accessMode">textual</meta>');
  expect(opf).toContain('<meta property="schema:accessMode">visual</meta>');
  expect(opf).toContain('<meta property="schema:accessModeSufficient">textual</meta>');
  expect(opf).toContain('<meta property="schema:accessibilityFeature">tableOfContents</meta>');
  expect(opf).toContain('<meta property="schema:accessibilityFeature">alternativeText</meta>');
  expect(opf).toContain('<meta property="schema:accessibilityFeature">pageBreakMarkers</meta>');
  expect(opf).toContain('<meta property="schema:accessibilityFeature">pageNavigation</meta>');
  expect(opf).toContain('<meta property="pageBreakSource">pindaian.pdf</meta>');
  expect(opf).toContain('<meta property="schema:accessibilityHazard">none</meta>');
  expect(opf).not.toContain("dcterms:conformsTo");

  // mimetype stays first and uncompressed so readers can sniff the archive.
  const raw = result.bytes;
  expect(raw[30]).toBe(0x6d); // "m" of mimetype
  expect(raw[8]).toBe(0); // compression method: stored
  expect(raw[9]).toBe(0);
});

test("omits visual and page metadata when the publication has no informative images or page breaks", () => {
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
    ),
    "EPUB/content.opf": strToU8(
      OPF.replace(/<item id="cover_xhtml"[^>]*\/>/, "")
        .replace(/<item id="ch002_xhtml"[^>]*\/>/, "")
        .replace(/<item id="cover_jpg"[^>]*\/>/, "")
        .replace(/<item id="file0_webp"[^>]*\/>/, "")
        .replace(/<itemref idref="cover_xhtml" \/>/, "")
        .replace(/<itemref idref="ch002_xhtml" \/>/, ""),
    ),
    "EPUB/nav.xhtml": strToU8(NAV),
    "EPUB/text/ch001.xhtml": strToU8(
      CHAPTER_ONE.replace(/<title>ch001\.xhtml<\/title>/, "<title>Buku Uji</title>")
        .replace(/<p><img src="\.\.\/media\/file0\.webp" \/><\/p>/, "")
        .replace(/<span id="page-7"[^>]*><\/span>/, ""),
    ),
  };

  const result = finalizeEpub(zipSync(files), {
    title: "Buku Uji",
    language: "id",
    coverWidth: 1400,
    coverHeight: 2170,
    pageBreakSource: null,
  });
  const out = unzipSync(result.bytes);
  const opf = strFromU8(out["EPUB/content.opf"]!);
  const nav = strFromU8(out["EPUB/nav.xhtml"]!);

  expect(result.pageCount).toBe(0);
  expect(result.chapterTitlesFixed).toBe(0);
  expect(opf).not.toContain("schema:accessMode\">visual");
  expect(opf).not.toContain('schema:accessibilityFeature">alternativeText');
  expect(opf).not.toContain("pageBreakMarkers");
  expect(opf).not.toContain("pageBreakSource");
  expect(nav).not.toContain("page-list");
  expect(opf).toContain('<meta property="schema:accessibilityHazard">none</meta>');
});
