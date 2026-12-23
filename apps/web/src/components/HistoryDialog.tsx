import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDateTime, type RevisionDiff, type RevisionSummary } from "@semai-tuai/shared";
import { LoaderCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn, readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { DiffView } from "./DiffView";
import { Modal } from "./Modal";

/** Saved versions of one chapter, each compared with the one before it. */
export function HistoryDialog({ open, onClose, bookId, chapterId, title, canRestore }: { open: boolean; onClose: () => void; bookId: string; chapterId: string; title: string; canRestore: boolean }) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const list = useQuery({
    queryKey: ["revisions", chapterId],
    enabled: open,
    gcTime: 0,
    queryFn: () => apiFetch<{ revisions: RevisionSummary[] }>(`/api/chapters/${chapterId}/revisions`),
  });
  const revisions = list.data?.revisions ?? [];
  const selected = revisions.find((item) => item.id === picked)?.id ?? revisions[0]?.id;
  const diff = useQuery({
    queryKey: ["revision", selected],
    enabled: open && Boolean(selected),
    staleTime: Infinity,
    queryFn: () => apiFetch<RevisionDiff>(`/api/chapters/${chapterId}/revisions/${selected}`),
  });
  const error = list.error ?? diff.error;
  const old = revisions.find((item, index) => index > 0 && item.id === selected);

  async function restore(revision: RevisionSummary) {
    if (!window.confirm(`Pulihkan versi ${formatDateTime(revision.createdAt)} oleh ${revision.author}? Teks bab diganti untuk semua orang. Teks sekarang tetap ada di riwayat.`)) return;
    setRestoring(true);
    try {
      await apiFetch(`/api/chapters/${chapterId}/revisions/${revision.id}/restore`, { method: "POST" });
      toast.success("Versi dipulihkan.");
      setPicked(null);
      await queryClient.invalidateQueries({ queryKey: ["revisions", chapterId] });
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setRestoring(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} kicker="Riwayat bab" title={title} size="xl">
      <div className="space-y-3 p-4">
        {error ? <p role="alert" className="text-[0.82rem] text-red-800">{readErrorMessage(error)}</p> : null}
        <div className="grid gap-3 md:grid-cols-[15rem_1fr]">
          <ul aria-label="Versi tersimpan" className="max-h-40 overflow-y-auto md:max-h-[60vh]">
            {list.isPending ? (
              <li className="m-3 flex items-center gap-2 text-[0.78rem] text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memuat riwayat…
              </li>
            ) : null}
            {revisions.map((item) => (
              <li key={item.id}>
                <button type="button" aria-current={item.id === selected ? "true" : undefined} onClick={() => setPicked(item.id)} className={cn("block w-full rounded-lg px-2.5 py-1.5 text-left text-[0.76rem] hover:bg-paper", item.id === selected && "bg-accent-soft")}>
                  <span className="block font-medium text-ink">{formatDateTime(item.createdAt)}</span>
                  <span className="block truncate text-muted">{item.author}</span>
                  <span className="font-mono text-[0.68rem]">
                    <span className="text-moss">+{item.charsAdded}</span> <span className="text-red-800">−{item.charsDeleted}</span> <span className="text-muted">· {item.wordCount} kata</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {diff.data ? (
            <DiffView before={diff.data.before} after={diff.data.after} className="max-h-[60vh]" />
          ) : (
            <div className="flex min-h-32 items-center justify-center">{diff.isFetching ? <LoaderCircle className="h-5 w-5 animate-spin" /> : null}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/riwayat" search={{ buku: bookId }} className="inline-block text-[0.78rem] font-medium text-accent-dark underline">
            Riwayat seluruh buku
          </Link>
          {canRestore && revisions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {old ? null : <span className="text-[0.76rem] text-muted">Pilih versi yang lebih lama untuk memulihkannya.</span>}
              <Button size="sm" disabled={restoring || !old} onClick={() => old && void restore(old)}>
                {restoring ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                Pulihkan versi ini
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
