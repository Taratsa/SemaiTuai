import { useEffect, useState, type FormEvent, useRef, } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import type { BookSummary, BuildSummary, SourceStatus } from "@semai-tuai/shared";
import { isAccountAdmin } from "@semai-tuai/shared/permissions";
import { LANGUAGE_SUGGESTIONS, MAX_EPUB_BYTES } from "@semai-tuai/shared";
import {
  FileUp,
  ArrowUpRight,
  BookPlus,
  Building2,
  ChevronDown,
  FileText,
  LoaderCircle,
  LogOut,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { PublicNav } from "../components/PublicNav";
import { AccountContact } from "../components/Contact";
import { Brand, BrandMark } from "../components/Brand";
import { Button } from "../components/Button";
import { Modal } from "../components/Modal";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { useBooks } from "../lib/queries";
import {
  cn,
  colorForUser,
  formatRelativeTime,
  initials,
  languageLabel,
  readErrorMessage,
  slugifyWorkspace,
} from "../lib/utils";
import { useWorkspaces } from "../hooks/useWorkspaces";

const SPINES = ["#b44622", "#3c5a48", "#b57d22", "#2f5d8a", "#8a4f9e", "#a33a55"];

function spineColor(id: string): string {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 33 + id.charCodeAt(index)) >>> 0;
  return SPINES[hash % SPINES.length] ?? SPINES[0]!;
}

function statusFor(book: BookSummary): { label: string; tone: string; dot: string } {
  const build: BuildSummary | null = book.latestBuild;
  const source: SourceStatus | null = book.sourceStatus;
  if (build?.status === "succeeded") {
    return { label: "EPUB siap", tone: "bg-moss-soft text-moss border-moss/15", dot: "bg-moss" };
  }
  if (build?.status === "queued" || build?.status === "running") {
    return { label: "Membuat EPUB", tone: "bg-amber-soft text-amber/90 border-amber/20", dot: "bg-amber" };
  }
  if (build?.status === "failed") {
    return { label: "Pembuatan gagal", tone: "bg-red-50 text-red-800 border-red-200", dot: "bg-red-600" };
  }
  if (source === "processing" || source === "uploaded") {
    return { label: "Memproses pindaian", tone: "bg-amber-soft text-amber/90 border-amber/20", dot: "bg-amber" };
  }
  if (source === "failed") {
    return { label: "Pindaian gagal", tone: "bg-red-50 text-red-800 border-red-200", dot: "bg-red-600" };
  }
  if (source === "ready") {
    return { label: "Pindaian siap", tone: "bg-paper text-ink-soft border-line", dot: "bg-ink-soft/50" };
  }
  return { label: "Belum ada pindaian", tone: "bg-paper text-muted border-line", dot: "bg-muted/40" };
}

function StatusPill({ book }: { book: BookSummary }) {
  const status = statusFor(book);
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] font-medium", status.tone)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
      {status.label}
    </span>
  );
}

function BookCard({ book }: { book: BookSummary }) {
  return (
    <Link
      to="/books/$bookId"
      params={{ bookId: book.id }}
      className="group relative flex min-h-[15.5rem] flex-col overflow-hidden rounded-2xl border border-line bg-surface p-5 pl-6 shadow-[0_1px_0_rgba(29,26,22,0.04)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_18px_40px_-24px_rgba(29,26,22,0.4)]"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-[5px]"
        style={{ backgroundColor: spineColor(book.id) }}
      />
      <div className="flex items-start justify-between gap-3">
        <span className="rule-label">{languageLabel(book.language)}</span>
        {book.status === "pending" ? (
          <span className="rounded-full border border-amber/30 bg-amber-soft px-2.5 py-1 text-[0.68rem] font-medium text-ink">Menunggu persetujuan</span>
        ) : (
          <StatusPill book={book} />
        )}
      </div>

      <div className="mt-4 flex-1">
        <h3 className="font-display text-[1.62rem] leading-[1.08] font-semibold tracking-[-0.02em] text-ink transition-colors group-hover:text-accent-dark">
          {book.title}
        </h3>
        {book.subtitle ? <p className="mt-1 line-clamp-1 font-display text-[0.98rem] text-muted italic">{book.subtitle}</p> : null}
        <p className="mt-3 text-[0.82rem] text-ink-soft">{book.author || "Penulis belum diisi"}</p>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-3.5">
        <div className="flex items-center gap-4 text-[0.74rem] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            {book.pageCount > 0 ? `${book.pageCount} halaman` : "Belum ada halaman"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <BookPlus className="h-3.5 w-3.5" />
            {book.chapterCount} bab
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[0.72rem] text-muted">
          {formatRelativeTime(book.updatedAt)}
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
    </Link>
  );
}

function FullPageLoader() {
  return (
    <div className="paper-grain flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <BrandMark className="h-12 w-12 animate-pulse" />
        <span className="rule-label">Membuka ruang kerja Anda</span>
      </div>
    </div>
  );
}

function WorkspaceOnboarding({ onCreated }: { onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Beri nama ruang kerja Anda minimal 2 karakter.");
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const result = await authClient.organization.create({ name: trimmed, slug: slugifyWorkspace(trimmed) });
      if (result.error || !result.data) {
        setError(result.error?.message ?? "Tidak dapat membuat ruang kerja.");
        return;
      }
      toast.success(`${trimmed} sudah siap.`);
      onCreated(result.data.id);
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="paper-grain flex min-h-screen flex-col">
      <header className="px-6 py-6 sm:px-10">
        <Brand />
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-6 pb-20 sm:px-10">
        <div className="grid w-full overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_30px_80px_-50px_rgba(29,26,22,0.45)] lg:grid-cols-[1.05fr_0.95fr]">
          <div className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-paper lg:flex xl:p-12">
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  "radial-gradient(circle at 85% 15%, rgba(180,70,34,0.42), transparent 40%), radial-gradient(circle at 5% 95%, rgba(60,90,72,0.4), transparent 42%)",
              }}
            />
            <div className="relative rule-label !text-paper/45">Langkah pertama</div>
            <div className="relative">
              <div className="font-display text-[3.3rem] leading-[0.98] font-medium tracking-[-0.03em]">
                Setiap buku
                <br />
                butuh <em className="text-[#e9b59c]">meja kerja</em>.
              </div>
              <p className="mt-5 max-w-sm text-[0.92rem] leading-relaxed text-paper/60">
                Ruang kerja menampung tim, buku, dan setiap revisi Markdown yang tersimpan. Anda dapat mengundang
                kolaborator setelah ruang kerja dibuat.
              </p>
            </div>
            <div className="relative flex items-center gap-3 border-t border-paper/12 pt-5 text-[0.78rem] text-paper/50">
              <span className="font-mono text-[0.68rem] tracking-[0.15em] text-[#e9b59c]/80 uppercase">Berikutnya</span>
              Unggah PDF pindaian, buka bab pertama, undang editor.
            </div>
          </div>

          <div className="p-7 sm:p-10">
            <div className="rule-label mb-3">Penyiapan ruang kerja</div>
            <h1 className="font-display text-[2.25rem] leading-[1.03] font-medium tracking-[-0.025em] text-ink">
              Apa nama ruang kerja Anda?
            </h1>
            <p className="mt-3 text-[0.9rem] leading-relaxed text-ink-soft">
              Ini rumah bersama untuk buku dan kolaborator Anda. Anda bisa bekerja sendiri — atau mengundang
              editor dan peninjau nanti.
            </p>
            <form onSubmit={onSubmit} className="mt-7 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium tracking-wide text-ink-soft">Nama ruang kerja</span>
                <input
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Penerbit Taut"
                  maxLength={60}
                  className="h-11 w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-muted/65 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                />
              </label>
              {error ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] text-red-800">
                  {error}
                </div>
              ) : null}
              <Button type="submit" size="lg" className="w-full" disabled={creating}>
                {creating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowUpRight className="h-4 w-4" />}
                {creating ? "Menyiapkan…" : "Buat ruang kerja"}
              </Button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

const FIELD_CLASS =
  "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted/65 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none";

/** Opens a file picker and turns the chosen EPUB into a new book. */
function ImportEpubButton({ organizationId, label, variant = "outline" }: { organizationId: string; label: string; variant?: "outline" | "ghost" }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function importFile(file: File) {
    if (file.size > MAX_EPUB_BYTES) {
      toast.error("Berkas EPUB yang dapat diimpor maksimal 100 MB.");
      return;
    }
    setBusy(true);
    try {
      const result = await apiFetch<{ bookId: string | null }>(`/api/books/import?organizationId=${organizationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/epub+zip", "X-Filename": encodeURIComponent(file.name) },
        body: file,
      });
      await queryClient.invalidateQueries({ queryKey: ["books"] });
      if (result.bookId) {
        toast.success("EPUB berhasil diimpor.");
        void navigate({ to: "/books/$bookId", params: { bookId: result.bookId } });
      } else {
        toast.success("Masih mengimpor. Buku akan segera muncul di sini; muat ulang sebentar lagi.");
      }
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".epub,application/epub+zip"
        className="sr-only"
        aria-label="Berkas EPUB untuk diimpor"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void importFile(file);
        }}
      />
      <Button size="lg" variant={variant} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
        {busy ? "Mengimpor…" : label}
      </Button>
    </>
  );
}

function NewBookModal({
  open,
  onClose,
  organizationId,
}: {
  open: boolean;
  onClose: () => void;
  organizationId: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [author, setAuthor] = useState("");
  const [language, setLanguage] = useState("id");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle("");
      setSubtitle("");
      setAuthor("");
      setLanguage("id");
      setError(null);
    }
  }, [open]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim()) {
      setError("Buku harus memiliki judul.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const result = await apiFetch<{ book: { id: string } }>("/api/books", {
        method: "POST",
        json: { organizationId, title, subtitle, author, language },
      });
      await queryClient.invalidateQueries({ queryKey: ["books", organizationId] });
      toast.success("Buku dibuat. Unggah pindaian untuk memulai.");
      onClose();
      void navigate({ to: "/books/$bookId", params: { bookId: result.book.id } });
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Mulai buku baru" kicker="Buku baru" size="md">
      <form onSubmit={onSubmit} className="space-y-4 p-6">
        <label className="block">
          <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Judul</span>
          <input
            autoFocus
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Arsip yang Sunyi"
            className={FIELD_CLASS}
            maxLength={200}
          />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Penulis</span>
            <input
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              placeholder="Opsional"
              className={FIELD_CLASS}
              maxLength={300}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Bahasa</span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className={FIELD_CLASS}
            >
              {LANGUAGE_SUGGESTIONS.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label} ({item.code})
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Subjudul</span>
          <input
            value={subtitle}
            onChange={(event) => setSubtitle(event.target.value)}
            placeholder="Opsional"
            className={FIELD_CLASS}
            maxLength={300}
          />
        </label>
        <p className="text-[0.78rem] leading-relaxed text-muted">
          Kami akan membuat bab pertama dengan naskah Markdown kosong. Anda dapat menambah bab, mengisi data
          penerbit, dan mengunggah PDF di ruang kerja.
        </p>
        {error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] text-red-800">
            {error}
          </div>
        ) : null}
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {saving ? "Membuat…" : "Buat buku"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const workspacesQuery = useWorkspaces();
  const activeWorkspaceId = workspacesQuery.activeWorkspaceId;
  const booksQuery = useBooks(activeWorkspaceId);
  const [newBookOpen, setNewBookOpen] = useState(false);

  const user = session?.user ?? null;

  useEffect(() => {
    if (!sessionPending && !user) {
      void navigate({ to: "/login" });
    }
  }, [sessionPending, user, navigate]);

  if (sessionPending || workspacesQuery.isPending) {
    return <FullPageLoader />;
  }
  if (!user) return <FullPageLoader />;

  if (workspacesQuery.isError) {
    return (
      <div className="paper-grain flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
        <Brand />
        <p className="mt-4 max-w-md text-sm text-ink-soft">{readErrorMessage(workspacesQuery.error)}</p>
        <Button variant="outline" onClick={() => void workspacesQuery.refetch()}>
          Coba lagi
        </Button>
      </div>
    );
  }

  if (workspacesQuery.workspaces.length === 0 && !isAccountAdmin(user.role)) {
    return (
      <div className="paper-grain flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <Brand />
        <p className="max-w-sm text-[0.9rem] text-ink-soft">Anda belum tergabung dalam ruang kerja. Minta tautan undangan kepada pemilik atau admin.</p>
        <AccountContact className="text-[0.85rem] text-ink-soft" />
        <PublicNav />
        <Link to="/settings" className="text-[0.85rem] font-medium text-accent-dark underline">Pengaturan akun</Link>
      </div>
    );
  }

  if (workspacesQuery.workspaces.length === 0) {
    return (
      <WorkspaceOnboarding
        onCreated={(id) => {
          workspacesQuery.setActiveWorkspaceId(id);
          void workspacesQuery.refetch();
        }}
      />
    );
  }

  const activeWorkspace = workspacesQuery.activeWorkspace;
  const books = booksQuery.data ?? [];

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    void navigate({ to: "/login" });
  }

  return (
    <div className="paper-grain flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-surface/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Brand />
          <div className="flex items-center gap-2.5">
            {workspacesQuery.workspaces.length > 1 ? (
              <label className="relative hidden items-center sm:flex">
                <Building2 className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted" />
                <select
                  aria-label="Ruang kerja aktif"
                  value={workspacesQuery.activeWorkspaceId ?? ""}
                  onChange={(event) => workspacesQuery.setActiveWorkspaceId(event.target.value)}
                  className="h-9 appearance-none rounded-full border border-line bg-paper pr-8 pl-8 text-[0.8rem] font-medium text-ink-soft focus:border-accent focus:outline-none"
                >
                  {workspacesQuery.workspaces.map((workspace) => (
                    <option key={workspace.id} value={workspace.id}>
                      {workspace.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" />
              </label>
            ) : (
              <span className="hidden items-center gap-2 rounded-full border border-line bg-paper px-3.5 py-1.5 text-[0.8rem] font-medium text-ink-soft sm:inline-flex">
                <Building2 className="h-3.5 w-3.5 text-muted" />
                {activeWorkspace?.name}
              </span>
            )}

            <div className="hidden h-6 w-px bg-line sm:block" />

            <div className="flex items-center gap-2">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-full text-[0.7rem] font-semibold text-surface"
                style={{ backgroundColor: colorForUser(user.id) }}
                title={user.name}
              >
                {initials(user.name)}
              </span>
              <span className="hidden max-w-[10rem] truncate text-[0.82rem] font-medium text-ink-soft md:block">
                {user.name}
              </span>
              <PublicNav />
              <Link to="/settings" className="text-[0.8rem] font-medium text-ink-soft hover:text-ink">Pengaturan</Link>
              <Button variant="ghost" size="icon" onClick={() => void signOut()} aria-label="Keluar" title="Keluar">
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-12">
        <div className="flex flex-col justify-between gap-6 border-b border-line pb-7 sm:flex-row sm:items-end">
          <div>
            <div className="rule-label mb-2.5">{activeWorkspace?.name ?? "Ruang kerja"} · buku</div>
            <h1 className="font-display text-[2.7rem] leading-[1.02] font-medium tracking-[-0.03em] text-ink sm:text-[3.1rem]">
              Di meja kerja.
            </h1>
            <p className="mt-2.5 max-w-xl text-[0.92rem] leading-relaxed text-ink-soft">
              {books.length > 0
                ? `${books.length} buku sedang dikerjakan. Lanjutkan salah satunya, atau mulai yang baru dari pindaian baru.`
                : "Belum ada yang dikerjakan. Mulai dengan PDF pindaian — ruang kerja akan mengolahnya dari gambar halaman hingga EPUB yang sudah diperiksa."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 self-start sm:self-auto">
            {activeWorkspaceId ? <ImportEpubButton organizationId={activeWorkspaceId} label="Impor EPUB" /> : null}
            <Button size="lg" onClick={() => setNewBookOpen(true)}>
              <BookPlus className="h-4 w-4" />
              Mulai buku baru
            </Button>
          </div>
        </div>

        {booksQuery.isPending ? (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-[15.5rem] animate-pulse rounded-2xl border border-line bg-surface/60" />
            ))}
          </div>
        ) : booksQuery.isError ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            {readErrorMessage(booksQuery.error)}
            <div className="mt-3">
              <Button variant="outline" size="sm" onClick={() => void booksQuery.refetch()}>
                Coba lagi
              </Button>
            </div>
          </div>
        ) : books.length === 0 ? (
          <div className="mt-8 flex flex-col items-center rounded-3xl border border-dashed border-line-strong bg-surface/55 px-6 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-dark">
              <BookPlus className="h-6 w-6" />
            </div>
            <h2 className="mt-5 font-display text-[1.8rem] leading-tight font-medium tracking-tight text-ink">
              Rak masih kosong.
            </h2>
            <p className="mt-2 max-w-md text-[0.9rem] leading-relaxed text-ink-soft">
              Buat buku, unggah PDF pindaian, lalu ruang kerja akan menyandingkan pindaian dengan naskah
              Markdown yang dapat Anda garap bersama tim.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              <Button size="lg" onClick={() => setNewBookOpen(true)}>
                <Plus className="h-4 w-4" />
                Buat buku pertama Anda
              </Button>
              {activeWorkspaceId ? <ImportEpubButton organizationId={activeWorkspaceId} label="Unggah EPUB" /> : null}
            </div>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {books.map((book) => (
              <BookCard key={book.id} book={book} />
            ))}
          </div>
        )}

        <footer className="mt-16 flex flex-col items-start justify-between gap-2 border-t border-line pt-5 text-[0.74rem] text-muted sm:flex-row sm:items-center">
          <span>semai-tuai · halaman pindaian → Markdown → EPUB 3 tervalidasi</span>
          <span className="font-mono text-[0.68rem] tracking-wide">sumber utama: chapter_revisions.markdown</span>
        </footer>
      </main>

      {activeWorkspaceId ? (
        <NewBookModal open={newBookOpen} onClose={() => setNewBookOpen(false)} organizationId={activeWorkspaceId} />
      ) : null}
    </div>
  );
}
