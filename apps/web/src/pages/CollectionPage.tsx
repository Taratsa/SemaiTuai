import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { CollectionBook } from "@semai-tuai/shared";
import { History, LoaderCircle, PenLine } from "lucide-react";
import { apiFetch } from "../lib/api";
import { formatRelativeTime, readErrorMessage } from "../lib/utils";
import { PublicShell } from "./PublicShell";

function BookEntry({ book }: { book: CollectionBook }) {
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-surface p-5">
      <h3 className="font-display text-[1.45rem] leading-tight font-semibold text-ink">{book.title}</h3>
      {book.author ? <p className="mt-1 text-[0.82rem] text-ink-soft">{book.author}</p> : null}
      {book.description ? <p className="mt-2 line-clamp-3 text-[0.84rem] leading-relaxed text-ink-soft">{book.description}</p> : null}
      <p className="mt-3 text-[0.74rem] text-muted">
        {book.chapterCount} bab · {book.wordCount.toLocaleString("id-ID")} kata
        {book.pageCount > 0 ? ` · ${book.pageCount} halaman pindaian` : ""} · diperbarui {formatRelativeTime(book.updatedAt)}
      </p>
      {book.contributors.length > 0 ? <p className="mt-2 text-[0.76rem] text-ink-soft">Kontributor: {book.contributors.join(", ")}</p> : null}
      {book.published ? null : <p className="mt-2 text-[0.72rem] font-medium text-amber">Belum publik: hanya pengguna yang sudah masuk yang melihatnya.</p>}
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
        {book.mine ? (
          <Link to="/books/$bookId" params={{ bookId: book.id }} className="inline-flex h-10 items-center rounded-lg border border-line-strong px-4 text-sm font-medium text-ink hover:bg-paper">
            Buka buku
          </Link>
        ) : null}
        {book.openForContributions && !book.mine ? (
          <Link to="/guest/$token" params={{ token: `public-${book.id}` }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-surface hover:bg-accent-dark">
            <PenLine className="h-4 w-4" /> Lihat dan bantu sunting
          </Link>
        ) : null}
        <Link to="/riwayat" search={{ buku: book.id }} className="inline-flex items-center gap-1.5 text-[0.8rem] font-medium text-ink-soft underline underline-offset-4">
          <History className="h-4 w-4" /> Riwayat
        </Link>
      </div>
    </article>
  );
}

export function CollectionPage() {
  const collection = useQuery({ queryKey: ["collection"], queryFn: () => apiFetch<{ books: CollectionBook[] }>("/api/public/collection") });
  const list = collection.data?.books ?? [];
  const sections = [
    { title: "Sedang dikerjakan", books: list.filter((book) => !book.completed), empty: "Belum ada karya yang dipublikasikan." },
    { title: "Koleksi selesai", books: list.filter((book) => book.completed), empty: "Belum ada buku yang selesai." },
  ];
  return (
    <PublicShell title="Koleksi" intro="Karya yang sedang dikerjakan dan yang sudah selesai. Buku yang terbuka bisa dibantu siapa saja dengan mencantumkan nama; setiap usulan ditinjau editor.">
      {collection.isPending ? (
        <p role="status" className="mt-10 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
          Memuat koleksi…
        </p>
      ) : null}
      {collection.isError ? <p role="alert" className="mt-10 text-sm text-red-800">{readErrorMessage(collection.error)}</p> : null}
      {collection.data
        ? sections.map((section) => (
            <section key={section.title} className="mt-10">
              <h2 className="rule-label">{section.title} ({section.books.length})</h2>
              {section.books.length === 0 ? <p className="mt-3 text-sm text-muted">{section.empty}</p> : null}
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                {section.books.map((book) => <BookEntry key={book.id} book={book} />)}
              </div>
            </section>
          ))
        : null}
    </PublicShell>
  );
}
