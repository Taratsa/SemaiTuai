import { Link } from "@tanstack/react-router";
import { ROLE_HINTS, ROLE_LABELS, ROLES } from "@semai-tuai/shared/permissions";
import { Check, Minus } from "lucide-react";
import { PublicShell } from "./PublicShell";

const CARD = "rounded-2xl border border-line bg-surface p-5";
const TEXT_LINK = "font-medium text-accent-dark underline underline-offset-4";

const COLUMNS = ["Tamu", ...ROLES.map((role) => ROLE_LABELS[role])];

/** What each column of COLUMNS may do; mirrors the server checks. */
const ACCESS: { action: string; allowed: [boolean, boolean, boolean, boolean]; note?: string }[] = [
  { action: "Melihat Koleksi, Hasil Kerja, Riwayat, dan Daftar Kontributor", allowed: [true, true, true, true], note: "Tamu hanya melihat buku yang dipublikasikan." },
  { action: "Mengusulkan perubahan atau bab baru", allowed: [true, true, true, true], note: "Tamu hanya pada buku yang dibuka untuk kontribusi umum." },
  { action: "Membuka semua buku dan menyunting naskah langsung", allowed: [false, true, true, true] },
  { action: "Membuat EPUB dan mengunduhnya dari halaman buku", allowed: [false, true, true, true] },
  { action: "Membuat buku baru atau mengimpor EPUB", allowed: [false, true, true, true], note: "Buku dari kontributor berlaku setelah disetujui." },
  { action: "Menambah, menghapus bab, dan memulihkan versi lama", allowed: [false, false, true, true] },
  { action: "Mengunggah pindaian, memotong gambar, mengubah detail dan sampul buku", allowed: [false, false, true, true] },
  { action: "Menyetujui atau menolak usulan, dan mempublikasikan buku", allowed: [false, false, true, true] },
  { action: "Menjalankan OCR", allowed: [false, false, false, true] },
  { action: "Membuat akun, mengatur peran dan kata sandi", allowed: [false, false, false, true] },
];

const GUIDES: { title: string; steps: string[] }[] = [
  {
    title: "Membantu tanpa akun",
    steps: [
      "Buka halaman Koleksi, lalu pilih “Lihat dan bantu sunting” pada buku yang terbuka.",
      "Pilih bab. Bandingkan naskah dengan halaman pindaian, lalu perbaiki yang keliru. Gunakan “Tambah bab” untuk mengusulkan bab baru.",
      "Draf tersimpan otomatis. Isi nama Anda (akan dicantumkan) dan, bila perlu, catatan untuk peninjau.",
      "Pilih “Kirim untuk ditinjau”. Buku baru berubah setelah editor menyetujuinya.",
    ],
  },
  {
    title: "Menyunting naskah dengan akun",
    steps: [
      "Masuk, lalu pilih buku di meja kerja.",
      "Pindaian berada di kiri dan naskah di kanan. Di layar kecil, pindah lewat tombol “Pindaian” dan “Naskah”.",
      "Pilih bab dan sunting langsung. Perubahan terlihat oleh rekan yang membuka bab yang sama.",
      "Gunakan “Ejaan” untuk memeriksa ejaan bab; klik kata bergaris bawah untuk melihat saran.",
      "Buka “Riwayat” di samping pilihan bab untuk membandingkan versi.",
    ],
  },
  {
    title: "Dari pindaian menjadi EPUB",
    steps: [
      "Pilih “Mulai buku baru” atau “Impor EPUB” di meja kerja.",
      "Editor mengunggah PDF hasil pindaian pada panel pindaian, lalu menunggu gambar halaman selesai dibuat.",
      "Ketik atau rapikan naskah bab demi bab. Editor dapat memotong ilustrasi dari pindaian dengan “Potong gambar”.",
      "Lengkapi detail dan sampul buku, lalu pilih “Buat EPUB”. Berkas hanya diloloskan bila lulus EPUBCheck.",
    ],
  },
  {
    title: "Meninjau dan menerbitkan (editor)",
    steps: [
      "Buka “Tinjauan” untuk melihat usulan dan buku baru yang menunggu.",
      "Bandingkan perubahan, lalu pilih “Setujui” atau “Tolak” disertai alasan.",
      "Di halaman buku, tombol “Tamu” mengatur publikasi: tampilkan di halaman publik, buka untuk kontribusi umum, atau tandai selesai.",
    ],
  },
];

export function PanduanPage() {
  return (
    <PublicShell title="Panduan" intro="Cara menggunakan semai-tuai: hak akses tiap peran dan langkah kerja dari halaman pindaian hingga menjadi EPUB.">
      <section aria-labelledby="peran" className="mt-10">
        <h2 id="peran" className="rule-label">Peran</h2>
        <p className="mt-3 max-w-2xl text-[0.86rem] leading-relaxed text-ink-soft">
          Tamu adalah pengunjung tanpa akun. Setiap akun memiliki satu peran yang berlaku untuk semua buku.
        </p>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className={CARD}>
            <dt className="font-semibold text-ink">Tamu</dt>
            <dd className="mt-1 text-[0.84rem] leading-relaxed text-ink-soft">Membaca halaman publik dan mengirim usulan untuk ditinjau.</dd>
          </div>
          {ROLES.toReversed().map((role) => (
            <div key={role} className={CARD}>
              <dt className="font-semibold text-ink">{ROLE_LABELS[role]}</dt>
              <dd className="mt-1 text-[0.84rem] leading-relaxed text-ink-soft">{ROLE_HINTS[role]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="akses" className="mt-10">
        <h2 id="akses" className="rule-label">Hak akses</h2>
        <div role="region" aria-labelledby="akses" tabIndex={0} className="relative mt-3 overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[40rem] text-left text-[0.82rem]">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-3 font-semibold text-ink">Kegiatan</th>
                {COLUMNS.map((column) => (
                  <th key={column} scope="col" className="px-2 py-3 text-center font-semibold text-ink">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ACCESS.map((row) => (
                <tr key={row.action}>
                  <th scope="row" className="px-4 py-2.5 font-normal text-ink">
                    {row.action}
                    {row.note ? <span className="block text-[0.74rem] text-muted">{row.note}</span> : null}
                  </th>
                  {row.allowed.map((allowed, index) => (
                    <td key={COLUMNS[index]} className="px-2 py-2.5 text-center">
                      {allowed ? <Check className="inline h-4 w-4 text-moss" aria-hidden="true" /> : <Minus className="inline h-4 w-4 text-muted" aria-hidden="true" />}
                      <span className="sr-only">{allowed ? "Ya" : "Tidak"}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="cara" className="mt-10">
        <h2 id="cara" className="rule-label">Cara menggunakan</h2>
        <div className="mt-3 grid gap-5 sm:grid-cols-2">
          {GUIDES.map((guide) => (
            <article key={guide.title} className={CARD}>
              <h3 className="font-display text-[1.35rem] leading-tight font-semibold text-ink">{guide.title}</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-[0.84rem] leading-relaxed text-ink-soft">
                {guide.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
            </article>
          ))}
        </div>
      </section>

      <p className="mt-10 text-[0.86rem] leading-relaxed text-ink-soft">
        Amankan akun Anda dengan verifikasi dua langkah di <Link to="/settings" className={TEXT_LINK}>Pengaturan</Link>. Menemukan
        kendala atau punya saran? Sampaikan lewat halaman <Link to="/masukan" className={TEXT_LINK}>Masukan</Link>.
      </p>
    </PublicShell>
  );
}
