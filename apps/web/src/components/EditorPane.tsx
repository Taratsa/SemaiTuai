import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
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
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { LoaderCircle, RefreshCw, WifiOff } from "lucide-react";
import * as Y from "yjs";
import { apiFetch, collabWebSocketUrl } from "../lib/api";
import { cn, colorForUser, initials } from "../lib/utils";
import { Button } from "./Button";
import { useScrollToTarget, type PageFollow } from "../lib/follow-page";
import { createAssetImage, EditorToolbar, NotesPanel, PageBar } from "./editor-parts";

interface CollabSession {
  ydoc: Y.Doc;
  provider: HocuspocusProvider;
}

interface PresencePeer {
  clientId: number;
  name: string;
  color: string;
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
  canEdit,
  user,
  activePage,
  pageCount,
  follow,
  chapterId,
  pendingFigure,
  onFigureInserted,
  onWordCount,
  onJumpToPage,
}: {
  ydoc: Y.Doc;
  provider: HocuspocusProvider;
  canEdit: boolean;
  user: { id: string; name: string };
  activePage: number;
  pageCount: number;
  follow: PageFollow;
  chapterId: string;
  pendingFigure: AssetInfo | null;
  onFigureInserted: () => void;
  onWordCount: (count: number) => void;
  onJumpToPage: (page: number) => void;
}) {
  const cursorColor = colorForUser(user.id);

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        createAssetImage(assetContentUrl).configure({ allowBase64: false, inline: false }),
        TableKit.configure({ table: { resizable: false } }),
        SourcePage,
        Footnote,
        Collaboration.configure({ document: ydoc, field: COLLAB_FIELD }),
        CollaborationCaret.configure({
          provider,
          user: { name: user.name, color: cursorColor },
          render: renderCaret,
          selectionRender,
        }),
      ],
      editable: canEdit,
      editorProps: {
        attributes: {
          class: "tb-editor-content",
          spellcheck: "true",
          "aria-label": "Naskah bab",
          "aria-multiline": "true",
        },
      },
      onCreate: ({ editor: instance }) => {
        onWordCount(countTextWords(instance.getText()));
      },
      onUpdate: ({ editor: instance }) => {
        onWordCount(countTextWords(instance.getText()));
      },
    },
    [ydoc, provider, canEdit, user.id, user.name, cursorColor],
  );

  useEffect(() => {
    if (!pendingFigure || !editor) return;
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
  }, [pendingFigure, editor, onFigureInserted]);

  useScrollToTarget(editor, chapterId, follow);

  const onSurfaceClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    const marker = event.target.closest("[data-source-page]");
    if (!(marker instanceof HTMLElement)) return;
    const page = Number(marker.dataset.page);
    if (Number.isInteger(page) && page > 0) onJumpToPage(page);
  };

  if (!editor) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <LoaderCircle className="h-5 w-5 animate-spin text-line-strong" />
      </div>
    );
  }

  return (
    <>
      {canEdit ? (
        <EditorToolbar editor={editor} />
      ) : (
        <div className="border-b border-line bg-paper/70 px-4 py-2 text-center text-[0.76rem] text-muted">
          Naskah hanya-baca. Penyunting mengirim perubahan lewat tombol “Usulkan perubahan”.
        </div>
      )}

      <PageBar editor={editor} chapterId={chapterId} activePage={activePage} pageCount={pageCount} follow={follow} />

      <div className="tb-editor-scroll" onClick={onSurfaceClick}>
        <EditorContent editor={editor} />
      </div>
      <NotesPanel editor={editor} />
    </>
  );
}

export interface EditorPaneProps {
  chapter: ChapterSummary;
  /** Chapter selector shown as this pane's heading. */
  chapterPicker: ReactNode;
  canEdit: boolean;
  user: { id: string; name: string };
  activePage: number;
  pageCount: number;
  follow: PageFollow;
  onJumpToPage: (page: number) => void;
  pendingFigure: AssetInfo | null;
  onFigureInserted: () => void;
}

export function EditorPane({
  chapter,
  chapterPicker,
  canEdit,
  user,
  activePage,
  pageCount,
  follow,
  onJumpToPage,
  pendingFigure,
  onFigureInserted,
}: EditorPaneProps) {
  const [session, setSession] = useState<CollabSession | null>(null);
  const [syncReady, setSyncReady] = useState(false);
  const [transportStatus, setTransportStatus] = useState("connecting");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [wordCount, setWordCount] = useState(chapter.wordCount);
  const [peers, setPeers] = useState<PresencePeer[]>([]);

  const handleWordCount = useCallback((count: number) => setWordCount(count), []);
  const handleFigureInserted = useCallback(() => onFigureInserted(), [onFigureInserted]);

  useEffect(() => {
    setWordCount(chapter.wordCount);
  }, [chapter.id]);

  useEffect(() => {
    let cancelled = false;
    setSession(null);
    setSyncReady(false);
    setConnectionError(null);
    setTransportStatus("connecting");
    setPeers([]);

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
    };

    provider.on("synced", onSynced);
    provider.on("status", onStatus);
    provider.on("authenticationFailed", onAuthFailed);
    if (provider.isSynced) setSyncReady(true);
    setSession({ ydoc, provider });

    return () => {
      cancelled = true;
      provider.off("synced", onSynced);
      provider.off("status", onStatus);
      provider.off("authenticationFailed", onAuthFailed);
      provider.destroy();
      ydoc.destroy();
    };
  }, [chapter.id, user.id, user.name, retryTick]);

  useEffect(() => {
    if (!session) return;
    const awareness = session.provider.awareness;
    if (!awareness) return;
    const update = () => {
      const localId = awareness.clientID;
      const next: PresencePeer[] = [];
      awareness.getStates().forEach((rawState, clientId) => {
        if (clientId === localId) return;
        const userState = rawState.user;
        if (typeof userState !== "object" || userState === null) return;
        const record = userState as Record<string, unknown>;
        if (typeof record.name !== "string" || record.name.length === 0) return;
        next.push({
          clientId,
          name: record.name,
          color: typeof record.color === "string" ? record.color : "#b44622",
        });
      });
      setPeers(next);
    };
    update();
    awareness.on("change", update);
    return () => {
      awareness.off("change", update);
    };
  }, [session]);

  const status = useMemo(() => {
    if (connectionError) {
      return { label: "Koneksi gagal", dot: "bg-red-600", className: "text-red-800 bg-red-50 border-red-200" };
    }
    if (!syncReady) {
      return { label: "Menghubungkan", dot: "bg-amber animate-pulse", className: "text-amber/90 bg-amber-soft border-amber/20" };
    }
    if (transportStatus === "connected") {
      return { label: "Langsung", dot: "bg-moss", className: "text-moss bg-moss-soft border-moss/20" };
    }
    return { label: "Menghubungkan ulang", dot: "bg-amber animate-pulse", className: "text-amber/90 bg-amber-soft border-amber/20" };
  }, [connectionError, syncReady, transportStatus]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/90 px-4 py-2.5">
        <div className="min-w-0">
          <div className="rule-label">Naskah</div>
          <div className="mt-1">{chapterPicker}</div>
        </div>
        <div className="flex items-center gap-2.5">
          {peers.length > 0 ? (
            <div className="flex items-center -space-x-1.5" aria-label="Kolaborator yang hadir">
              {peers.slice(0, 4).map((peer) => (
                <span
                  key={peer.clientId}
                  title={`${peer.name} sedang di sini`}
                  className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface text-[0.58rem] font-semibold text-white"
                  style={{ backgroundColor: peer.color }}
                >
                  {initials(peer.name)}
                </span>
              ))}
              {peers.length > 4 ? (
                <span className="flex h-6 items-center rounded-full border-2 border-surface bg-paper px-1.5 text-[0.6rem] font-medium text-ink-soft">
                  +{peers.length - 4}
                </span>
              ) : null}
            </div>
          ) : null}
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] font-medium whitespace-nowrap",
              status.className,
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
            {status.label}
          </span>
        </div>
      </div>

      {connectionError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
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
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
          <LoaderCircle className="h-6 w-6 animate-spin text-accent" />
          <div>
            <h3 className="font-display text-[1.45rem] font-medium text-ink">Membuka bab bersama…</h3>
            <p className="mt-1.5 text-[0.82rem] text-muted">
              Memuat revisi Markdown terbaru dan bergabung ke sesi langsung.
            </p>
          </div>
          <div className="w-full max-w-sm space-y-2.5 pt-2">
            <div className="h-3 w-2/3 animate-pulse rounded bg-paper-deep" />
            <div className="h-3 w-full animate-pulse rounded bg-paper-deep" />
            <div className="h-3 w-5/6 animate-pulse rounded bg-paper-deep" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-paper-deep" />
          </div>
        </div>
      ) : (
        <CollabEditor
          key={chapter.id}
          ydoc={session.ydoc}
          provider={session.provider}
          canEdit={canEdit}
          user={user}
          activePage={activePage}
          pageCount={pageCount}
          follow={follow}
          chapterId={chapter.id}
          pendingFigure={pendingFigure}
          onFigureInserted={handleFigureInserted}
          onWordCount={handleWordCount}
          onJumpToPage={onJumpToPage}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface/80 px-4 py-1.5 text-[0.7rem] text-muted">
        <span>{wordCount.toLocaleString("id-ID")} kata</span>
        <span className="hidden sm:inline">Tersimpan otomatis ke Markdown utama · EPUB dibuat dari revisi tersimpan</span>
        <span className="font-mono text-[0.64rem] tracking-wide">sinkronisasi dua arah</span>
      </div>
    </div>
  );
}

