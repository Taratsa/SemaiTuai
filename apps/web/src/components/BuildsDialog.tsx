import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BookDetail, BuildSummary } from "@semai-tuai/shared";
import {
  buildDownloadUrl,
  formatBytes,
  formatDateTime,
  LANGUAGE_SUGGESTIONS,
} from "@semai-tuai/shared";
import { canBuildBook, canEditBook } from "@semai-tuai/shared/permissions";
import {
  BookOpenCheck,
  CheckCircle2,
  Download,
  FileText,
  LoaderCircle,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { useBuilds } from "../lib/queries";
import { readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

const FIELD =
  "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted/65 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none";

interface MetadataForm {
  title: string;
  subtitle: string;
  author: string;
  language: string;
  publisher: string;
  rights: string;
  description: string;
}

function formFromBook(book: BookDetail): MetadataForm {
  return {
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    language: book.language,
    publisher: book.publisher,
    rights: book.rights,
    description: book.description,
  };
}

function BuildRow({ build }: { build: BuildSummary }) {
  const running = build.status === "queued" || build.status === "running";
  const succeeded = build.status === "succeeded";
  const failed = build.status === "failed";

  return (
    <div className="rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <span
            className={
              succeeded
                ? "flex h-8 w-8 items-center justify-center rounded-full bg-moss-soft text-moss"
                : failed
                  ? "flex h-8 w-8 items-center justify-center rounded-full bg-red-50 text-red-700"
                  : "flex h-8 w-8 items-center justify-center rounded-full bg-amber-soft text-amber"
            }
          >
            {running ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : succeeded ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
          </span>
          <div>
            <div className="text-[0.84rem] font-medium text-ink">
              {build.status === "queued"
                ? "Dalam antrean"
                : build.status === "running"
                  ? "Membuat & memvalidasi"
                  : succeeded
                    ? "EPUB siap"
                    : "Pembuatan gagal"}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.72rem] text-muted">
              <span>{formatDateTime(build.createdAt)}</span>
              {build.artifactSize ? <span>· {formatBytes(build.artifactSize)}</span> : null}
              {build.sha256 ? <span className="font-mono">· {build.sha256.slice(0, 10)}…</span> : null}
            </div>
          </div>
        </div>
        {succeeded ? (
          <a
            href={buildDownloadUrl(build.id)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3.5 text-[0.8rem] font-medium text-surface transition-colors hover:bg-ink-soft"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh EPUB
          </a>
        ) : null}
      </div>
      {build.error ? (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2.5 text-[0.8rem] leading-relaxed break-words text-red-800">
          {build.error}
        </div>
      ) : null}
      {build.status === "succeeded" || build.status === "failed" ? (
        <Link to="/books/$bookId/builds/$buildId" params={{ bookId: build.bookId, buildId: build.id }} className="mt-2 inline-block text-[0.78rem] font-medium text-accent-dark underline underline-offset-4">
          Buka laporan EPUBCheck
        </Link>
      ) : null}
      {build.log ? (
        <details className="border-t border-line" open={failed}>
          <summary className="cursor-pointer px-4 py-2 text-[0.75rem] font-medium text-ink-soft transition-colors hover:text-ink">
            Log pembuatan
          </summary>
          <pre className="max-h-64 overflow-auto border-t border-line bg-[#24201b] px-4 py-3 font-mono text-[0.69rem] leading-relaxed whitespace-pre-wrap text-[#f4ecdf]">
            {build.log}
          </pre>
        </details>
      ) : null}
    </div>
  );
}

export function BuildsDialog({
  open,
  onClose,
  book,
}: {
  open: boolean;
  onClose: () => void;
  book: BookDetail;
}) {
  const queryClient = useQueryClient();
  const canEdit = canEditBook(book.role);
  const canBuild = canBuildBook(book.role);
  const [form, setForm] = useState<MetadataForm>(() => formFromBook(book));
  const [saving, setSaving] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buildsQuery = useBuilds(book.id, open);
  const wasActiveRef = useRef(false);

  useEffect(() => {
    if (open) {
      setForm(formFromBook(book));
      setError(null);
    }
  }, [open, book.id]);

  const builds = buildsQuery.data ?? [];
  const buildsActive = builds.some((build) => build.status === "queued" || build.status === "running");

  useEffect(() => {
    if (!open) return;
    if (wasActiveRef.current && !buildsActive) {
      void queryClient.invalidateQueries({ queryKey: ["book", book.id] });
      void queryClient.invalidateQueries({ queryKey: ["books", book.organizationId] });
    }
    wasActiveRef.current = buildsActive;
  }, [buildsActive, open, queryClient, book.id, book.organizationId]);

  const isDirty =
    form.title !== book.title ||
    form.subtitle !== book.subtitle ||
    form.author !== book.author ||
    form.language !== book.language ||
    form.publisher !== book.publisher ||
    form.rights !== book.rights ||
    form.description !== book.description;

  const languageOptions = LANGUAGE_SUGGESTIONS.some((item) => item.code === form.language)
    ? LANGUAGE_SUGGESTIONS
    : [{ code: form.language, label: form.language }, ...LANGUAGE_SUGGESTIONS];

  async function saveMetadata(showToast = true): Promise<void> {
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/api/books/${book.id}`, { method: "PATCH", json: form });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["book", book.id] }),
        queryClient.invalidateQueries({ queryKey: ["books", book.organizationId] }),
      ]);
      if (showToast) toast.success("Detail buku disimpan.");
    } catch (cause) {
      setError(readErrorMessage(cause));
      throw cause;
    } finally {
      setSaving(false);
    }
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await saveMetadata();
    } catch {
      // Error already surfaced in the form.
    }
  }

  async function onBuild() {
    setError(null);
    setBuilding(true);
    try {
      if (isDirty) await saveMetadata(false);
      await apiFetch(`/api/books/${book.id}/builds`, { method: "POST" });
      toast.success("Pembuatan EPUB masuk antrean. Pandoc sedang mengemas Markdown Anda dan EPUBCheck akan memvalidasinya.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["builds", book.id] }),
        queryClient.invalidateQueries({ queryKey: ["book", book.id] }),
        queryClient.invalidateQueries({ queryKey: ["books", book.organizationId] }),
      ]);
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setBuilding(false);
    }
  }

  const totalWords = book.chapters.reduce((sum, chapter) => sum + chapter.wordCount, 0);
  const busy = saving || building;

  return (
    <Modal
      open={open}
      onClose={onClose}
      kicker="Terbitkan"
      title="Detail buku & EPUB"
      size="lg"
      headerAccessory={
        <Button variant="ghost" size="sm" onClick={() => void buildsQuery.refetch()} title="Muat ulang hasil pembuatan">
          <RefreshCw className="h-3.5 w-3.5" />
        </Button>
      }
    >
      <div className="space-y-7 p-6">
        <section>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-[1.3rem] leading-tight font-semibold text-ink">Detail buku</h3>
              <p className="mt-1 text-[0.8rem] text-muted">
                Data ini menjadi metadata EPUB. Perubahan disimpan pada buku, bukan di naskah.
              </p>
            </div>
            {isDirty ? (
              <span className="shrink-0 rounded-full border border-amber/25 bg-amber-soft px-2.5 py-1 text-[0.68rem] font-medium text-amber/90">
                Belum disimpan
              </span>
            ) : null}
          </div>

          <form onSubmit={onSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Judul</span>
                <input
                  className={FIELD}
                  value={form.title}
                  onChange={(event) => setForm({ ...form, title: event.target.value })}
                  disabled={!canEdit}
                  required
                  maxLength={200}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Subjudul</span>
                <input
                  className={FIELD}
                  value={form.subtitle}
                  onChange={(event) => setForm({ ...form, subtitle: event.target.value })}
                  disabled={!canEdit}
                  maxLength={300}
                  placeholder="Opsional"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Penulis</span>
                <input
                  className={FIELD}
                  value={form.author}
                  onChange={(event) => setForm({ ...form, author: event.target.value })}
                  disabled={!canEdit}
                  maxLength={300}
                  placeholder="Nama penulis"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Bahasa</span>
                <select
                  className={FIELD}
                  value={form.language}
                  onChange={(event) => setForm({ ...form, language: event.target.value })}
                  disabled={!canEdit}
                >
                  {languageOptions.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label} ({item.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Penerbit</span>
                <input
                  className={FIELD}
                  value={form.publisher}
                  onChange={(event) => setForm({ ...form, publisher: event.target.value })}
                  disabled={!canEdit}
                  maxLength={200}
                  placeholder="Opsional"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Hak cipta</span>
                <input
                  className={FIELD}
                  value={form.rights}
                  onChange={(event) => setForm({ ...form, rights: event.target.value })}
                  disabled={!canEdit}
                  maxLength={300}
                  placeholder="© 2026 …"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Deskripsi</span>
                <textarea
                  className="min-h-20 w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted/65 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                  value={form.description}
                  onChange={(event) => setForm({ ...form, description: event.target.value })}
                  disabled={!canEdit}
                  maxLength={4000}
                  placeholder="Deskripsi singkat buku (opsional)."
                />
              </label>
            </div>
            {canEdit ? (
              <div className="flex justify-end">
                <Button type="submit" variant="outline" disabled={busy || !isDirty}>
                  {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                  {saving ? "Menyimpan…" : "Simpan detail"}
                </Button>
              </div>
            ) : null}
          </form>
        </section>

        <section className="rounded-2xl border border-line bg-paper/60 p-5">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-surface">
                <BookOpenCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-[1.35rem] leading-tight font-semibold text-ink">Buat EPUB</h3>
                <p className="mt-1 max-w-lg text-[0.8rem] leading-relaxed text-ink-soft">
                  Membekukan {book.chapters.length} bab ·{" "}
                  {totalWords.toLocaleString("id-ID")} kata menjadi revisi Markdown tersimpan, mengonversinya dengan
                  Pandoc ke EPUB 3, dan hanya meloloskan berkas yang lulus EPUBCheck.
                </p>
              </div>
            </div>
            <Button onClick={() => void onBuild()} disabled={!canBuild || busy || buildsActive} className="shrink-0">
              {building || buildsActive ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              {buildsActive ? "Membuat…" : canBuild ? "Buat EPUB" : "Khusus editor"}
            </Button>
          </div>
          {canEdit ? (
            <p className="mt-3 text-[0.73rem] leading-relaxed text-muted">
              Bab yang sedang disunting disimpan lebih dulu, sehingga hasilnya mencakup suntingan kolaborator lain.
              EPUB yang lolos disimpan beserta SHA-256 dan log pembuatannya.
            </p>
          ) : (
            <p className="mt-3 text-[0.73rem] text-muted">Peran Anda dapat mengunduh EPUB yang sudah jadi, tetapi tidak dapat membuatnya.</p>
          )}
        </section>

        {error ? (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] leading-relaxed text-red-800">
            {error}
          </div>
        ) : null}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-[1.3rem] leading-tight font-semibold text-ink">Riwayat pembuatan</h3>
            <span className="rule-label">{builds.length} terbaru</span>
          </div>
          {buildsQuery.isPending ? (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-5 text-[0.82rem] text-muted">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Memuat riwayat pembuatan…
            </div>
          ) : buildsQuery.isError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[0.82rem] text-red-800">
              {readErrorMessage(buildsQuery.error)}
            </div>
          ) : builds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line-strong bg-surface/60 px-4 py-6 text-center text-[0.82rem] text-muted">
              Belum ada EPUB. EPUB pertama Anda akan muncul di sini beserta laporan validasinya.
            </div>
          ) : (
            <div className="space-y-3">
              {builds.map((build) => (
                <BuildRow key={build.id} build={build} />
              ))}
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
