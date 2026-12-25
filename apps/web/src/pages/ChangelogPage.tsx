import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useSearch } from "@tanstack/react-router";
import type { ChangeEntry } from "@semai-tuai/shared";
import { LoaderCircle } from "lucide-react";
import { Button } from "../components/Button";
import { DiffView } from "../components/DiffView";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { PublicShell } from "./PublicShell";

const ACTIONS: Record<string, string> = {
  edit: "menyunting bab",
  contribution: "menyumbang perubahan pada bab",
  new_chapter: "menambahkan bab baru",
  build: "membuat EPUB",
  upload_scan: "mengunggah pindaian",
  delete_chapter: "menghapus bab",
  restore_version: "memulihkan versi lama bab",
  add_image: "menambahkan gambar",
  run_ocr: "menjalankan OCR",
  update_cover: "mengganti sampul",
  crop_figure: "memotong gambar",
  update_details: "mengubah keterangan buku",
  rename_chapter: "mengganti judul bab menjadi",
  approve_book: "menyetujui buku usulan",
};

const day = new Intl.DateTimeFormat("id-ID", { dateStyle: "full", timeZone: "Asia/Jakarta" });
const time = new Intl.DateTimeFormat("id-ID", { timeStyle: "short", timeZone: "Asia/Jakarta" });

function EntryDiff({ revisionId }: { revisionId: string }) {
  const [open, setOpen] = useState(false);
  const diff = useQuery({
    queryKey: ["changelog-diff", revisionId],
    queryFn: () => apiFetch<{ parts: { before: string; after: string }[] }>(`/api/public/changelog/${revisionId}`),
    enabled: open,
    staleTime: Infinity,
  });
  return (
    <>
      <button type="button" className="mt-1 text-[0.76rem] font-medium text-accent-dark underline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Sembunyikan perubahan" : "Lihat perubahan"}
      </button>
      {!open ? null : diff.isError ? (
        <p role="alert" className="mt-2 text-red-800">{readErrorMessage(diff.error)}</p>
      ) : diff.data ? (
        diff.data.parts.map((part, index) => <DiffView key={index} before={part.before} after={part.after} className="mt-2 max-h-96" />)
      ) : (
        <p role="status" className="mt-2 text-muted">Memuat perubahan…</p>
      )}
    </>
  );
}

export function ChangelogPage() {
  const { buku } = useSearch({ from: "/riwayat" });
  const log = useInfiniteQuery({
    queryKey: ["changelog", buku ?? "all"],
    initialPageParam: "",
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ ...(buku ? { book: buku } : {}), ...(pageParam ? { before: pageParam } : {}) });
      return apiFetch<{ entries: ChangeEntry[]; next: string | null }>(`/api/public/changelog?${query}`);
    },
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const entries = log.data?.pages.flatMap((page) => page.entries) ?? [];
  const days = Object.entries(Object.groupBy(entries, (entry) => day.format(new Date(entry.at))));

  return (
    <PublicShell title="Riwayat perubahan" intro="Siapa mengerjakan apa, untuk keterbukaan dan pertanggungjawaban. Waktu dalam WIB. Penyuntingan seseorang pada satu bab dalam sehari digabung menjadi satu baris.">
      {buku ? (
        <p className="mt-4 text-[0.82rem]">
          <Link to="/riwayat" search={{}} className="font-medium text-accent-dark underline">Tampilkan semua buku</Link>
        </p>
      ) : null}
      {log.isPending ? (
        <p role="status" className="mt-10 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
          Memuat riwayat…
        </p>
      ) : null}
      {log.isError ? <p role="alert" className="mt-10 text-sm text-red-800">{readErrorMessage(log.error)}</p> : null}
      {log.data && entries.length === 0 ? <p className="mt-10 text-sm text-muted">Belum ada perubahan pada buku yang dipublikasikan.</p> : null}
      {days.map(([label, list]) => (
        <section key={label} className="mt-8">
          <h2 className="rule-label">{label}</h2>
          <ol className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
            {list?.map((entry, index) => (
              <li key={entry.revisionId ?? index} className="flex gap-4 px-4 py-3 text-[0.84rem]">
                <time dateTime={entry.at} className="w-12 shrink-0 font-mono text-[0.74rem] text-muted">{time.format(new Date(entry.at))}</time>
                <div className="min-w-0 flex-1">
                  <p className="text-ink">
                    <strong>{entry.actor}</strong> {ACTIONS[entry.action] ?? entry.action}{entry.detail ? <> <em>{entry.detail}</em></> : null}
                  </p>
                  <p className="text-[0.74rem] text-muted">
                    {entry.book}{entry.approvedBy ? ` · disetujui oleh ${entry.approvedBy}` : ""}
                  </p>
                  {entry.revisionId ? <EntryDiff revisionId={entry.revisionId} /> : null}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {log.hasNextPage ? (
        <Button variant="outline" className="mt-6" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>Muat lebih lama</Button>
      ) : null}
    </PublicShell>
  );
}
