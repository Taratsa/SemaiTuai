import path from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "fflate";

export interface FinalizeEpubOptions {
  title: string;
  language: string;
  coverWidth: number;
  coverHeight: number;
  /** Original PDF/scan filename for static page breaks, or null when unknown. */
  pageBreakSource: string | null;
}

export interface FinalizedEpub {
  bytes: Uint8Array;
  /** Static page breaks exposed in the navigation document. */
  pageCount: number;
  imageCount: number;
  /** Images that had no `alt` attribute and now carry `alt=""` (decorative). */
  imagesGivenEmptyAlt: number;
  /** Chapter documents whose `<title>` was a file name and now names the chapter. */
  chapterTitlesFixed: number;
  accessibilityFeatures: string[];
}

function xmlEscape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&apos;";
    }
  });
}

function xmlUnescape(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    switch (entity.toLowerCase()) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default: {
        const code = entity.startsWith("#x") || entity.startsWith("#X")
          ? Number.parseInt(entity.slice(2), 16)
          : Number.parseInt(entity.slice(1), 10);
        if (!Number.isFinite(code)) return match;
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
    }
  });
}

function plainText(markup: string): string {
  return xmlUnescape(markup.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const match of tag.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attributes[match[1]!] = match[2] ?? match[3] ?? "";
  }
  return attributes;
}

function getAttribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tag);
  return match ? (match[1] ?? match[2] ?? "") : undefined;
}

function appendAttribute(tag: string, name: string, value: string): string {
  const closing = /\/\s*>\s*$/.test(tag) ? " />" : ">";
  const body = tag.replace(/\s*\/?\s*>\s*$/, "");
  return `${body} ${name}="${value}"${closing}`;
}

function setAttribute(tag: string, name: string, value: string): string {
  const attribute = new RegExp(`(\\s${name}\\s*=\\s*)(?:"[^"]*"|'[^']*')`, "i");
  if (attribute.test(tag)) return tag.replace(attribute, `$1"${value}"`);
  return appendAttribute(tag, name, value);
}

const IMG_TAG_RE = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

function fixImageAlts(text: string): { text: string; total: number; informative: number; givenEmptyAlt: number } {
  let total = 0;
  let informative = 0;
  let givenEmptyAlt = 0;
  const fixed = text.replace(IMG_TAG_RE, (tag) => {
    total++;
    const alt = getAttribute(tag, "alt");
    if (alt === undefined) {
      givenEmptyAlt++;
      return appendAttribute(tag, "alt", "");
    }
    if (alt.trim()) informative++;
    return tag;
  });
  return { text: fixed, total, informative, givenEmptyAlt };
}

function fixChapterTitle(text: string, filePath: string, fallbackTitle: string): { text: string; fixed: boolean } {
  const base = path.posix.basename(filePath);
  let fixed = false;
  const next = text.replace(/<title>([^<]*)<\/title>/i, (match, current: string) => {
    const title = current.trim();
    if (title !== base && !/^ch\d+\.x?html?$/i.test(title)) return match;
    const headingMatch = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(text);
    const heading = headingMatch ? plainText(headingMatch[1]!) : "";
    const replacement = heading || fallbackTitle;
    if (!replacement) return match;
    fixed = true;
    return `<title>${xmlEscape(replacement)}</title>`;
  });
  return { text: next, fixed };
}

function patchFootnoteRoles(text: string): string {
  return text.replace(
    /<(a|aside)\b[^>]*\bepub:type\s*=\s*["'](noteref|footnote)["'][^>]*>/gi,
    (tag, _element: string, type: string) => {
      if (/(?:^|\s)role\s*=/i.test(tag)) return tag;
      return appendAttribute(tag, "role", type.toLowerCase() === "noteref" ? "doc-noteref" : "doc-footnote");
    },
  );
}

function patchCover(
  text: string,
  options: FinalizeEpubOptions,
): string {
  if (!/id\s*=\s*["']cover-image["']/i.test(text)) return text;
  const label = options.language.toLowerCase().startsWith("id")
    ? `Sampul buku: ${options.title}`
    : `Book cover: ${options.title}`;
  let next = text;
  const svgOpen = /<svg\b[^>]*>/i.exec(next);
  if (svgOpen) {
    const larger = next.replace(
      svgOpen[0],
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="100%" height="100%" viewBox="0 0 ${options.coverWidth} ${options.coverHeight}" preserveAspectRatio="xMidYMid" role="img" aria-label="${xmlEscape(label)}"><title>${xmlEscape(label)}</title>`,
    );
    next = larger;
  }
  next = next.replace(/<image\b[^>]*>/i, (tag) => {
    let image = setAttribute(tag, "width", String(options.coverWidth));
    image = setAttribute(image, "height", String(options.coverHeight));
    return image;
  });
  next = next.replace(/<body\b[^>]*>/i, (tag) => {
    if (/(?:^|\s)epub:type\s*=/i.test(tag)) return tag;
    return appendAttribute(tag, "epub:type", "cover");
  });
  return next;
}

interface PageBreak {
  page: number;
  docPath: string;
  anchor: string;
}

function collectPageBreaks(text: string, docPath: string, pages: Map<number, PageBreak>): void {
  const spanRe = /<span\b[^>]*\bepub:type\s*=\s*["']pagebreak["'][^>]*>/gi;
  for (const match of text.matchAll(spanRe)) {
    const attributes = parseAttributes(match[0]);
    const anchor = attributes.id;
    const label = attributes["aria-label"] ?? "";
    const page = /^\d+$/.test(label) ? Number(label) : Number((anchor ?? "").replace(/^page-/, ""));
    if (!anchor || !Number.isSafeInteger(page) || page <= 0) continue;
    if (!pages.has(page)) pages.set(page, { page, docPath, anchor });
  }
}

function addPageList(navText: string, navPath: string, pages: PageBreak[]): string {
  const items = pages
    .map((page) => {
      const href = `${path.posix.relative(path.posix.dirname(navPath), page.docPath)}#${page.anchor}`;
      return `<li><a href="${xmlEscape(href)}">${page.page}</a></li>`;
    })
    .join("");
  const nav = `<nav epub:type="page-list" id="page-list" hidden="hidden"><ol>${items}</ol></nav>\n`;
  if (/<\/body>/i.test(navText)) return navText.replace(/<\/body>/i, `${nav}</body>`);
  return navText + nav;
}

function accessibilityMetadata(features: {
  informativeImages: number;
  pageCount: number;
  hasToc: boolean;
  hasHeadings: boolean;
  pageBreakSource: string | null;
}): { xml: string; features: string[] } {
  const lines: string[] = [];
  const featureNames: string[] = [];
  const addFeature = (name: string) => {
    featureNames.push(name);
    lines.push(`    <meta property="schema:accessibilityFeature">${name}</meta>`);
  };

  lines.push(`    <meta property="schema:accessMode">textual</meta>`);
  if (features.informativeImages > 0) {
    lines.push(`    <meta property="schema:accessMode">visual</meta>`);
  }
  lines.push(`    <meta property="schema:accessModeSufficient">textual</meta>`);
  if (features.hasToc) addFeature("tableOfContents");
  if (features.hasHeadings) addFeature("structuralNavigation");
  if (features.informativeImages > 0) addFeature("alternativeText");
  if (features.pageCount > 0) {
    addFeature("pageBreakMarkers");
    addFeature("pageNavigation");
    lines.push(
      `    <meta property="pageBreakSource">${xmlEscape(features.pageBreakSource?.trim() || "none")}</meta>`,
    );
  }
  lines.push(`    <meta property="schema:accessibilityHazard">none</meta>`);
  return { xml: `${lines.join("\n")}\n`, features: featureNames };
}

export function finalizeEpub(epubBytes: Uint8Array, options: FinalizeEpubOptions): FinalizedEpub {
  const files = unzipSync(epubBytes);
  const containerKey = "META-INF/container.xml";
  const container = files[containerKey] ? strFromU8(files[containerKey]) : "";
  const opfPath = /<rootfile\b[^>]*\bfull-path\s*=\s*["']([^"']+)["']/i.exec(container)?.[1] ?? "EPUB/content.opf";
  if (!files[opfPath]) throw new Error("EPUB tidak memiliki package document");

  let opf = strFromU8(files[opfPath]);
  const manifest = [...opf.matchAll(/<item(?=[\s/>])[^>]*>/g)].map((match) => parseAttributes(match[0]));
  const navItem = manifest.find((item) => item.properties?.split(/\s+/).includes("nav"));
  const navPath = navItem?.href
    ? path.posix.normalize(path.posix.join(path.posix.dirname(opfPath), navItem.href.split("#")[0]!))
    : undefined;

  const contentRoot = path.posix.dirname(opfPath);
  const pages = new Map<number, PageBreak>();
  let imageCount = 0;
  let informativeImages = 0;
  let imagesGivenEmptyAlt = 0;
  let chapterTitlesFixed = 0;
  let hasHeadings = false;

  for (const [filePath, data] of Object.entries(files)) {
    if (!/\.(xhtml|html|htm)$/i.test(filePath)) continue;
    if (contentRoot !== "." && !filePath.startsWith(contentRoot + "/")) continue;
    const original = strFromU8(data);
    let text = original;
    const images = fixImageAlts(text);
    text = images.text;
    imageCount += images.total;
    informativeImages += images.informative;
    imagesGivenEmptyAlt += images.givenEmptyAlt;

    const title = fixChapterTitle(text, filePath, options.title);
    text = title.text;
    if (title.fixed) chapterTitlesFixed++;

    text = patchFootnoteRoles(text);
    text = patchCover(text, options);
    if (/<h1\b/i.test(text)) hasHeadings = true;
    if (filePath !== navPath) collectPageBreaks(text, filePath, pages);

    if (text !== original) files[filePath] = strToU8(text);
  }

  const sortedPages = [...pages.values()].sort((a, b) => a.page - b.page);
  let pageListAdded = false;
  const hasToc = [...Object.entries(files)]
    .filter(([filePath]) => /\.(xhtml|html|htm)$/i.test(filePath))
    .some(([, data]) => /<nav\b[^>]*\bepub:type\s*=\s*["']toc["']/i.test(strFromU8(data)));

  if (sortedPages.length > 0 && navPath && files[navPath]) {
    let navText = strFromU8(files[navPath]!);
    const marker = 'id="page-list"';
    if (!navText.includes(marker)) {
      navText = addPageList(navText, navPath, sortedPages);
      files[navPath] = strToU8(navText);
    }
    pageListAdded = /id\s*=\s*["']page-list["']/i.test(navText);
  }

  const metadata = accessibilityMetadata({
    informativeImages,
    pageCount: sortedPages.length,
    hasToc,
    hasHeadings,
    pageBreakSource: options.pageBreakSource,
  });
  if (!opf.includes("</metadata>")) throw new Error("Package document tidak memiliki metadata");
  opf = opf.replace(/\n?[ \t]*<\/metadata>/, `\n${metadata.xml}  </metadata>`);
  files[opfPath] = strToU8(opf);

  const ordered: Zippable = {};
  if (files.mimetype) ordered.mimetype = [files.mimetype, { level: 0 }];
  for (const [name, data] of Object.entries(files)) {
    if (name === "mimetype") continue;
    ordered[name] = [data, { level: 6 }];
  }

  return {
    bytes: zipSync(ordered),
    pageCount: sortedPages.length,
    imageCount,
    imagesGivenEmptyAlt,
    chapterTitlesFixed,
    accessibilityFeatures: pageListAdded ? metadata.features : metadata.features.filter((feature) => feature !== "pageNavigation"),
  };
}
