import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { coverSvg, formatBytes, type FinishedBook } from "@semai-tuai/shared";
import { Download, History, LoaderCircle, PenLine } from "lucide-react";
import { apiFetch } from "../lib/api";
import { formatRelativeTime, readErrorMessage } from "../lib/utils";
import { PublicShell } from "./PublicShell";

function coverSrc(book: FinishedBook): string {
  if (book.coverUrl) return book.coverUrl;
  const svg = coverSvg({
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    publisher: book.publisher,
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function FinishedBookCard({ book }: { book: FinishedBook }) {
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-surface p-5">
      <div className="grid gap-5 sm:grid-cols-[9.5rem_1fr]">
        <img
          src={coverSrc(book)}
          alt={`Sampul ${book.title}`}
          className="aspect-[5/8] w-32 justify-self-center rounded-lg border border-line bg-paper object-cover shadow-sm sm:w-full"
        />
        <div className="flex min-w-0 flex-col">
          <h2 className="font-display text-[1.45rem] leading-tight font-semibold text-ink">{book.title}</h2>
          {book.author ? <p className="mt-1 text-[0.82rem] text-ink-soft">{book.author}</p> : null}
          {book.description ? <p className="mt-2 line-clamp-4 text-[0.84rem] leading-relaxed text-ink-soft">{book.description}</p> : null}
          <p className="mt-3 text-[0.74rem] text-muted">
            {book.chapterCount} bab · {book.wordCount.toLocaleString("id-ID")} kata
            {book.pageCount > 0 ? ` · ${book.pageCount} halaman pindaian` : ""} · diperbarui {formatRelativeTime(book.updatedAt)}
          </p>
          {book.contributors.length > 0 ? <p className="mt-2 text-[0.76rem] text-ink-soft">Kontributor: {book.contributors.join(", ")}</p> : null}
          {book.epub ? (
            <p className="mt-1 text-[0.72rem] text-muted">
              EPUB{book.epub.size ? ` · ${formatBytes(book.epub.size)}` : ""}
              {book.epub.finishedAt ? ` · ${formatRelativeTime(book.epub.finishedAt)}` : ""}
            </p>
          ) : null}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
            {book.epub ? (
              <a href={book.epub.url} className="inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-medium text-surface transition-colors hover:bg-ink-soft">
                <Download className="h-4 w-4" /> Unduh EPUB
              </a>
            ) : (
              <span className="text-[0.78rem] text-muted">EPUB belum tersedia.</span>
            )}
            {book.mine ? (
              <Link to="/books/$bookId" params={{ bookId: book.id }} className="inline-flex h-10 items-center rounded-lg border border-line-strong px-4 text-sm font-medium text-ink hover:bg-paper">
                Buka buku
              </Link>
            ) : null}
            {book.openForContributions && !book.mine ? (
              <Link to="/guest/$token" params={{ token: `public-${book.id}` }} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line-strong px-4 text-sm font-medium text-ink hover:bg-paper">
                <PenLine className="h-4 w-4" /> Baca dan bantu sunting
              </Link>
            ) : null}
            <Link to="/riwayat" search={{ buku: book.id }} className="inline-flex items-center gap-1.5 text-[0.8rem] font-medium text-ink-soft underline underline-offset-4">
              <History className="h-4 w-4" /> Riwayat
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HasilKerjaPage() {
  const finished = useQuery({
    queryKey: ["finished-books"],
    queryFn: () => apiFetch<{ books: FinishedBook[] }>("/api/public/finished"),
  });
  const books = finished.data?.books ?? [];
  return (
    <PublicShell
      title="Hasil Kerja"
      intro="Karya yang sudah selesai dikerjakan dan diterbitkan sebagai ebook. Unduh EPUB yang sudah lolos pemeriksaan untuk dibaca."
    >
      {finished.isPending ? (
        <p role="status" className="mt-10 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
          Memuat hasil kerja…
        </p>
      ) : null}
      {finished.isError ? <p role="alert" className="mt-10 text-sm text-red-800">{readErrorMessage(finished.error)}</p> : null}
      {finished.data ? (
        books.length === 0 ? (
          <p className="mt-10 text-sm text-muted">Belum ada ebook yang selesai. Buku yang ditandai selesai akan muncul di sini.</p>
        ) : (
          <section className="mt-10">
            <h2 className="rule-label">Ebook selesai ({books.length})</h2>
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              {books.map((book) => (
                <FinishedBookCard key={book.id} book={book} />
              ))}
            </div>
          </section>
        )
      ) : null}
    </PublicShell>
  );
}
