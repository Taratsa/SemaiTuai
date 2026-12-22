import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { matchWords, type PageMap, type PageTarget } from "@semai-tuai/shared";
import type { Editor } from "@tiptap/react";
import { apiFetch } from "./api";

export interface ScrollTarget extends PageTarget {
  page: number;
}

export interface PageFollow {
  map: PageMap | undefined;
  /** While true, turning the scan page moves the text too. */
  linked: boolean;
  setLinked: (linked: boolean) => void;
  target: ScrollTarget | null;
  missing: boolean;
  /** Moves the text to a page. */
  jump: (page: number) => void;
  /** Turns the scan to a page without moving the text. */
  showScan: (page: number) => void;
  clear: () => void;
}

export function usePageFollow(
  url: string,
  activePage: number,
  onPageChange: (page: number) => void,
  openChapter: (chapterId: string) => void,
): PageFollow {
  const map = useQuery({ queryKey: ["page-map", url], queryFn: () => apiFetch<PageMap>(url), staleTime: 30_000 }).data;
  const [linked, setLinked] = useState(true);
  const [target, setTarget] = useState<ScrollTarget | null>(null);
  const [missing, setMissing] = useState(false);
  const handled = useRef(activePage);

  const jump = useCallback(
    (page: number) => {
      const found = map?.[page];
      setMissing(!found);
      if (!found) return;
      openChapter(found.chapterId);
      setTarget({ ...found, page });
    },
    [map, openChapter],
  );

  useEffect(() => {
    // Only a page change moves the text; picking a chapter by hand must not be undone.
    if (handled.current === activePage) return;
    handled.current = activePage;
    if (linked) jump(activePage);
  }, [activePage, linked, jump]);

  const showScan = (page: number) => {
    handled.current = page;
    onPageChange(page);
  };
  const clear = useCallback(() => setTarget(null), []);
  return { map, linked, setLinked, target, missing, jump, showScan, clear };
}

/** Where each page of this chapter starts in the open document, in reading order. */
function pageAnchors(editor: Editor, map: PageMap, chapterId: string): { page: number; pos: number }[] {
  const words: { word: string; pos: number }[] = [];
  const markers = new Map<number, number>();
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "sourcePage") markers.set(Number(node.attrs.page), pos);
    if (!node.isTextblock) return true;
    for (const word of matchWords(node.textContent)) words.push({ word, pos });
    return false;
  });
  const runs = new Map<string, number>();
  words.forEach((entry, at) => {
    const run = words.slice(at, at + 5).map((item) => item.word).join(" ");
    if (!runs.has(run)) runs.set(run, entry.pos);
  });
  const anchors = [...markers].map(([page, pos]) => ({ page, pos }));
  for (const [key, entry] of Object.entries(map)) {
    const page = Number(key);
    if (markers.has(page) || entry.chapterId !== chapterId) continue;
    const pos = runs.get(entry.words.join(" "));
    if (pos !== undefined) anchors.push({ page, pos });
  }
  return anchors.sort((a, b) => a.pos - b.pos || a.page - b.page);
}

export function useScrollToTarget(editor: Editor | null, chapterId: string, follow: PageFollow) {
  const { target, map, clear } = follow;
  useEffect(() => {
    if (!editor || !map || !target || target.chapterId !== chapterId) return;
    const frame = requestAnimationFrame(() => {
      const anchor = pageAnchors(editor, map, chapterId).find((item) => item.page === target.page);
      const element = anchor ? editor.view.nodeDOM(anchor.pos) : null;
      if (element instanceof Element) {
        element.scrollIntoView({ block: "start", behavior: "smooth" });
        element.animate([{ backgroundColor: "rgba(180,70,34,0.22)" }, { backgroundColor: "transparent" }], 1800);
      }
      clear();
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, chapterId, target, map, clear]);
}

/** The page of the text being looked at: at the cursor while typing, else at the top of the view. */
export function useTextPage(editor: Editor, chapterId: string, map: PageMap | undefined): number | null {
  const [page, setPage] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  // Re-anchoring reads the whole chapter, so it waits for typing to pause.
  useEffect(() => {
    let timer = 0;
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setVersion((value) => value + 1), 600);
    };
    editor.on("update", update);
    return () => {
      window.clearTimeout(timer);
      editor.off("update", update);
    };
  }, [editor]);
  const anchors = useMemo(() => (map ? pageAnchors(editor, map, chapterId) : []), [editor, map, chapterId, version]);

  useEffect(() => {
    const scroller = editor.view.dom.closest(".tb-editor-scroll");
    const show = (pos: number) => {
      const passed = anchors.filter((item) => item.pos <= pos).at(-1) ?? anchors[0];
      setPage(passed?.page ?? null);
    };
    const onScroll = () => {
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      const inText = editor.view.dom.getBoundingClientRect();
      const at = editor.view.posAtCoords({ left: inText.left + inText.width / 2, top: box.top + 48 });
      if (at) show(at.pos);
    };
    const onCursor = () => {
      if (editor.isFocused) show(editor.state.selection.from);
    };
    onScroll();
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    editor.on("selectionUpdate", onCursor);
    return () => {
      scroller?.removeEventListener("scroll", onScroll);
      editor.off("selectionUpdate", onCursor);
    };
  }, [editor, anchors]);
  return page;
}
