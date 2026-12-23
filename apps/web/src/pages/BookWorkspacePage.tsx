import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type {
  AssetInfo,
  ChapterSummary,
  CropFigureInput,
  CropFigureResponse,
} from "@semai-tuai/shared";
import { formatBytes } from "@semai-tuai/shared";
import { canEditBook, canRunOcr, ROLE_LABELS, toRole } from "@semai-tuai/shared/permissions";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenCheck,
  LoaderCircle,
  Plus,
  ScanLine,
  Trash2,
  History,
  ScanText,
  PenLine,
  UserCheck,
  Users,
} from "lucide-react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { toast } from "sonner";
import { PublicNav } from "../components/PublicNav";
import { BrandMark } from "../components/Brand";
import { Button } from "../components/Button";
import { BookDetailsDialog } from "../components/BookDetailsDialog";
import { BuildsDialog } from "../components/BuildsDialog";
import { EditorPane } from "../components/EditorPane";
import { GuestsDialog, submissionsQuery } from "../components/GuestsDialog";
import { Modal } from "../components/Modal";
import { ScanPane } from "../components/ScanPane";
import { SkipLink } from "../components/SkipLink";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { HistoryDialog } from "../components/HistoryDialog";
import { OcrDialog } from "../components/OcrDialog";
import { usePageFollow } from "../lib/follow-page";
import { apiFetch, uploadSourcePdf } from "../lib/api";
import { pageImageUrl } from "@semai-tuai/shared";
import { authClient } from "../lib/auth-client";
import { useBook } from "../lib/queries";
import { useDocumentTitle } from "../lib/use-document-title";
import { cn, colorForUser, initials, languageLabel, readErrorMessage } from "../lib/utils";

const SOURCE_STATUS_LABELS = {
  uploaded: "terunggah",
  processing: "sedang diproses",
  ready: "siap",
  failed: "gagal",
} as const;

function WorkspaceLoading({ label = "Membuka buku" }: { label?: string }) {
  return (
    <div role="status" className="paper-grain flex h-dvh items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <BrandMark className="h-12 w-12 animate-pulse" />
        <span className="rule-label">{label}…</span>
      </div>
    </div>
  );
}

function AddChapterModal({
  open,
  onClose,
  bookId,
  suggestedTitle,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  suggestedTitle: string;
  onCreated: (chapter: ChapterSummary) => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle("");
      setError(null);
    }
  }, [open]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<{ chapter: ChapterSummary }>(`/api/books/${bookId}/chapters`, {
        method: "POST",
        json: { title: title.trim() || undefined },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["book", bookId] }),
        queryClient.invalidateQueries({ queryKey: ["builds", bookId] }),
      ]);
      onCreated(result.chapter);
      toast.success(`“${result.chapter.title}” ditambahkan.`);
      onClose();
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} kicker="Naskah" title="Tambah bab" size="sm">
      <form onSubmit={onSubmit} className="space-y-4 p-6">
        <label className="block">
          <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Judul bab</span>
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={suggestedTitle}
            maxLength={200}
            className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          />
        </label>
        <p className="text-[0.78rem] leading-relaxed text-muted">
          Bab dibuka dengan judul ini sebagai judul tingkat satu. Semua editor dapat menyuntingnya
          secara langsung setelah halamannya dibuka.
        </p>
        {error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.8rem] text-red-800">
            {error}
          </div>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {busy ? "Menambahkan…" : "Tambah bab"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function WorkspaceError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} className="paper-grain flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <BrandMark className="h-12 w-12" />
      <h1 className="font-display text-[2rem] font-medium tracking-tight text-ink">Buku ini tidak dapat dibuka.</h1>
      <p className="max-w-[28rem] text-[0.88rem] text-ink-soft">{message}</p>
      <div className="flex gap-2">
        <Link
          to="/"
          className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-paper"
        >
          Kembali ke daftar buku
        </Link>
        <Button onClick={onRetry}>Coba lagi</Button>
      </div>
    </main>
  );
}

export function BookWorkspacePage() {
  const { bookId } = useParams({ from: "/books/$bookId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user ?? null;
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const bookQuery = useBook(bookId);

  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState(1);
  const [mobileTab, setMobileTab] = useState<"scan" | "editor">("scan");
  const [buildsOpen, setBuildsOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [figureSlot, setFigureSlot] = useState<HTMLDivElement | null>(null);
  const [addChapterOpen, setAddChapterOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [cropMode, setCropMode] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const [pendingFigure, setPendingFigure] = useState<AssetInfo | null>(null);

  useEffect(() => {
    if (!sessionPending && !user) {
      void navigate({ to: "/login", search: { next: `/books/${bookId}` } });
    }
  }, [sessionPending, user, navigate, bookId]);

  useEffect(() => {
    setActiveChapterId(null);
    setActivePage(1);
    setMobileTab("scan");
    setCropMode(false);
    setCropError(null);
    setPendingFigure(null);
    setUploadError(null);
    setBuildsOpen(false);
  }, [bookId]);

  const follow = usePageFollow(`/api/books/${bookId}/page-map`, setActiveChapterId);
  const book = bookQuery.data ?? null;
  useDocumentTitle(book ? `${book.title} — semai-tuai` : "Buku — semai-tuai");
  const chapters = useMemo(
    () => (book ? [...book.chapters].sort((a, b) => a.position - b.position) : []),
    [book],
  );

  useEffect(() => {
    if (chapters.length === 0) return;
    if (!activeChapterId || !chapters.some((chapter) => chapter.id === activeChapterId)) {
      setActiveChapterId(chapters[0]?.id ?? null);
    }
  }, [chapters, activeChapterId]);

  const pageCount = book?.pages.length ?? 0;
  useEffect(() => {
    if (pageCount > 0 && activePage > pageCount) setActivePage(pageCount);
  }, [pageCount, activePage]);

  const activeChapter = chapters.find((chapter) => chapter.id === activeChapterId) ?? chapters[0] ?? null;
  const role = toRole(book?.role);
  const canEdit = canEditBook(role);
  const submissions = useQuery(submissionsQuery(bookId, canEdit));
  const pendingReviews = submissions.data?.submissions.filter((item) => item.status === "pending").length ?? 0;
  const latestBuild = book?.latestBuild ?? null;
  const buildActive = latestBuild?.status === "queued" || latestBuild?.status === "running";

  const handleUpload = useCallback(
    async (file: File, report: (fraction: number) => void) => {
      if (!canEdit) return;
      if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
        setUploadError("Berkas itu bukan PDF. Pilih PDF hasil pindaian yang ingin Anda jadikan EPUB.");
        return;
      }
      setUploadError(null);
      setUploading(true);
      setUploadProgress(0);
      try {
        await uploadSourcePdf(bookId, file, (fraction) => {
          setUploadProgress(fraction);
          report(fraction);
        });
        setActivePage(1);
        setCropMode(false);
        toast.success("Pindaian diunggah. Gambar halaman sedang dibuat.");
        await queryClient.invalidateQueries({ queryKey: ["book", bookId] });
      } catch (cause) {
        setUploadError(readErrorMessage(cause));
      } finally {
        setUploading(false);
        setUploadProgress(null);
      }
    },
    [bookId, canEdit, queryClient],
  );

  const handleCrop = useCallback(
    async (input: CropFigureInput) => {
      if (!canEdit) return;
      setCropping(true);
      setCropError(null);
      try {
        const result = await apiFetch<CropFigureResponse>(`/api/books/${bookId}/assets/crop`, {
          method: "POST",
          json: input,
        });
        setPendingFigure(result.asset);
        setCropMode(false);
        if (!isDesktop) setMobileTab("editor");
        toast.success("Gambar diambil dari pindaian dan ditempatkan di naskah.");
      } catch (cause) {
        setCropError(readErrorMessage(cause));
      } finally {
        setCropping(false);
      }
    },
    [bookId, canEdit, isDesktop],
  );

  const handleFigureInserted = useCallback(() => setPendingFigure(null), []);

  const totalPagesNow = pageCount;
  const handleJumpToPage = useCallback(
    (page: number) => {
      setActivePage(Math.min(Math.max(1, page), totalPagesNow > 0 ? totalPagesNow : 1));
      if (!isDesktop) setMobileTab("scan");
    },
    [isDesktop, totalPagesNow],
  );

  const handleToggleCrop = useCallback(() => {
    setCropError(null);
    setCropMode((current) => !current);
  }, []);

  async function deleteChapter(chapter: { id: string; title: string }) {
    if (!window.confirm(`Hapus bab "${chapter.title}" beserta seluruh riwayatnya? Tindakan ini tidak dapat dibatalkan.`)) return;
    try {
      await apiFetch(`/api/chapters/${chapter.id}`, { method: "DELETE" });
      toast.success("Bab dihapus.");
      await queryClient.invalidateQueries({ queryKey: ["book", bookId] });
      await queryClient.invalidateQueries({ queryKey: ["page-map"] });
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

  async function decideBook(approve: boolean) {
    if (!approve && !window.confirm("Tolak dan hapus buku usulan ini beserta isinya?")) return;
    try {
      await apiFetch(approve ? `/api/books/${bookId}/approve` : `/api/books/${bookId}`, { method: approve ? "POST" : "DELETE" });
      toast.success(approve ? "Buku disetujui." : "Buku ditolak dan dihapus.");
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      if (approve) await queryClient.invalidateQueries({ queryKey: ["book", bookId] });
      else void navigate({ to: "/" });
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

  if (sessionPending || !user) return <WorkspaceLoading />;
  if (bookQuery.isPending) return <WorkspaceLoading />;
  if (bookQuery.isError) {
    return <WorkspaceError message={readErrorMessage(bookQuery.error)} onRetry={() => void bookQuery.refetch()} />;
  }
  if (!book) {
    return <WorkspaceError message="Buku ini mungkin sudah dihapus, atau Anda tidak memiliki akses ke buku ini." onRetry={() => void bookQuery.refetch()} />;
  }

  const chapterIssues = book.chapters.filter((chapter) => chapter.materializationError);
  const suggestedChapterTitle = `Bab ${book.chapterCount + 1}`;
  const roleLabel = ROLE_LABELS[role];

  // On desktop the chapter's images are listed under the scan, where they are cut from.
  const scanPane = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <ScanPane
          pageUrl={(page, variant) => pageImageUrl(bookId, page, variant)}
          sourceHref={`/api/books/${bookId}/source`}
          sourceFile={book.sourceFile}
          pages={book.pages}
          activePage={activePage}
          onActivePageChange={setActivePage}
          canEdit={canEdit || book.status === "pending"}
          onUpload={handleUpload}
          uploading={uploading}
          uploadProgress={uploadProgress}
          uploadError={uploadError}
          cropMode={cropMode}
          onToggleCrop={handleToggleCrop}
          onCrop={handleCrop}
          cropping={cropping}
          cropError={cropError}
        />
      </div>
      {isDesktop ? <div ref={setFigureSlot} className="shrink-0" /> : null}
    </div>
  );

  const chapterPicker = (
    <div className="flex min-w-0 items-center gap-1">
      <label className="relative flex min-w-0 items-center">
        <select
          aria-label="Bab aktif"
          value={activeChapter?.id ?? ""}
          onChange={(event) => setActiveChapterId(event.target.value)}
          disabled={chapters.length === 0}
          className="h-8 max-w-[9.5rem] truncate rounded-lg border border-line bg-paper pr-7 pl-2.5 text-[0.78rem] font-medium text-ink-soft transition-colors hover:border-line-strong focus:border-accent focus:outline-none sm:max-w-[13rem]"
        >
          {chapters.map((chapter) => (
            <option key={chapter.id} value={chapter.id}>
              {chapter.title}
            </option>
          ))}
        </select>
      </label>
      {activeChapter ? (
        <Button variant="ghost" size="sm" title="Riwayat, perbedaan, dan pemulihan versi bab ini" onClick={() => setHistoryOpen(true)} className="shrink-0">
          <History className="h-4 w-4" />
          <span className="sr-only md:not-sr-only">Riwayat</span>
        </Button>
      ) : null}
      {canEdit ? (
        <Button
          variant="ghost"
          size="icon"
          aria-label="Tambah bab"
          title="Tambah bab"
          onClick={() => setAddChapterOpen(true)}
          className="shrink-0"
        >
          <Plus className="h-4 w-4" />
        </Button>
      ) : null}
      {canEdit && activeChapter ? (
        <Button variant="ghost" size="icon" aria-label="Hapus bab" title="Hapus bab ini" onClick={() => void deleteChapter(activeChapter)} className="shrink-0 hover:text-red-700">
          <Trash2 className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );

  const editorPane = activeChapter ? (
    <EditorPane
      chapters={chapters}
      activeChapterId={activeChapter.id}
      onActiveChapterChange={setActiveChapterId}
      chapterPicker={chapterPicker}
      canAddImages={canEdit}
      user={{ id: user.id, name: user.name }}
      activePage={activePage}
      pageCount={pageCount}
      follow={follow}
      onJumpToPage={handleJumpToPage}
      pendingFigure={pendingFigure}
      onFigureInserted={handleFigureInserted}
      figureSlot={figureSlot}
      onFigureAdded={setPendingFigure}
      language={book.language}
    />
  ) : (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-surface px-8 text-center">
      <PenLine className="h-6 w-6 text-muted" />
      <h2 className="font-display text-[1.6rem] font-medium text-ink">Belum ada bab</h2>
      <p className="max-w-xs text-[0.84rem] text-muted">Tambahkan bab pertama untuk memulai naskah.</p>
      {canEdit ? (
        <Button size="sm" onClick={() => setAddChapterOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Tambah bab
        </Button>
      ) : null}
    </div>
  );

  return (
    <div className="paper-grain flex h-dvh flex-col overflow-hidden">
      <SkipLink />
      <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface px-2.5 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <Link
            to="/"
            aria-label="Kembali ke daftar buku"
            title="Kembali ke daftar buku"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-paper hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <BrandMark className="hidden h-8 w-8 shrink-0 sm:block" />
          <div className="min-w-0">
            <div className="rule-label hidden truncate md:block">
              {languageLabel(book.language)}
            </div>
            <h1 className="sr-only md:not-sr-only md:max-w-[14rem] md:truncate md:font-display md:text-[1.16rem] md:leading-tight md:font-semibold md:tracking-tight md:text-ink lg:max-w-[18rem]">
              {book.title}
            </h1>
          </div>
          {canEdit ? (
            <button
              type="button"
              onClick={() => setDetailsOpen(true)}
              aria-label="Ubah detail buku"
              title="Ubah detail buku"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-soft transition-colors hover:bg-paper hover:text-ink"
            >
              <PenLine className="h-4 w-4" />
            </button>
          ) : null}
          {detailsOpen ? <BookDetailsDialog book={book} onClose={() => setDetailsOpen(false)} /> : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <PublicNav compact className="hidden md:flex" />
          {canEdit ? (
            <Button variant="ghost" size="sm" onClick={() => setGuestsOpen(true)} title="Penyuntingan tamu">
              <UserCheck className="h-4 w-4" />
              <span className="sr-only md:not-sr-only">Tamu</span>
              {pendingReviews > 0 ? (
                <span className="rounded-full bg-accent px-1.5 text-[0.65rem] text-surface">{pendingReviews}</span>
              ) : null}
            </Button>
          ) : null}
          {!canEdit ? (
            <Link to="/guest/$token" params={{ token: `member-${bookId}` }} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-soft px-3 text-[0.8rem] font-medium text-accent-dark">
              <PenLine className="h-4 w-4" /> Usulkan bab baru
            </Link>
          ) : null}
          {canRunOcr(role) && book.sourceFile ? (
            <Button variant="ghost" size="sm" onClick={() => setOcrOpen(true)} title="Jalankan OCR">
              <ScanText className="h-4 w-4" />
              <span className="sr-only md:not-sr-only">OCR</span>
            </Button>
          ) : null}
          <Button
            variant={buildActive ? "outline" : "primary"}
            size="sm"
            onClick={() => setBuildsOpen(true)}
            title="Detail buku dan pembuatan EPUB"
          >
            {buildActive ? (
              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <BookOpenCheck className="h-3.5 w-3.5" />
            )}
            <span>{buildActive ? "Membuat…" : "Buat EPUB"}</span>
          </Button>
          <span
            className="ml-0.5 hidden h-8 w-8 items-center justify-center rounded-full text-[0.7rem] font-semibold text-surface sm:flex"
            style={{ backgroundColor: colorForUser(user.id) }}
            title={`${user.name} · ${roleLabel}`}
          >
            {initials(user.name)}
          </span>
        </div>
      </header>

      {book.status === "pending" ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber/25 bg-amber-soft px-4 py-2 text-[0.8rem] text-ink">
          <span className="mr-auto">Buku usulan ini menunggu persetujuan editor.</span>
          {canEdit ? (
            <>
              <Button size="sm" onClick={() => void decideBook(true)}>Setujui buku</Button>
              <Button size="sm" variant="outline" onClick={() => void decideBook(false)}>Tolak dan hapus</Button>
            </>
          ) : null}
        </div>
      ) : null}

      {chapterIssues.length > 0 ? (
        <div className="flex items-center gap-2 border-b border-amber/25 bg-amber-soft px-4 py-2 text-[0.78rem] leading-relaxed text-amber/95">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {chapterIssues.map((chapter) => chapter.title).join(", ")} gagal diubah ke Markdown pada penyimpanan
            terakhir. Pembuatan EPUB memakai revisi valid terakhir sampai penyimpanan berikutnya berhasil.
          </span>
        </div>
      ) : null}

      <main id="main-content" tabIndex={-1} className="min-h-0 flex-1">
        {isDesktop ? (
          <Group orientation="horizontal" id="workspace-split" className="h-full">
            <Panel id="scan" defaultSize="46%" minSize="26%" className="h-full min-h-0 overflow-hidden">
              {scanPane}
            </Panel>
            <Separator aria-label="Ubah lebar panel pindaian dan naskah" className="flex w-1.5 shrink-0 cursor-col-resize items-center justify-center bg-line transition-colors hover:bg-accent/45">
              <span className="block h-9 w-[3px] rounded-full bg-line-strong/80" />
            </Separator>
            <Panel id="manuscript" defaultSize="54%" minSize="32%" className="h-full min-h-0 overflow-hidden">
              {editorPane}
            </Panel>
          </Group>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <div role="group" aria-label="Tampilan buku" className="grid shrink-0 grid-cols-2 gap-1 border-b border-line bg-paper/80 p-1.5">
              <button
                type="button"
                aria-pressed={mobileTab === "scan"}
                onClick={() => setMobileTab("scan")}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-2 rounded-lg text-[0.8rem] font-medium transition-colors",
                  mobileTab === "scan" ? "bg-ink text-surface shadow-sm" : "text-ink-soft hover:bg-surface",
                )}
              >
                <ScanLine className="h-3.5 w-3.5" aria-hidden="true" />
                Pindaian
              </button>
              <button
                type="button"
                aria-pressed={mobileTab === "editor"}
                onClick={() => setMobileTab("editor")}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-2 rounded-lg text-[0.8rem] font-medium transition-colors",
                  mobileTab === "editor" ? "bg-ink text-surface shadow-sm" : "text-ink-soft hover:bg-surface",
                )}
              >
                <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                Naskah
              </button>
            </div>
            <div className="min-h-0 flex-1">{mobileTab === "scan" ? scanPane : editorPane}</div>
          </div>
        )}
      </main>

      {book.sourceFile ? (
        <div className="sr-only" aria-live="polite">
          Berkas sumber {book.sourceFile.originalName}, {formatBytes(book.sourceFile.byteSize)}, {SOURCE_STATUS_LABELS[book.sourceFile.status]}.
          {book.sourceFile.pageCount > 0 ? ` ${book.sourceFile.pageCount} halaman.` : ""}
        </div>
      ) : null}

      <BuildsDialog open={buildsOpen} onClose={() => setBuildsOpen(false)} book={book} />
      {canEdit ? <GuestsDialog open={guestsOpen} onClose={() => setGuestsOpen(false)} bookId={bookId} publicContrib={book.publicContrib} publicListed={book.publicListed} completed={book.completed} /> : null}
      {canRunOcr(role) ? <OcrDialog open={ocrOpen} onClose={() => setOcrOpen(false)} book={book} /> : null}
      {activeChapter ? (
        <HistoryDialog open={historyOpen} onClose={() => setHistoryOpen(false)} bookId={bookId} chapterId={activeChapter.id} title={activeChapter.title} canRestore={canEdit} />
      ) : null}
      <AddChapterModal
        open={addChapterOpen}
        onClose={() => setAddChapterOpen(false)}
        bookId={bookId}
        suggestedTitle={suggestedChapterTitle}
        onCreated={(chapter) => setActiveChapterId(chapter.id)}
      />
    </div>
  );
}

