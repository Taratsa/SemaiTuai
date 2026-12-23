/** Turns OCR server output into the Markdown the editor understands. */

export interface OcrImage {
  /** How the page's Markdown refers to it. */
  ref: string;
  bytes: Uint8Array;
}

export interface OcrPage {
  markdown: string;
  images: OcrImage[];
}

export interface OcrChapter {
  title: string;
  markdown: string;
}

const MAX_PAGES_PER_CHAPTER = 30;
const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&amp;": "&" };

const decode = (text: string) => text.replace(/&(?:lt|gt|quot|#39|nbsp|amp);/g, (entity) => ENTITIES[entity]!);

function pipeTable(html: string): string {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
    [...row[1]!.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].flatMap(([, attributes, inner]) => {
      const text = decode(inner!.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
      const span = Number(/colspan=["']?(\d+)/i.exec(attributes!)?.[1] ?? 1);
      return [text, ...Array<string>(Math.max(0, span - 1)).fill("")];
    }),
  );
  const width = Math.max(0, ...rows.map((row) => row.length));
  if (width === 0) return "";
  const line = (row: string[]) => `| ${Array.from({ length: width }, (_, index) => row[index] ?? "").join(" | ")} |`;
  return `\n\n${[line(rows[0]!), line(Array<string>(width).fill("---")), ...rows.slice(1).map(line)].join("\n")}\n\n`;
}

/**
 * Extracts TurboOCR's inline `data:` figures, so each page has the same shape as PaddleOCR's.
 * The alt text is the OCR of the figure itself, mostly noise, so it is dropped.
 */
export function detachDataImages(markdown: string): OcrPage {
  const images: OcrImage[] = [];
  const text = markdown.replace(/!\[[^\n]*?\]\(data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)\)/g, (_all, data: string) => {
    const ref = `ocr-image-${images.length}`;
    images.push({ ref, bytes: Buffer.from(data, "base64") });
    return `![](${ref})`;
  });
  return { markdown: text, images };
}

/** Replaces HTML with Markdown, and figure references with `asset://` links. */
export function cleanOcrMarkdown(markdown: string, assets: Map<string, string>, alt: string): string {
  const figure = (ref: string) => (assets.has(ref) ? `\n\n![${alt}](asset://${assets.get(ref)})\n\n` : "");
  return markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<table\b[\s\S]*?<\/table>/gi, pipeTable)
    .replace(/<img\b[^>]*?src=["']([^"']+)["'][^>]*>/gi, (_all, ref: string) => figure(ref))
    .replace(/!\[[^\]]*\]\(([^)]*)\)/g, (all, ref: string) => (ref.startsWith("asset://") ? all : figure(ref)))
    .replace(/<\/?(?:div|span|p|br|sub|sup|center|b|i|u|em|strong|html|body|figure|figcaption)\b[^>]*>/gi, " ")
    .replace(/^[ \t]+(?=\S)/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Starts a chapter at each "BAB"/"Chapter" heading, and keeps every chapter small enough to edit. */
export function splitChapters(pages: string[]): OcrChapter[] {
  const groups: { heading: string | null; first: number; pages: string[] }[] = [];
  pages.forEach((markdown, index) => {
    const heading = /^#{1,3}[ \t]+((?:BAB|CHAPTER)\b.*)$/im.exec(markdown)?.[1]?.trim() ?? null;
    let group = groups.at(-1);
    if (!group || heading || group.pages.length >= MAX_PAGES_PER_CHAPTER) {
      group = { heading, first: index + 1, pages: [] };
      groups.push(group);
    }
    group.pages.push(`<!-- source-page: ${index + 1} -->\n\n${markdown}`.trim());
  });
  return groups.map((group) => ({
    title: group.heading?.slice(0, 200) ?? `Hal. ${group.first}–${group.first + group.pages.length - 1}`,
    markdown: group.pages.join("\n\n"),
  }));
}
