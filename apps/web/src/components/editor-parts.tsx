import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { assetIdFromSrc } from "@semai-tuai/shared";
import Image from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type Editor, type NodeViewProps } from "@tiptap/react";
import { Asterisk, Bold, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleHelp, Code2, Italic, Link2, List, ListOrdered, Minus, Quote, Redo2, Search, Table2, Undo2, X } from "lucide-react";
import { useTextPage, type PageFollow } from "../lib/follow-page";
import { cn } from "../lib/utils";
import { SpellcheckControl } from "./SpellcheckControl";
import { searchPluginKey, setSearch } from "../lib/manuscript-search";

/** Image node that resolves `asset://<id>` sources through the caller's URL builder. */
export function createAssetImage(assetUrl: (assetId: string) => string) {
  function AssetImageView({ node }: NodeViewProps) {
    const rawSrc = typeof node.attrs.src === "string" ? node.attrs.src : "";
    const assetId = assetIdFromSrc(rawSrc);
    const resolved = assetId ? assetUrl(assetId) : rawSrc;
    const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
    const caption = typeof node.attrs.title === "string" ? node.attrs.title : "";
    return (
      <NodeViewWrapper as="figure" className="tb-figure" data-drag-handle>
        <img src={resolved} alt={alt} draggable={false} />
        {caption ? <figcaption>{caption}</figcaption> : null}
      </NodeViewWrapper>
    );
  }

  return Image.extend({
    addNodeView() {
      return ReactNodeViewRenderer(AssetImageView);
    },
  });
}

function ToolButton({
  onClick,
  disabled,
  active = false,
  title,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-8 min-w-8 items-center justify-center gap-1 rounded-md px-1.5 text-[0.78rem] font-medium text-ink-soft transition-colors hover:bg-paper hover:text-ink disabled:pointer-events-none disabled:opacity-35",
        active && "bg-accent-soft text-accent-dark hover:bg-accent-soft hover:text-accent-dark",
      )}
    >
      {children}
    </button>
  );
}

const STYLES = [
  { value: "0", label: "Teks biasa" },
  { value: "1", label: "Judul bab (H1)" },
  { value: "2", label: "Subjudul (H2)" },
  { value: "3", label: "Sub-subjudul (H3)" },
] as const;

const HELP = [
  ["Judul bab", "ketik # lalu spasi", "Ctrl+Alt+1"],
  ["Subjudul", "ketik ## lalu spasi", "Ctrl+Alt+2"],
  ["Teks biasa", "pilih di menu gaya", "Ctrl+Alt+0"],
  ["Tebal", "**kata**", "Ctrl+B"],
  ["Miring", "*kata*", "Ctrl+I"],
  ["Catatan kaki", "tombol Catatan kaki", ""],
  ["Daftar", "ketik - atau 1. lalu spasi", ""],
  ["Kutipan", "ketik > lalu spasi", ""],
  ["Garis pemisah", "ketik ---", ""],
  ["Tabel", "tombol Tabel di peralatan", ""],
  ["Cari", "tombol Cari di peralatan", "Ctrl+F"],
  ["Urungkan", "", "Ctrl+Z"],
];

export function EditorToolbar({ editor, language }: { editor: Editor; language?: string }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      style: instance.isActive("heading") ? String(instance.getAttributes("heading").level) : "0",
      bold: instance.isActive("bold"),
      italic: instance.isActive("italic"),
      bulletList: instance.isActive("bulletList"),
      orderedList: instance.isActive("orderedList"),
      blockquote: instance.isActive("blockquote"),
      codeBlock: instance.isActive("codeBlock"),
      link: instance.isActive("link"),
      inTable: instance.isActive("table"),
      searchCount: searchPluginKey.getState(instance.state)?.matches.length ?? 0,
      searchIndex: searchPluginKey.getState(instance.state)?.index ?? 0,
      canUndo: instance.can().undo(),
      canRedo: instance.can().redo(),
    }),
  });

  const setStyle = (value: string) => {
    const chain = editor.chain().focus();
    if (value === "0") chain.setParagraph().run();
    else chain.setHeading({ level: Number(value) as 1 | 2 | 3 }).run();
  };

  const setLink = () => {
    const previous = editor.getAttributes("link").href;
    const href = window.prompt("URL tautan", typeof previous === "string" ? previous : "https://");
    if (href === null) return;
    if (href.trim() === "") editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
  };

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) searchInput.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "f" && (event.ctrlKey || event.metaKey) && !event.altKey) {
        event.preventDefault();
        setSearchOpen(true);
        searchInput.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(
    () => () => {
      if (!editor.isDestroyed) setSearch(editor, "", 0);
    },
    [editor],
  );

  const updateSearch = (value: string) => {
    setQuery(value);
    setSearch(editor, value, 0);
  };

  const closeSearch = () => {
    setSearchOpen(false);
    updateSearch("");
  };

  const stepSearch = (delta: number) => {
    const current = searchPluginKey.getState(editor.state);
    if (!current?.matches.length) return;
    setSearch(editor, current.query, current.index + delta);
    editor.view.dom.querySelector(".tb-search-current")?.scrollIntoView({ block: "center" });
  };

  const tableItem = (run: () => void) => (event: ReactMouseEvent<HTMLButtonElement>) => {
    run();
    event.currentTarget.closest("details")?.removeAttribute("open");
  };
  const tableItemClass = "block w-full rounded-md px-2 py-1.5 text-left text-ink-soft hover:bg-paper hover:text-ink";

  return (
    <>
    <div role="group" aria-label="Peralatan penyuntingan" className="flex flex-wrap items-center gap-0.5 border-b border-line bg-surface/85 px-3 py-1.5">
      <select
        aria-label="Gaya teks"
        value={state.style}
        onChange={(event) => setStyle(event.target.value)}
        className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[0.8rem] font-medium text-ink focus:border-accent focus:outline-none"
      >
        {STYLES.map((style) => (
          <option key={style.value} value={style.value}>{style.label}</option>
        ))}
        {Number(state.style) > 3 ? <option value={state.style}>Judul tingkat {state.style}</option> : null}
      </select>
      <span className="mx-1 h-5 w-px bg-line" />
      <ToolButton title="Tebal (Ctrl+B)" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Miring (Ctrl+I)" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Tautan" active={state.link} onClick={setLink}>
        <Link2 className="h-4 w-4" />
      </ToolButton>
      <button
        type="button"
        title="Tambah catatan kaki di posisi kursor"
        onClick={() => editor.chain().insertContent({ type: "footnote", attrs: { text: "" } }).run()}
        className="flex h-8 items-center gap-1 rounded-md px-1.5 text-[0.76rem] font-medium text-ink-soft hover:bg-paper hover:text-ink"
      >
        <Asterisk className="h-4 w-4" /> Catatan kaki
      </button>
      <span className="mx-1 h-5 w-px bg-line" />
      <ToolButton title="Daftar berpoin" active={state.bulletList} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Daftar bernomor" active={state.orderedList} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Kutipan" active={state.blockquote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Blok kode" active={state.codeBlock} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
        <Code2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Garis pemisah" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
        <Minus className="h-4 w-4" />
      </ToolButton>
      <details className="relative">
        <summary title="Tabel" className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-md px-1.5 text-[0.76rem] font-medium text-ink-soft hover:bg-paper hover:text-ink">
          <Table2 className="h-4 w-4" /> Tabel
        </summary>
        <div className="absolute left-0 z-20 mt-1 w-56 rounded-xl border border-line bg-surface p-1.5 text-[0.8rem] shadow-lg">
          <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}>
            Sisipkan tabel 3 × 3
          </button>
          {state.inTable ? (
            <>
              <hr className="my-1 border-line" />
              <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().addRowAfter().run())}>Tambah baris di bawah</button>
              <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().addColumnAfter().run())}>Tambah kolom di kanan</button>
              <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().deleteRow().run())}>Hapus baris</button>
              <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().deleteColumn().run())}>Hapus kolom</button>
              <button type="button" className={tableItemClass} onClick={tableItem(() => editor.chain().focus().toggleHeaderRow().run())}>Jadikan baris judul</button>
              <hr className="my-1 border-line" />
              <button type="button" className={`${tableItemClass} text-red-800 hover:text-red-900`} onClick={tableItem(() => editor.chain().focus().deleteTable().run())}>Hapus tabel</button>
            </>
          ) : null}
        </div>
      </details>
      <span className="mx-1 h-5 w-px bg-line" />
      <ToolButton title="Urungkan (Ctrl+Z)" disabled={!state.canUndo} onClick={() => editor.chain().focus().undo().run()}>
        <Undo2 className="h-4 w-4" />
      </ToolButton>
      <ToolButton title="Ulangi (Ctrl+Shift+Z)" disabled={!state.canRedo} onClick={() => editor.chain().focus().redo().run()}>
        <Redo2 className="h-4 w-4" />
      </ToolButton>
      <div className="ml-auto flex items-center gap-1">
        <ToolButton title="Cari di bab ini (Ctrl+F)" active={searchOpen} onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}>
          <Search className="h-4 w-4" />
        </ToolButton>
        {language ? <SpellcheckControl editor={editor} language={language} /> : null}
        <details className="relative">
          <summary className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-md px-2 text-[0.76rem] font-medium text-ink-soft hover:bg-paper">
            <CircleHelp className="h-4 w-4" /> Bantuan
          </summary>
          <div className="absolute right-0 z-20 mt-1 w-80 rounded-xl border border-line bg-surface p-3 text-[0.76rem] shadow-lg">
            <table className="w-full">
              <caption className="sr-only">Pintasan penyuntingan</caption>
              <tbody>
                {HELP.map(([what, type, keys]) => (
                  <tr key={what}>
                    <th scope="row" className="py-1 pr-2 text-left font-medium text-ink">{what}</th>
                    <td className="py-1 pr-2 text-ink-soft">{type}</td>
                    <td className="py-1 text-right font-mono text-[0.68rem] text-muted">{keys}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </div>
    {searchOpen ? (
      <form
        role="search"
        aria-label="Cari di bab ini"
        className="flex flex-wrap items-center gap-1.5 border-b border-line bg-paper/70 px-3 py-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          stepSearch(1);
        }}
      >
        <input
          ref={searchInput}
          type="search"
          aria-label="Kata yang dicari"
          placeholder="Cari di bab ini…"
          value={query}
          onChange={(event) => updateSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeSearch();
            } else if (event.key === "Enter") {
              event.preventDefault();
              stepSearch(event.shiftKey ? -1 : 1);
            }
          }}
          className="h-8 min-w-40 flex-1 rounded-md border border-line-strong bg-surface px-2 text-[0.82rem] text-ink placeholder:text-muted focus:border-accent focus:outline-none"
        />
        <span role="status" aria-live="polite" className="text-[0.74rem] text-muted tabular-nums">
          {query && state.searchCount > 0 ? `${state.searchIndex + 1} dari ${state.searchCount}` : query ? "Tidak ditemukan" : ""}
        </span>
        <button type="button" aria-label="Hasil sebelumnya" title="Hasil sebelumnya (Shift+Enter)" disabled={!state.searchCount} onClick={() => stepSearch(-1)} className="flex h-8 w-8 items-center justify-center rounded-md text-ink-soft hover:bg-surface disabled:opacity-35">
          <ChevronUp className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Hasil berikutnya" title="Hasil berikutnya (Enter)" disabled={!state.searchCount} onClick={() => stepSearch(1)} className="flex h-8 w-8 items-center justify-center rounded-md text-ink-soft hover:bg-surface disabled:opacity-35">
          <ChevronDown className="h-4 w-4" />
        </button>
        <button type="button" aria-label="Tutup pencarian" title="Tutup (Esc)" onClick={closeSearch} className="flex h-8 w-8 items-center justify-center rounded-md text-ink-soft hover:bg-surface">
          <X className="h-4 w-4" />
        </button>
      </form>
    ) : null}
    </>
  );
}

/**
 * The text's own page position, independent of the scan page on the left.
 */
export function PageBar({ editor, chapterId, pageCount, follow }: {
  editor: Editor;
  chapterId: string;
  pageCount: number;
  follow: PageFollow;
}) {
  const found = useTextPage(editor, chapterId, follow.map);
  if (pageCount === 0) return null;
  const arrow = "flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-ink hover:bg-paper disabled:pointer-events-none disabled:opacity-35";
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line bg-paper/70 px-3 py-1.5">
      <span className="text-[0.72rem] font-semibold tracking-wide text-muted uppercase">Teks</span>
      <button type="button" className={arrow} aria-label="Teks halaman sebelumnya" disabled={found === null || found <= 1} onClick={() => follow.jump(found! - 1)}>
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <select
        aria-label="Halaman teks"
        value={found ?? ""}
        onChange={(event) => follow.jump(Number(event.target.value))}
        className="h-8 rounded-md border border-line-strong bg-surface px-2 text-[0.78rem] text-ink"
      >
        {found === null ? <option value="" disabled>Hal. —</option> : null}
        {Array.from({ length: pageCount }, (_, index) => (
          <option key={index} value={index + 1}>Hal. {index + 1}</option>
        ))}
      </select>
      <button type="button" className={arrow} aria-label="Teks halaman berikutnya" disabled={found === null || found >= pageCount} onClick={() => follow.jump(found! + 1)}>
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
      {follow.missing ? <span role="status" className="text-[0.72rem] text-muted">Teks halaman itu tidak ditemukan</span> : null}
    </div>
  );
}

/** The chapter's footnotes, numbered in reading order; edits go straight into the shared manuscript. */
export function NotesPanel({ editor }: { editor: Editor }) {
  const notes = useEditorState({
    editor,
    selector: ({ editor: instance }) => {
      const found: { pos: number; text: string }[] = [];
      instance.state.doc.descendants((node, pos) => {
        if (node.type.name === "footnote") found.push({ pos, text: String(node.attrs.text) });
      });
      return found;
    },
  });
  if (notes.length === 0) return null;

  const show = (pos: number) => {
    const element = editor.view.nodeDOM(pos);
    if (element instanceof Element) element.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <details open className="shrink-0 border-t border-line bg-paper/70">
      <summary className="cursor-pointer px-4 py-1.5 text-[0.76rem] font-medium text-ink">Catatan kaki ({notes.length})</summary>
      <ol className="max-h-52 space-y-1.5 overflow-y-auto px-4 pb-3">
        {notes.map((note, index) => (
          <li key={index} className="flex items-start gap-2">
            <button type="button" title="Lihat di naskah" onClick={() => show(note.pos)} className="mt-1 w-6 shrink-0 text-right font-mono text-[0.76rem] text-accent-dark hover:underline">
              {index + 1}
            </button>
            <textarea
              aria-label={`Isi catatan ${index + 1}`}
              rows={2}
              autoFocus={note.text === ""}
              readOnly={!editor.isEditable}
              value={note.text}
              placeholder="Tulis isi catatan…"
              onChange={(event) =>
                editor.commands.command(({ tr }) => {
                  tr.setNodeMarkup(note.pos, undefined, { text: event.target.value.replace(/\n/g, " ") });
                  return true;
                })
              }
              className="min-w-0 flex-1 resize-y rounded-md border border-line bg-surface px-2 py-1 text-[0.8rem] text-ink focus:border-accent focus:outline-none"
            />
            {editor.isEditable ? (
              <button type="button" aria-label={`Hapus catatan ${index + 1}`} title="Hapus catatan" onClick={() => editor.commands.deleteRange({ from: note.pos, to: note.pos + 1 })} className="mt-1 text-muted hover:text-red-700">
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}
