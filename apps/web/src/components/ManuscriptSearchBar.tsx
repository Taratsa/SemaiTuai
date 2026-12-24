import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Editor } from "@tiptap/react";
import { markdownToJson } from "@semai-tuai/editor-schema";
import type { ChapterText } from "@semai-tuai/shared";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { blockTexts, countMatches, searchPluginKey, setSearch } from "../lib/manuscript-search";

/** Lets the search leave the open chapter; chapters are listed in reading order. */
export interface BookSearch {
  bookId: string;
  chapterIds: string[];
  onChapterChange: (chapterId: string) => void;
}

const STEP = "flex h-8 w-8 items-center justify-center rounded-md text-ink-soft hover:bg-surface disabled:opacity-35";

/** `editor` is the live editor of `chapterId`; `activeChapterId` may be ahead of it while a chapter loads. */
export function ManuscriptSearchBar({ open, onOpenChange, editor, chapterId, activeChapterId, book }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editor: Editor | null;
  chapterId: string;
  activeChapterId: string;
  book?: BookSearch;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [allChapters, setAllChapters] = useState(false);
  const [live, setLive] = useState({ count: 0, index: 0 });
  // The match to select once a chapter picked by the search has loaded (-1 is its last one).
  const pending = useRef<{ chapterId: string; index: number } | null>(null);
  const across = allChapters && book !== undefined;

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "f" && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        onOpenChange(true);
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange]);

  const showCurrent = (target: Editor) => {
    target.view.dom.querySelector(".tb-search-current")?.scrollIntoView({ block: "center" });
  };

  // Highlight in whichever chapter is open, and follow its matches as the text changes.
  useEffect(() => {
    if (!editor || editor.isDestroyed || !open) return;
    const read = () => {
      const state = searchPluginKey.getState(editor.state);
      const wanted = pending.current;
      if (wanted?.chapterId === chapterId) pending.current = null;
      if (wanted?.chapterId === chapterId && state?.matches.length) {
        setSearch(editor, state.query, wanted.index);
        showCurrent(editor);
        return;
      }
      setLive({ count: state?.matches.length ?? 0, index: state?.index ?? 0 });
    };
    editor.on("transaction", read);
    setSearch(editor, query, 0);
    return () => {
      editor.off("transaction", read);
      if (!editor.isDestroyed) setSearch(editor, "", 0);
    };
  }, [editor, chapterId, open, query]);

  const texts = useQuery({
    queryKey: ["chapter-texts", book?.bookId],
    queryFn: () => apiFetch<{ chapters: ChapterText[] }>(`/api/books/${book!.bookId}/chapter-texts`),
    enabled: open && across,
    staleTime: 30_000,
  });
  const blocks = useMemo(
    () => new Map(texts.data?.chapters.map((chapter) => [chapter.id, blockTexts(markdownToJson(chapter.markdown))])),
    [texts.data],
  );
  const stored = useMemo(
    () => new Map([...blocks].map(([id, list]) => [id, countMatches(list, query)])),
    [blocks, query],
  );

  const loading = editor === null || chapterId !== activeChapterId;
  // The open chapter is counted from the live text, the others from the last saved one.
  const countOf = (id: string) => (id === chapterId && !loading ? live.count : (stored.get(id) ?? 0));
  const order = across ? book.chapterIds : [];
  const total = across ? order.reduce((sum, id) => sum + countOf(id), 0) : live.count;
  const before = across ? order.slice(0, order.indexOf(chapterId)).reduce((sum, id) => sum + countOf(id), 0) : 0;

  const step = (delta: 1 | -1) => {
    if (!editor || loading) return;
    const next = live.index + delta;
    if (live.count > 0 && (!across || (next >= 0 && next < live.count))) {
      setSearch(editor, query, next);
      showCurrent(editor);
      return;
    }
    if (!across) return;
    const from = order.indexOf(chapterId);
    for (let offset = 1; offset <= order.length; offset++) {
      const id = order[(from + delta * offset + order.length) % order.length]!;
      if (countOf(id) === 0) continue;
      const index = delta === 1 ? 0 : -1;
      if (id === chapterId) {
        setSearch(editor, query, index);
        showCurrent(editor);
      } else {
        pending.current = { chapterId: id, index };
        book.onChapterChange(id);
      }
      return;
    }
  };

  if (!open) return null;

  let status = "";
  if (query.trim()) {
    if (loading) status = "Memuat bab…";
    else if (across && texts.isPending) status = "Mencari di semua bab…";
    else if (across && texts.isError) status = "Bab lain gagal dimuat";
    else if (total === 0) status = "Tidak ditemukan";
    else if (live.count === 0) status = `${total} di bab lain`;
    else status = `${before + live.index + 1} dari ${total}`;
  }

  return (
    <div role="search" aria-label="Cari naskah" className="flex flex-wrap items-center gap-1.5 border-b border-line bg-paper/70 px-3 py-1.5">
      <input
        ref={input}
        type="search"
        aria-label="Kata yang dicari"
        placeholder={across ? "Cari di semua bab…" : "Cari di bab ini…"}
        value={query}
        onChange={(event) => {
          pending.current = null;
          setQuery(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onOpenChange(false);
          } else if (event.key === "Enter") {
            event.preventDefault();
            step(event.shiftKey ? -1 : 1);
          }
        }}
        className="h-8 min-w-40 flex-1 rounded-md border border-line-strong bg-surface px-2 text-[0.82rem] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
      />
      {book ? (
        <select
          aria-label="Cakupan pencarian"
          value={allChapters ? "all" : "chapter"}
          onChange={(event) => {
            pending.current = null;
            setAllChapters(event.target.value === "all");
          }}
          className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[0.78rem] text-ink"
        >
          <option value="chapter">Bab ini</option>
          <option value="all">Semua bab</option>
        </select>
      ) : null}
      <span role="status" aria-live="polite" className="text-[0.74rem] text-muted tabular-nums">{status}</span>
      <button type="button" aria-label="Hasil sebelumnya" title="Hasil sebelumnya (Shift+Enter)" disabled={!total || loading} onClick={() => step(-1)} className={STEP}>
        <ChevronUp className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Hasil berikutnya" title="Hasil berikutnya (Enter)" disabled={!total || loading} onClick={() => step(1)} className={STEP}>
        <ChevronDown className="h-4 w-4" />
      </button>
      <button type="button" aria-label="Tutup pencarian" title="Tutup (Esc)" onClick={() => onOpenChange(false)} className={STEP}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
