import { getSchema, Node, mergeAttributes, type Extensions, type JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Markdown, MarkdownManager } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { prosemirrorJSONToYDoc, prosemirrorJSONToYXmlFragment, yDocToProsemirrorJSON } from "@tiptap/y-tiptap";
import * as Y from "yjs";

export { countCharChanges, type CharChanges } from "./char-changes";

export const COLLAB_FIELD = "default";

const SOURCE_PAGE_PATTERN = /^<!--\s*source-page:\s*(\d+)\s*-->\s*(?:\r?\n)*/;

export const SourcePage = Node.create({
  name: "sourcePage",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      page: {
        default: 1,
        parseHTML: (element) => Number.parseInt(element.getAttribute("data-page") ?? "1", 10) || 1,
        renderHTML: (attributes) => ({ "data-page": String(attributes.page) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-source-page]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-source-page": "",
        class: "tb-source-page-marker",
      }),
    ];
  },

  markdownTokenizer: {
    name: "sourcePage",
    level: "block",
    start: (src) => src.indexOf("<!-- source-page:"),
    tokenize: (src) => {
      const match = SOURCE_PAGE_PATTERN.exec(src);
      if (!match) return undefined;
      return { type: "sourcePage", raw: match[0] };
    },
  },

  parseMarkdown: (token, helpers) => {
    const match = SOURCE_PAGE_PATTERN.exec(token.raw ?? "");
    const page = match ? Number.parseInt(match[1] ?? "1", 10) : 1;
    return helpers.createNode("sourcePage", { page: Number.isFinite(page) ? page : 1 });
  },

  renderMarkdown: (node) => {
    const page = typeof node.attrs?.page === "number" ? node.attrs.page : 1;
    return `<!-- source-page: ${page} -->`;
  },
});

/** True when every unescaped bracket in `text` has a partner. */
function bracketsBalance(text: string): boolean {
  let depth = 0;
  for (const match of text.matchAll(/\\.|\[|\]/g)) {
    if (match[0] === "[") depth += 1;
    else if (match[0] === "]" && --depth < 0) return false;
  }
  return depth === 0;
}

/** Reads a Pandoc inline note, `^[text]`, at the start of `src`. */
function readNote(src: string): { raw: string; text: string } | undefined {
  if (!src.startsWith("^[")) return undefined;
  let depth = 1;
  for (let i = 2; i < src.length; i++) {
    if (src[i] === "\\") i++;
    else if (src[i] === "[") depth++;
    else if (src[i] === "]" && --depth === 0) return { raw: src.slice(0, i + 1), text: src.slice(2, i) };
  }
  return undefined;
}

/** Rewrites `[^id]` references and their definitions (imports, pasted Markdown) as inline notes. */
function inlineReferenceNotes(markdown: string): string {
  const notes = new Map<string, string>();
  const body = markdown.replace(/^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?: {4}|\t).*)*)\n?/gm, (_all, id: string, text: string) => {
    notes.set(id, text.replace(/\s*\n\s*/g, " ").trim());
    return "";
  });
  if (notes.size === 0) return markdown;
  return body.trimEnd().replace(/\[\^([^\]\s]+)\]/g, (all, id: string) => (notes.has(id) ? `^[${notes.get(id)}]` : all));
}

/** A footnote: stored where it is referenced, numbered by the reader and by Pandoc. */
export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,

  addAttributes() {
    return {
      text: {
        default: "",
        parseHTML: (element) => element.getAttribute("data-note") ?? "",
        renderHTML: (attributes) => ({ "data-note": String(attributes.text) }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "sup[data-note]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["sup", mergeAttributes(HTMLAttributes, { class: "tb-note" })];
  },

  markdownTokenizer: {
    name: "footnote",
    level: "inline",
    start: (src) => src.indexOf("^["),
    tokenize: (src) => {
      const note = readNote(src);
      return note ? { type: "footnote", raw: note.raw, text: note.text } : undefined;
    },
  },

  parseMarkdown: (token, helpers) => helpers.createNode("footnote", { text: token.text ?? "" }),

  renderMarkdown: (node) => {
    const text = String(node.attrs?.text ?? "").replace(/\s*\n\s*/g, " ");
    return `^[${bracketsBalance(text) ? text : text.replace(/(?<!\\)[\[\]]/g, "\\$&")}]`;
  },
});

export function createBookExtensions(): Extensions {
  return [
    StarterKit.configure({ undoRedo: false }),
    Image.configure({ allowBase64: false, inline: false }),
    TableKit.configure({ table: { resizable: false } }),
    SourcePage,
    Footnote,
  ];
}

export interface MarkdownCodec {
  parse(markdown: string): JSONContent;
  serialize(json: JSONContent): string;
  markdownToJson(markdown: string): JSONContent;
  jsonToMarkdown(json: JSONContent): string;
  markdownToYDoc(markdown: string): Y.Doc;
  yDocToJson(ydoc: Y.Doc): JSONContent;
  yDocToMarkdown(ydoc: Y.Doc): string;
}

export function createMarkdownCodec(): MarkdownCodec {
  const extensions = createBookExtensions();
  const manager = new MarkdownManager({
    extensions: [...extensions, Markdown],
  });
  const schema = getSchema(extensions);

  const parse = (markdown: string): JSONContent => {
    const parsed = manager.parse(inlineReferenceNotes(markdown));
    if (parsed.type === "doc" && Array.isArray(parsed.content) && parsed.content.length > 0) {
      return parsed;
    }
    return { type: "doc", content: [{ type: "paragraph" }] };
  };

  const serialize = (json: JSONContent): string => manager.serialize(json);

  return {
    parse,
    serialize,
    markdownToJson: parse,
    jsonToMarkdown: serialize,
    markdownToYDoc(markdown: string): Y.Doc {
      const json = parse(markdown);
      return prosemirrorJSONToYDoc(schema, json, COLLAB_FIELD);
    },
    yDocToJson(ydoc: Y.Doc): JSONContent {
      return yDocToProsemirrorJSON(ydoc, COLLAB_FIELD) as JSONContent;
    },
    yDocToMarkdown(ydoc: Y.Doc): string {
      return serialize(yDocToProsemirrorJSON(ydoc, COLLAB_FIELD) as JSONContent);
    },
  };
}

let sharedCodec: MarkdownCodec | null = null;

export function getMarkdownCodec(): MarkdownCodec {
  sharedCodec ??= createMarkdownCodec();
  return sharedCodec;
}

export function markdownToYDoc(markdown: string): Y.Doc {
  return getMarkdownCodec().markdownToYDoc(markdown);
}

export function yDocToMarkdown(ydoc: Y.Doc): string {
  return getMarkdownCodec().yDocToMarkdown(ydoc);
}

export function yDocToJson(ydoc: Y.Doc): JSONContent {
  return getMarkdownCodec().yDocToJson(ydoc);
}

export function markdownToJson(markdown: string): JSONContent {
  return getMarkdownCodec().markdownToJson(markdown);
}

export function jsonToMarkdown(json: JSONContent): string {
  return getMarkdownCodec().jsonToMarkdown(json);
}

export function countWordsFromMarkdown(markdown: string): number {
  const text = markdown
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/[#>*_`~\-[\]()]/g, " ")
    .trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

export function applyMarkdownToYDoc(ydoc: Y.Doc, markdown: string): void {
  const seed = markdownToYDoc(markdown);
  Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(seed));
  seed.destroy();
}

const SAFE_LINK_RE = /^(https?:\/\/|mailto:|#)/i;
const ASSET_SRC_RE = /^asset:\/\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export interface ContentCheck {
  /** First disallowed construct, or null when the content is acceptable. */
  problem: string | null;
  /** Figure asset ids referenced by the content; the caller must check they belong to the book. */
  assetIds: string[];
}

/** Rules for Markdown from outside the workspace: book figures only, web/mail links only. */
export function checkUntrustedContent(json: JSONContent): ContentCheck {
  const assetIds = new Set<string>();
  let problem: string | null = null;
  const visit = (node: JSONContent): void => {
    if (node.type === "image") {
      const match = ASSET_SRC_RE.exec(String(node.attrs?.src ?? ""));
      if (match?.[1]) assetIds.add(match[1].toLowerCase());
      else problem ??= "Gambar harus berupa figur dari buku ini";
    }
    // Note text is Markdown too; hold it to the same rules.
    if (node.type === "footnote") visit(markdownToJson(String(node.attrs?.text ?? "")));
    for (const mark of node.marks ?? []) {
      if (mark.type === "link" && !SAFE_LINK_RE.test(String(mark.attrs?.href ?? ""))) {
        problem ??= "Tautan harus diawali http://, https://, atau mailto:";
      }
    }
    node.content?.forEach(visit);
  };
  visit(json);
  return { problem, assetIds: [...assetIds] };
}

/** Rewrites a live document to `markdown`, touching only the blocks that differ. */
export function replaceYDocMarkdown(ydoc: Y.Doc, markdown: string): void {
  const schema = getSchema(createBookExtensions());
  prosemirrorJSONToYXmlFragment(schema, markdownToJson(markdown), ydoc.getXmlFragment(COLLAB_FIELD));
}
