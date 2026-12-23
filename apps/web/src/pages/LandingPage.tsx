import { Link } from "@tanstack/react-router";
import { ArrowRight, BookOpenCheck, FileUp, ShieldCheck, UserCheck, Users, PenLine } from "lucide-react";
import { PublicNav } from "../components/PublicNav";
import { Brand } from "../components/Brand";
import { AccountContact } from "../components/Contact";
import { SkipLink } from "../components/SkipLink";
import { useDocumentTitle } from "../lib/use-document-title";

const CTA = "inline-flex h-11 items-center gap-2 rounded-lg px-5 text-sm font-medium transition-colors";

const STEPS = [
  { title: "Unggah", body: "Masukkan PDF hasil pindaian, atau EPUB yang sudah ada untuk disunting kembali." },
  { title: "Sunting bersama", body: "Halaman pindaian di kiri, naskah Markdown di kanan. Beberapa orang dapat mengetik sekaligus." },
  { title: "Terbitkan", body: "Buat EPUB 3 yang diperiksa dengan EPUBCheck, lalu unduh." },
];

const FEATURES = [
  { icon: PenLine, title: "Markdown sebagai sumber utama", body: "Setiap perubahan tersimpan sebagai revisi Markdown, bukan format tertutup milik editor." },
  { icon: Users, title: "Kolaborasi langsung", body: "Lihat kursor rekan Anda dan kerjakan bab yang sama tanpa saling menimpa." },
  { icon: UserCheck, title: "Suntingan tamu dengan persetujuan", body: "Tamu membantu lewat halaman Koleksi. Usulan mereka baru masuk ke buku setelah disetujui editor." },
  { icon: FileUp, title: "Gambar dari pindaian", body: "Potong ilustrasi langsung dari halaman pindaian dan sisipkan ke dalam naskah." },
  { icon: BookOpenCheck, title: "Impor EPUB", body: "Bawa buku lama ke meja kerja: bab, gambar, dan metadata ikut terbaca." },
  { icon: ShieldCheck, title: "Akses terjaga", body: "Akun dibuat oleh pengelola, peran per akun, dan verifikasi dua langkah." },
];

export function LandingPage() {
  useDocumentTitle("semai-tuai — dari halaman pindaian ke EPUB jadi");
  return (
    <div className="paper-grain min-h-dvh">
      <SkipLink />
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-y-3 px-5 py-5 sm:px-8">
        <Brand />
        <PublicNav className="ml-auto mr-3" />
        <Link to="/login" search={{}} className={`${CTA} border border-line-strong bg-surface text-ink hover:bg-paper`}>
          Masuk
        </Link>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-5 pb-20 sm:px-8">
        <section className="py-14 sm:py-24">
          <div className="rule-label mb-4">Studio PDF → EPUB</div>
          <h1 className="max-w-3xl font-display text-[clamp(2.6rem,6vw,4.6rem)] leading-[1.02] font-medium tracking-[-0.03em] text-ink">
            Dari halaman pindaian menjadi <em className="text-accent">buku digital</em>.
          </h1>
          <p className="mt-6 max-w-xl text-[1.02rem] leading-relaxed text-ink-soft">
            semai-tuai adalah tempat bersama untuk mengubah pindaian PDF menjadi EPUB yang rapi, bab demi bab,
            bersama tim redaksi Anda.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link to="/login" search={{}} className={`${CTA} bg-accent text-surface hover:bg-accent-dark`}>
              Masuk <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/koleksi" className={`${CTA} border border-line-strong bg-surface text-ink hover:bg-paper`}>
              Lihat koleksi dan bantu
            </Link>
            <Link to="/riwayat" search={{}} className="text-[0.84rem] font-medium text-ink-soft underline underline-offset-4">
              Riwayat perubahan
            </Link>
          </div>
          <div>
            <AccountContact className="mt-4 text-[0.84rem] text-muted" />
          </div>
        </section>

        <section aria-label="Alur kerja" className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <div key={step.title} className="bg-surface p-6">
              <div className="font-mono text-[0.68rem] tracking-[0.14em] text-accent">0{index + 1}</div>
              <h2 className="mt-2 font-display text-[1.5rem] font-semibold text-ink">{step.title}</h2>
              <p className="mt-2 text-[0.86rem] leading-relaxed text-ink-soft">{step.body}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="fitur-heading" className="mt-16 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          <h2 id="fitur-heading" className="sr-only">Fitur utama</h2>
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon className="h-5 w-5 text-accent" />
              <h3 className="mt-3 text-[0.95rem] font-semibold text-ink">{title}</h3>
              <p className="mt-1.5 text-[0.84rem] leading-relaxed text-ink-soft">{body}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-line py-6 text-center text-[0.76rem] text-muted">semai-tuai · PDF → Markdown → EPUB 3</footer>
    </div>
  );
}
