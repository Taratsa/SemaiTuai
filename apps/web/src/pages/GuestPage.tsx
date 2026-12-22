import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { jsonToMarkdown, markdownToJson, SourcePage, Footnote } from "@semai-tuai/editor-schema";
import type { GuestBook, GuestChapter, SubmissionStatus } from "@semai-tuai/shared";
import { TableKit } from "@tiptap/extension-table";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "../components/Brand";
import { PublicNav } from "../components/PublicNav";
import { Button } from "../components/Button";
import { createAssetImage, EditorToolbar, NotesPanel, PageBar } from "../components/editor-parts";
import { ScanPane } from "../components/ScanPane";
import { SkipLink } from "../components/SkipLink";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { usePageFollow, useScrollToTarget, type PageFollow } from "../lib/follow-page";
import { apiFetch } from "../lib/api";
import { useDocumentTitle } from "../lib/use-document-title";
import { cn, readErrorMessage } from "../lib/utils";

const INPUT = "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none";

/** The guest's unsent work, kept in this browser so a reload does not lose it. */
interface Draft {
  baseRevisionId: string;
  markdown: string;
}

function readDraft(key: string): Draft | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (typeof value !== "object" || value === null || !("markdown" in value) || !("baseRevisionId" in value)) return null;
    const { markdown, baseRevisionId } = value;
    return typeof markdown === "string" && typeof baseRevisionId === "string" ? { markdown, baseRevisionId } : null;
  } catch {
    return null;
  }
}

function GuestEditor({ token, chapterId, member, start, draftKey, activePage, pageCount, follow }: {
  token: string;
  /** "" proposes a new chapter. */
  chapterId: string;
  member: boolean;
  start: Draft;
  draftKey: string;
  activePage: number;
  pageCount: number;
  follow: PageFollow;
}) {
  const [name, setName] = useState(() => localStorage.getItem("semai-tuai.guestName") ?? "");
  const [note, setNote] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const editor = useEditor({
    extensions: [
      StarterKit,
      createAssetImage((assetId) => `/api/guest/${token}/assets/${assetId}`).configure({ allowBase64: false, inline: false }),
      TableKit.configure({ table: { resizable: false } }),
      SourcePage,
      Footnote,
    ],
    content: markdownToJson(start.markdown),
    editorProps: { attributes: { class: "tb-editor-content", "aria-label": "Usulan bab Anda" } },
    onUpdate: ({ editor: instance }) => {
      const draft: Draft = { baseRevisionId: start.baseRevisionId, markdown: jsonToMarkdown(instance.getJSON()) };
      localStorage.setItem(draftKey, JSON.stringify(draft));
      setSentId(null);
    },
  }, []);

  const status = useQuery({
    queryKey: ["guest-submission", token, sentId],
    enabled: sentId !== null,
    queryFn: () =>
      apiFetch<{ status: SubmissionStatus; reviewNote: string }>(`/api/guest/${token}/submissions/${sentId}`),
    refetchInterval: (query) => (query.state.data?.status === "pending" ? 5000 : false),
  });

  useScrollToTarget(editor, chapterId, follow);

  if (!editor) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    setBusy(true);
    try {
      const result = await apiFetch<{ id: string }>(`/api/guest/${token}/submissions`, {
        method: "POST",
        json: {
          chapterId: chapterId || undefined,
          baseRevisionId: chapterId ? start.baseRevisionId : undefined,
          newTitle,
          guestName: name,
          note,
          markdown: jsonToMarkdown(editor.getJSON()),
        },
      });
      localStorage.setItem("semai-tuai.guestName", name);
      localStorage.removeItem(draftKey);
      setSentId(result.id);
      toast.success("Dikirim untuk ditinjau. Buku baru berubah setelah editor menyetujuinya.");
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <EditorToolbar editor={editor} />
      <PageBar editor={editor} chapterId={chapterId} activePage={activePage} pageCount={pageCount} follow={follow} />
      <div className="tb-editor-scroll">
        <EditorContent editor={editor} />
      </div>
      <NotesPanel editor={editor} />
      {status.data ? (
        <div role="status" className="border-t border-line bg-paper px-4 py-2 text-[0.8rem] text-ink">
          {status.data.status === "pending" && "Menunggu editor meninjau perubahan Anda."}
          {status.data.status === "approved" && "Disetujui. Perubahan Anda kini ada di buku."}
          {status.data.status === "rejected" && `Ditolak. ${status.data.reviewNote}`}
        </div>
      ) : null}
      <form onSubmit={submit} className="flex flex-wrap gap-2 border-t border-line bg-surface px-4 py-2.5">
        {chapterId ? null : (
          <input required aria-label="Judul bab baru" placeholder="Judul bab baru" maxLength={200} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} className={cn(INPUT, "w-48")} />
        )}
        {member ? null : (
          <input required aria-label="Nama Anda" placeholder="Nama Anda (dicantumkan)" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} className={cn(INPUT, "w-48")} />
        )}
        <input aria-label="Catatan untuk peninjau" placeholder="Catatan untuk peninjau (opsional)" maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} className={cn(INPUT, "min-w-40 flex-1")} />
        <Button type="submit" size="sm" disabled={busy || sentId !== null}>
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Kirim untuk ditinjau
        </Button>
      </form>
    </>
  );
}

function GuestManuscript({ token, member, chapterId, activePage, pageCount, follow }: {
  token: string;
  chapterId: string;
  member: boolean;
  activePage: number;
  pageCount: number;
  follow: PageFollow;
}) {
  const draftKey = `semai-tuai.guestDraft.${token}.${chapterId || "baru"}`;
  const [version, setVersion] = useState(0);
  const chapter = useQuery({
    queryKey: ["guest-chapter", token, chapterId, version],
    queryFn: async () => {
      const latest: GuestChapter = chapterId
        ? await apiFetch<GuestChapter>(`/api/guest/${token}/chapters/${chapterId}`)
        : { baseRevisionId: "", markdown: "" };
      const draft = readDraft(draftKey);
      return { latest, start: draft ?? latest, restored: draft !== null };
    },
    staleTime: Infinity,
    gcTime: 0,
  });

  if (chapter.isError) return <p role="alert" className="p-6 text-sm text-red-800">{readErrorMessage(chapter.error)}</p>;
  if (!chapter.data) {
    return (
      <div role="status" className="m-auto flex items-center justify-center">
        <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
        <span className="sr-only">Memuat bab…</span>
      </div>
    );
  }
  return (
    <>
      {chapter.data.restored ? (
        <div className="flex items-center justify-between gap-2 border-b border-amber/25 bg-amber-soft px-4 py-1.5 text-[0.76rem] text-ink">
          <span>Menampilkan draf Anda yang belum dikirim.</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              localStorage.removeItem(draftKey);
              setVersion((value) => value + 1);
            }}
          >
            Buang dan muat versi terbaru
          </Button>
        </div>
      ) : null}
      <GuestEditor key={version} token={token} member={member} chapterId={chapterId} start={chapter.data.start} draftKey={draftKey} activePage={activePage} pageCount={pageCount} follow={follow} />
    </>
  );
}

export function GuestPage() {
  useDocumentTitle("Penyuntingan tamu — semai-tuai");
  const { token } = useParams({ from: "/guest/$token" });
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [chapterId, setChapterId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState(1);
  const book = useQuery({ queryKey: ["guest-book", token], queryFn: () => apiFetch<GuestBook>(`/api/guest/${token}`) });

  const follow = usePageFollow(`/api/guest/${token}/page-map`, activePage, setActivePage, setChapterId);

  if (book.isError) {
    return (
      <div className="paper-grain flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
        <BrandMark className="h-12 w-12" />
        <p role="alert" className="text-sm text-ink-soft">{readErrorMessage(book.error)}</p>
      </div>
    );
  }
  if (!book.data) {
    return (
      <div role="status" className="flex h-dvh items-center justify-center">
        <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" />
        <span className="sr-only">Memuat buku…</span>
      </div>
    );
  }

  const selected = chapterId ?? book.data.chapters[0]?.id ?? "";
  return (
    <div className="paper-grain flex h-dvh flex-col overflow-hidden">
      <SkipLink />
      <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2">
        <BrandMark className="h-8 w-8" />
        <div className="min-w-0">
          <div className="rule-label">Penyuntingan tamu · perlu persetujuan editor</div>
          <h1 className="truncate font-display text-[1.16rem] font-semibold text-ink">{book.data.title}</h1>
        </div>
        <PublicNav compact className="ml-auto" />
      </header>
      <main id="main-content" tabIndex={-1} className={cn("grid min-h-0 flex-1", isDesktop ? "grid-cols-2" : "grid-rows-2")}>
        <div className="min-h-0 overflow-hidden border-line lg:border-r">
          {book.data.sourceFile ? (
            <ScanPane
              pageUrl={(page, variant) => `/api/guest/${token}/pages/${page}/${variant}`}
              sourceFile={book.data.sourceFile}
              pages={book.data.pages}
              activePage={activePage}
              onActivePageChange={setActivePage}
              canEdit={false}
              onUpload={async () => {}}
              uploading={false}
              uploadProgress={null}
              uploadError={null}
              cropMode={false}
              onToggleCrop={() => {}}
              onCrop={async () => {}}
              cropping={false}
              cropError={null}
            />
          ) : (
            <p className="p-6 text-center text-sm text-muted">Buku ini belum memiliki pindaian.</p>
          )}
        </div>
        <div className="flex min-h-0 flex-col bg-surface">
          <div className="border-b border-line px-4 py-2">
        <select aria-label="Bab" value={selected ?? ""} onChange={(event) => setChapterId(event.target.value)} className={cn(INPUT, "w-full max-w-xs")}>
              {book.data.chapters.map((chapter) => (
                <option key={chapter.id} value={chapter.id}>{chapter.title}</option>
              ))}
            <option value="">+ Usulkan bab baru</option>
            </select>
          </div>
          {<GuestManuscript key={selected} token={token} member={book.data.member} chapterId={selected} activePage={activePage} pageCount={book.data.pages.length} follow={follow} />}
        </div>
      </main>
    </div>
  );
}
