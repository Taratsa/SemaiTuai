import { Link } from "@tanstack/react-router";
import { BrandMark } from "../components/Brand";
import { useDocumentTitle } from "../lib/use-document-title";

export function NotFoundPage() {
  useDocumentTitle("Halaman tidak ditemukan — semai-tuai");
  return (
    <main id="main-content" tabIndex={-1} className="paper-grain flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <BrandMark className="h-12 w-12" />
      <div className="rule-label mt-6">404 · halaman hilang</div>
      <h1 className="mt-3 font-display text-[2.6rem] leading-tight font-medium tracking-tight text-ink">
        Halaman ini tidak ada dalam naskah.
      </h1>
      <p className="mt-3 max-w-md text-[0.9rem] text-ink-soft">
        Tautan mungkin sudah usang, atau bukunya telah dipindahkan. Kembali ke daftar buku Anda dan lanjutkan dari rak.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-surface transition-colors hover:bg-accent-dark"
      >
        Kembali ke semai-tuai
      </Link>
    </main>
  );
}
