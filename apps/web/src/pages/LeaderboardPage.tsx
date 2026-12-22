import { useQuery } from "@tanstack/react-query";
import type { LeaderboardEntry } from "@semai-tuai/shared";
import { LoaderCircle } from "lucide-react";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { PublicShell } from "./PublicShell";

const number = new Intl.NumberFormat("id-ID");

export function LeaderboardPage() {
  const board = useQuery({ queryKey: ["leaderboard"], queryFn: () => apiFetch<{ entries: LeaderboardEntry[] }>("/api/public/leaderboard") });
  const entries = board.data?.entries ?? [];
  return (
    <PublicShell title="Daftar Kontributor" intro="Jumlah karakter yang disunting: yang ditambahkan ditambah yang dihapus. Teks hasil impor atau isi awal bab tidak dihitung; usulan dihitung setelah disetujui.">
      {board.isPending ? (
        <p role="status" className="mt-10 flex items-center gap-2 text-sm text-muted">
          <LoaderCircle className="h-5 w-5 animate-spin text-accent" aria-hidden="true" />
          Memuat daftar kontributor…
        </p>
      ) : null}
      {board.isError ? <p role="alert" className="mt-10 text-sm text-red-800">{readErrorMessage(board.error)}</p> : null}
      {board.data && entries.length === 0 ? <p className="mt-10 text-sm text-muted">Belum ada suntingan yang dihitung.</p> : null}
      {entries.length > 0 ? (
        <div className="mt-8 overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full text-[0.86rem]">
            <caption className="sr-only">Jumlah karakter yang disunting tiap kontributor</caption>
            <thead className="text-left text-[0.72rem] tracking-wide text-muted uppercase">
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-3">#</th>
                <th scope="col" className="py-3 pr-4">Kontributor</th>
                <th scope="col" className="py-3 pr-4 text-right">Ditambah</th>
                <th scope="col" className="py-3 pr-4 text-right">Dihapus</th>
                <th scope="col" className="py-3 pr-4 text-right">Total</th>
                <th scope="col" className="py-3 pr-4 text-right">Buku</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {entries.map((entry, index) => (
                <tr key={index}>
                  <td className="px-4 py-3 font-mono text-muted">{index + 1}</td>
                  <td className="py-3 pr-4 font-medium text-ink">
                    {entry.name}
                    {entry.guest ? <span className="ml-2 rounded-full border border-line px-2 py-0.5 text-[0.66rem] font-normal text-muted">tamu</span> : null}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono text-moss">+{number.format(entry.added)}</td>
                  <td className="py-3 pr-4 text-right font-mono text-red-800">−{number.format(entry.deleted)}</td>
                  <td className="py-3 pr-4 text-right font-mono font-semibold text-ink">{number.format(entry.total)}</td>
                  <td className="py-3 pr-4 text-right font-mono text-muted">{entry.books}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </PublicShell>
  );
}
