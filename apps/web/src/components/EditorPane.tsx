import { useQueryClient } from "@tanstack/react-query";
import {
  useLayoutEffect,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type SetStateAction,
} from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { COLLAB_FIELD, SourcePage, Footnote } from "@semai-tuai/editor-schema";
import type { AssetInfo, ChapterSummary } from "@semai-tuai/shared";
import {
  assetContentUrl,
  assetMarkdownSrc,
  docNameForChapter,
} from "@semai-tuai/shared";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { TableKit } from "@tiptap/extension-table";
import {
  EditorContent,
  useEditor,
  type Editor,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { LoaderCircle, RefreshCw, WifiOff } from "lucide-react";
import * as Y from "yjs";
import { apiFetch, collabWebSocketUrl } from "../lib/api";
import { cn, colorForUser } from "../lib/utils";
import { Button } from "./Button";
import { useScrollToTarget, type PageFollow } from "../lib/follow-page";
import { createPortal } from "react-dom";
import { useSaveShortcut, useSaveState } from "../lib/save-state";
import { usePresence } from "../lib/presence";
import { PresenceBadges } from "./PresenceBadges";
import { SaveControl } from "./SaveControl";
import { FiguresPanel } from "./FiguresPanel";
import { createAssetImage, EditorToolbar, NotesPanel, PageBar } from "./editor-parts";
import { Spellcheck, supportsCustomSpellcheck } from "../lib/spellcheck";
import { ManuscriptSearch } from "../lib/manuscript-search";
import { ManuscriptSearchBar } from "./ManuscriptSearchBar";

interface CollabSession {
  ydoc: Y.Doc;
  provider: HocuspocusProvider;
}

function renderCaret(user: Record<string, unknown>): HTMLElement {
  const color = typeof user.color === "string" ? user.color : "#b44622";
  const caret = document.createElement("span");
  caret.classList.add("collaboration-carets__caret");
  caret.style.borderColor = color;
  const label = document.createElement("div");
  label.classList.add("collaboration-carets__label");
  label.style.backgroundColor = color;
  label.textContent = typeof user.name === "string" ? user.name : "Tamu";
  caret.appendChild(label);
  return caret;
}

function selectionRender(user: Record<string, unknown>) {
  const color = typeof user.color === "string" ? user.color : "#b44622";
  return { class: "collaboration-carets__selection", style: `background-color: ${color}33` };
}

function countTextWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function CollabEditor({
  ydoc,
  provider,
  active,
  slots,
  canAddImages,
  user,
  pageCount,
  follow,
  chapterId,
  pendingFigure,
  onFigureInserted,
  figureSlot,
  onFigureAdded,
  bookId,
  language,
  onWordCount,
  onJumpToPage,
  searchOpen,
  onToggleSearch,
  onActiveEditor,
}: {
  searchOpen: boolean;
  onToggleSearch: () => void;
  onActiveEditor: ActiveEditorSetter;
  ydoc: Y.Doc;
  provider: HocuspocusProvider;
  /** Only the active chapter shows the toolbar and receives new images. */
  active: boolean;
  slots: PaneSlots | null;
  canAddImages: boolean;
  user: { id: string; name: string };
  pageCount: number;
  follow: PageFollow;
  chapterId: string;
  pendingFigure: AssetInfo | null;
  onFigureInserted: () => void;
  /** Where the image list goes (under the scan); null puts it under the text. */
  figureSlot: HTMLElement | null;
  onFigureAdded: (asset: AssetInfo) => void;
  bookId: string;
  language: string;
  onWordCount: (count: number) => void;
  onJumpToPage: (page: number) => void;
}) {
  const cursorColor = colorForUser(user.id);
  const customSpellcheck = supportsCustomSpellcheck(language);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        createAssetImage(assetContentUrl).configure({ allowBase64: false, inline: false }),
        TableKit.configure({ table: { resizable: false } }),
        ManuscriptSearch,
        SourcePage,
        Footnote,
        Spellcheck,
        Collaboration.configure({ document: ydoc, field: COLLAB_FIELD }),
        CollaborationCaret.configure({
          provider,
          user: { name: user.name, color: cursorColor },
          render: renderCaret,
          selectionRender,
        }),
      ],
      editorProps: {
        attributes: {
          class: "tb-editor-content",
          spellcheck: customSpellcheck ? "false" : "true",
          lang: language,
          "aria-label": "Naskah bab",
          "aria-multiline": "true",
        },
      },
    },
    [ydoc, provider, user.id, user.name, cursorColor],
  );

  // Report the word count after edits settle: counting and re-rendering on every keystroke is costly on long chapters.
  useEffect(() => {
    if (!editor) return;
    const report = () => onWordCount(countTextWords(editor.getText()));
    report();
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(report, 250);
    };
    editor.on("update", schedule);
    return () => {
      window.clearTimeout(timer);
      editor.off("update", schedule);
    };
  }, [editor, onWordCount]);

  useEffect(() => {
    if (!active || !pendingFigure || !editor) return;
    const page = pendingFigure.sourcePageNumber;
    editor
      .chain()
      .focus()
      .insertContent({
        type: "image",
        attrs: {
          src: assetMarkdownSrc(pendingFigure.id),
          alt: pendingFigure.alt || (page ? `Pindaian dari halaman ${page}` : "Gambar dari pindaian"),
          title: pendingFigure.caption || null,
        },
      })
      .run();
    onFigureInserted();
  }, [active, pendingFigure, editor, onFigureInserted]);

  useScrollToTarget(editor, chapterId, follow);

  useEffect(() => {
    if (!active || !editor) return;
    onActiveEditor({ editor, chapterId });
    return () => onActiveEditor((current) => (current?.editor === editor ? null : current));
  }, [active, editor, chapterId, onActiveEditor]);

  useEffect(() => {
    if (!editor) return;
    const editorProps = editor.options.editorProps;
    if (!editorProps || typeof editorProps.attributes === "function") return;
    editor.setOptions({
      editorProps: {
        ...editorProps,
        attributes: {
          ...editorProps.attributes,
          lang: language,
          spellcheck: supportsCustomSpellcheck(language) ? "false" : "true",
        },
      },
    });
  }, [editor, language]);

  const onSurfaceClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const marker = event.target.closest("[data-source-page]");
    if (!(marker instanceof HTMLElement)) return;
    const page = Number(marker.dataset.page);
    if (Number.isInteger(page) && page > 0) onJumpToPage(page);
  };

  if (!editor) {
    return (
      <div className="flex items-center justify-center py-16">
        <LoaderCircle className="h-5 w-5 animate-spin text-line-strong" />
      </div>
    );
  }

  return (
    <>
      <div onClick={onSurfaceClick}>
        <EditorContent editor={editor} />
      </div>
      {active && slots ? (
        <>
          {createPortal(
            <>
              <EditorToolbar editor={editor} language={language} searchOpen={searchOpen} onToggleSearch={onToggleSearch} />
              <PageBar editor={editor} chapterId={chapterId} pageCount={pageCount} follow={follow} />
            </>,
            slots.toolbar,
          )}
          {createPortal(<NotesPanel editor={editor} />, slots.below)}
          {createPortal(
            <FiguresPanel editor={editor} bookId={bookId} canAdd={canAddImages} onAdded={onFigureAdded} />,
            figureSlot ?? slots.below,
          )}
        </>
      ) : null}
    </>
  );
}

/** A dropped connection usually returns within seconds, so it is only reported after this long. */
const RECONNECT_GRACE_MS = 10_000;

type ActiveEditorSetter = Dispatch<SetStateAction<{ editor: Editor; chapterId: string } | null>>;

/** Where the open chapter puts its controls, around the shared scrolling text. */
interface PaneSlots {
  status: HTMLElement;
  toolbar: HTMLElement;
  below: HTMLElement;
  footer: HTMLElement;
}

interface SharedProps {
  canAddImages: boolean;
  user: { id: string; name: string };
  activePage: number;
  pageCount: number;
  follow: PageFollow;
  onJumpToPage: (page: number) => void;
  pendingFigure: AssetInfo | null;
  onFigureInserted: () => void;
  /** Where the image list goes (under the scan); null puts it under the text. */
  figureSlot: HTMLElement | null;
  onFigureAdded: (asset: AssetInfo) => void;
  language: string;
}

export interface EditorPaneProps extends SharedProps {
  chapters: ChapterSummary[];
  activeChapterId: string;
  onActiveChapterChange: (chapterId: string) => void;
  /** Chapter selector shown as this pane's heading. */
  chapterPicker: ReactNode;
}

/** All chapters in one scroll. Each opens its live session when it comes near the view. */
export function EditorPane({ chapters, activeChapterId, onActiveChapterChange, chapterPicker, ...shared }: EditorPaneProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<HTMLElement | null>(null);
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [below, setBelow] = useState<HTMLElement | null>(null);
  const [footer, setFooter] = useState<HTMLElement | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeEditor, setActiveEditor] = useState<{ editor: Editor; chapterId: string } | null>(null);
  const slots = useMemo(
    () => (status && toolbar && below && footer ? { status, toolbar, below, footer } : null),
    [status, toolbar, below, footer],
  );
  // The chapter the scroll position already shows; any other active chapter was picked elsewhere.
  const inView = useRef<string | null>(null);

  const report = (chapterId: string) => {
    inView.current = chapterId;
    onActiveChapterChange(chapterId);
  };

  useLayoutEffect(() => {
    if (inView.current === activeChapterId) return;
    inView.current = activeChapterId;
    const box = scroller.current;
    const section = box?.querySelector(`[data-chapter="${activeChapterId}"]`);
    if (box && section) box.scrollTop += section.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }, [activeChapterId]);

  const onScroll = () => {
    const box = scroller.current;
    if (!box) return;
    const view = box.getBoundingClientRect();
    // While the chapter holding the cursor (or the search result) is still on screen, the controls stay with it.
    const focused =
      document.activeElement?.closest("[data-chapter]") ?? box.querySelector(".tb-search-current")?.closest("[data-chapter]");
    const rect = focused?.getBoundingClientRect();
    let current = rect && rect.top < view.bottom - 80 && rect.bottom > view.top + 80 ? focused : null;
    if (!current) {
      for (const section of box.querySelectorAll("[data-chapter]")) {
        if (section.getBoundingClientRect().top > view.top + 80) break;
        current = section;
      }
    }
    const id = current?.getAttribute("data-chapter");
    if (id && id !== inView.current) report(id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/90 px-4 py-2.5">
        <div className="min-w-0">
          <div className="rule-label">Naskah</div>
          <div className="mt-1">{chapterPicker}</div>
        </div>
        <div ref={setStatus} className="flex items-center gap-2.5" />
      </div>
      <div ref={setToolbar} />
      <ManuscriptSearchBar
        open={searchOpen}
        onOpenChange={setSearchOpen}
        editor={activeEditor?.editor ?? null}
        chapterId={activeEditor?.chapterId ?? ""}
        activeChapterId={activeChapterId}
        book={chapters[0] && { bookId: chapters[0].bookId, chapterIds: chapters.map((chapter) => chapter.id), onChapterChange: onActiveChapterChange }}
      />
      <div ref={scroller} onScroll={onScroll} className="tb-editor-scroll tb-editor-flow min-h-0 flex-1">
        {chapters.map((chapter) => (
          <ChapterSection
            key={chapter.id}
            {...shared}
            chapter={chapter}
            active={chapter.id === activeChapterId}
            slots={slots}
            onFocus={() => report(chapter.id)}
            searchOpen={searchOpen}
            onToggleSearch={() => setSearchOpen((open) => !open)}
            onActiveEditor={setActiveEditor}
          />
        ))}
      </div>
      <div ref={setBelow} />
      <div ref={setFooter} />
    </div>
  );
}

function ChapterSection({
  chapter,
  active,
  slots,
  onFocus,
  canAddImages,
  user,
  activePage,
  pageCount,
  follow,
  onJumpToPage,
  pendingFigure,
  onFigureInserted,
  figureSlot,
  onFigureAdded,
  language,
  searchOpen,
  onToggleSearch,
  onActiveEditor,
}: SharedProps & {
  chapter: ChapterSummary;
  active: boolean;
  slots: PaneSlots | null;
  onFocus: () => void;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onActiveEditor: ActiveEditorSetter;
}) {
  const queryClient = useQueryClient();
  const element = useRef<HTMLElement>(null);
  const [near, setNear] = useState(active);
  const [session, setSession] = useState<CollabSession | null>(null);
  const [syncReady, setSyncReady] = useState(false);
  const [transportStatus, setTransportStatus] = useState("connecting");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [wordCount, setWordCount] = useState(chapter.wordCount);
  // Once open, a chapter stays open so scrolling back is instant and nothing typed is dropped.
  const open = near || active;

  useEffect(() => {
    if (active) setNear(true);
  }, [active]);

  useEffect(() => {
    const section = element.current;
    const box = section?.parentElement;
    if (!section || !box) return;
    const intersection = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setNear(true);
      },
      { root: box, rootMargin: "600px 0px" },
    );
    intersection.observe(section);
    // A chapter above the view that grows as it loads must not push the text being read.
    let height = section.offsetHeight;
    const resize = new ResizeObserver(() => {
      const next = section.offsetHeight;
      if (section.getBoundingClientRect().top + height <= box.getBoundingClientRect().top + 80) box.scrollTop += next - height;
      height = next;
    });
    resize.observe(section);
    return () => {
      intersection.disconnect();
      resize.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSession(null);
    setSyncReady(false);
    setConnectionError(null);
    setTransportStatus("connecting");

    const ydoc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: collabWebSocketUrl(),
      name: docNameForChapter(chapter.id),
      document: ydoc,
      token: async () => {
        const result = await apiFetch<{ token: string }>("/api/collab/token");
        return result.token;
      },
    });
    provider.setAwarenessField("user", { name: user.name, color: colorForUser(user.id) });

    const onSynced = (payload: { state: boolean }) => {
      if (cancelled) return;
      if (payload.state) setSyncReady(true);
    };
    const onStatus = (payload: { status: unknown }) => {
      if (!cancelled) setTransportStatus(String(payload.status));
    };
    const onAuthFailed = () => {
      if (cancelled) return;
      setConnectionError("Autentikasi kolaborasi gagal.");
      // The chapter may have been deleted; refreshing the list moves on to another one.
      void queryClient.invalidateQueries({ queryKey: ["book", chapter.bookId] });
    };

    // The server closes a single chapter when it was deleted or access changed; refresh the list.
    const onClose = () => {
      if (!cancelled) void queryClient.invalidateQueries({ queryKey: ["book", chapter.bookId] });
    };
    provider.on("close", onClose);
    provider.on("synced", onSynced);
    provider.on("status", onStatus);
    provider.on("authenticationFailed", onAuthFailed);
    if (provider.isSynced) setSyncReady(true);
    setSession({ ydoc, provider });

    return () => {
      cancelled = true;
      provider.off("close", onClose);
      provider.off("synced", onSynced);
      provider.off("status", onStatus);
      provider.off("authenticationFailed", onAuthFailed);
      provider.destroy();
      ydoc.destroy();
    };
  }, [open, chapter.id, user.id, user.name, retryTick]);

  const peers = usePresence({ chapterId: active ? chapter.id : "", name: user.name, color: colorForUser(user.id), page: pageCount > 0 ? activePage : null });

  const saving = useSaveState(session, true);
  useSaveShortcut(() => {
    if (active) saving.save();
  });
  const offline = transportStatus !== "connected";
  const [longOffline, setLongOffline] = useState(false);
  useEffect(() => {
    if (!offline) return setLongOffline(false);
    const timer = window.setTimeout(() => setLongOffline(true), RECONNECT_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [offline]);
  // Unsaved text is reported at once: only the connection badge waits.
  const save = offline && saving.status !== "saved"
    ? { tone: "error" as const, label: "Belum tersimpan: koneksi terputus" }
    : {
        saved: { tone: "ok" as const, label: "Tersimpan" },
        unsaved: { tone: "pending" as const, label: "Belum tersimpan" },
        saving: { tone: "busy" as const, label: "Menyimpan…" },
        failed: { tone: "error" as const, label: "Gagal menyimpan" },
      }[saving.status];

  const status = connectionError
    ? { label: "Koneksi gagal", dot: "bg-red-600", className: "text-red-800 bg-red-50 border-red-200" }
    : !syncReady
      ? { label: "Menghubungkan", dot: "bg-amber animate-pulse", className: "text-amber/90 bg-amber-soft border-amber/20" }
      : longOffline
        ? { label: "Menghubungkan ulang", dot: "bg-amber animate-pulse", className: "text-amber/90 bg-amber-soft border-amber/20" }
        : { label: "Langsung", dot: "bg-moss", className: "text-moss bg-moss-soft border-moss/20" };

  return (
    <section
      ref={element}
      data-chapter={chapter.id}
      aria-label={chapter.title}
      onFocus={onFocus}
      className="min-h-[60%] border-b border-dashed border-line-strong last:min-h-full last:border-b-0"
    >
      {connectionError ? (
        <div className="flex flex-col items-center gap-4 px-8 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-700">
            <WifiOff className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-[1.5rem] font-medium text-ink">Bab bersama tidak dapat dibuka.</h3>
            <p className="mt-2 max-w-sm text-[0.84rem] leading-relaxed text-muted">{connectionError}</p>
          </div>
          <Button variant="outline" onClick={() => setRetryTick((tick) => tick + 1)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Coba lagi
          </Button>
        </div>
      ) : !session || !syncReady ? (
        <div className="flex flex-col items-center gap-4 px-8 py-16 text-center">
          <LoaderCircle className="h-6 w-6 animate-spin text-accent" />
          <div>
            <h3 className="font-display text-[1.45rem] font-medium text-ink">Membuka bab bersama…</h3>
            <p className="mt-1.5 text-[0.82rem] text-muted">{chapter.title}</p>
          </div>
        </div>
      ) : (
        <CollabEditor
          key={chapter.id}
          ydoc={session.ydoc}
          provider={session.provider}
          active={active}
          slots={slots}
          canAddImages={canAddImages}
          user={user}
          pageCount={pageCount}
          follow={follow}
          chapterId={chapter.id}
          pendingFigure={pendingFigure}
          onFigureInserted={onFigureInserted}
          figureSlot={figureSlot}
          onFigureAdded={onFigureAdded}
          bookId={chapter.bookId}
          language={language}
          onWordCount={setWordCount}
          onJumpToPage={onJumpToPage}
          searchOpen={searchOpen}
          onToggleSearch={onToggleSearch}
          onActiveEditor={onActiveEditor}
        />
      )}

      {active && slots
        ? createPortal(
            <>
              <PresenceBadges peers={peers} onJump={onJumpToPage} />
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] font-medium whitespace-nowrap",
                  status.className,
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
                {status.label}
              </span>
            </>,
            slots.status,
          )
        : null}
      {active && slots
        ? createPortal(
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/80 px-4 py-1.5 text-[0.7rem] text-muted">
              <span>{wordCount.toLocaleString("id-ID")} kata</span>
              <span className="hidden lg:inline">Disimpan otomatis · EPUB dibuat dari versi tersimpan</span>
              {syncReady ? <SaveControl {...save} at={saving.savedAt} onSave={saving.save} /> : null}
            </div>,
            slots.footer,
          )
        : null}
    </section>
  );
}
