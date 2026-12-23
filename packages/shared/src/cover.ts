export interface CoverDetails {
  title: string;
  subtitle: string;
  author: string;
  publisher: string;
}

const WIDTH = 1600;
const HEIGHT = 2560;

const escapeXml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Greedy wrap by character count; SVG has no text flow of its own. */
function wrap(text: string, perLine: number, maxLines: number): string[] {
  const lines: string[] = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length + 1 <= perLine) lines[lines.length - 1] = `${last} ${word}`;
    else for (let at = 0; at < word.length; at += perLine) lines.push(word.slice(at, at + perLine));
  }
  if (lines.length <= maxLines) return lines;
  return [...lines.slice(0, maxLines - 1), `${lines[maxLines - 1]!.slice(0, perLine - 1)}…`];
}

function block(lines: string[], y: number, size: number, extra = ""): string {
  return lines
    .map((line, index) => `<text x="160" y="${y + index * size * 1.22}" font-size="${size}" ${extra}>${escapeXml(line)}</text>`)
    .join("");
}

/** The default cover, drawn from the book's details. Used for the preview and for the EPUB. */
export function coverSvg({ title, subtitle, author, publisher }: CoverDetails): string {
  const size = title.length > 70 ? 104 : title.length > 35 ? 128 : 160;
  const titleLines = wrap(title, Math.floor(1280 / (size * 0.62)), 8);
  const subtitleTop = 620 + titleLines.length * size * 1.22 + 80;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Liberation Sans, Arial, sans-serif" fill="#1c1a17">
<rect width="${WIDTH}" height="${HEIGHT}" fill="#f7f2e8"/>
<rect width="56" height="${HEIGHT}" fill="#a4411f"/>
<rect x="160" y="360" width="240" height="14" fill="#a4411f"/>
${block(titleLines, 620, size, 'font-weight="700"')}
${block(wrap(subtitle, 36, 5), subtitleTop, 64, 'fill="#4a443c"')}
${block(wrap(author, 34, 4), 1960, 72)}
${block(wrap(publisher, 46, 2), 2380, 52, 'fill="#5b5348"')}
</svg>`;
}
