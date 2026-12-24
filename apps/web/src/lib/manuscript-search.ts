import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface SearchMatch {
  from: number;
  to: number;
}

export interface SearchState {
  query: string;
  index: number;
  matches: SearchMatch[];
  decorations: DecorationSet;
}

export const searchPluginKey = new PluginKey<SearchState>("manuscriptSearch");
type ProseMirrorNode = Editor["state"]["doc"];

interface Segment {
  pos: number;
  length: number;
}

function positionAt(segments: Segment[], offset: number): number {
  let passed = 0;
  for (const segment of segments) {
    if (offset < passed + segment.length) return segment.pos + (offset - passed);
    passed += segment.length;
  }
  return segments.at(-1)?.pos ?? 0;
}

/** Case-insensitive matches within each text block; a phrase may cross bold or italic marks. */
export function findMatches(doc: ProseMirrorNode, query: string): SearchMatch[] {
  const needle = query.trim();
  if (!needle) return [];
  const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  const matches: SearchMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const segments: Segment[] = [];
    node.descendants((child, offset) => {
      if (!child.isText) return true;
      segments.push({ pos: pos + offset, length: child.text?.length ?? 0 });
      text += child.text ?? "";
      return false;
    });
    for (const match of text.matchAll(pattern)) {
      const from = positionAt(segments, match.index);
      const to = positionAt(segments, match.index + match[0].length - 1) + 1;
      matches.push({ from, to });
    }
    return false;
  });
  return matches;
}

function decorate(doc: ProseMirrorNode, matches: SearchMatch[], index: number): DecorationSet {
  return DecorationSet.create(
    doc,
    matches.map((match, at) =>
      Decoration.inline(match.from, match.to, {
        class: at === index ? "tb-search-match tb-search-current" : "tb-search-match",
      }),
    ),
  );
}

/** Shows the matches for `query` and scrolls the first one into view. */
export function setSearch(editor: Editor, query: string, index = 0): void {
  editor.view.dispatch(editor.state.tr.setMeta(searchPluginKey, { query, index }));
}

export const ManuscriptSearch = Extension.create({
  name: "manuscriptSearch",
  addProseMirrorPlugins() {
    return [
      new Plugin<SearchState>({
        key: searchPluginKey,
        state: {
          init: () => ({ query: "", index: 0, matches: [], decorations: DecorationSet.empty }),
          apply(tr, prev, _old, next) {
            const meta = tr.getMeta(searchPluginKey) as { query: string; index: number } | undefined;
            if (!meta && !tr.docChanged) return prev;
            const query = meta?.query ?? prev.query;
            const matches = findMatches(next.doc, query);
            const index = matches.length
              ? (((meta?.index ?? prev.index) % matches.length) + matches.length) % matches.length
              : 0;
            return { query, index, matches, decorations: decorate(next.doc, matches, index) };
          },
        },
        props: {
          decorations(state) {
            return searchPluginKey.getState(state)?.decorations ?? null;
          },
        },
      }),
    ];
  },
});
