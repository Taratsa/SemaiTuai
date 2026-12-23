import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SubmissionReview, SubmissionStatus, SubmissionSummary } from "@semai-tuai/shared";
import { formatDateTime } from "@semai-tuai/shared";
import { Check, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn, readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { DiffView } from "./DiffView";
import { Modal } from "./Modal";

const INPUT = "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none";

const STATUS_LABELS: Record<SubmissionStatus, string> = {
  draft: "Draf, belum dikirim",
  pending: "Menunggu tinjauan",
  approved: "Disetujui",
  rejected: "Ditolak",
};

export function submissionsQuery(bookId: string, enabled: boolean) {
  return {
    queryKey: ["submissions", bookId],
    queryFn: () => apiFetch<{ submissions: SubmissionSummary[] }>(`/api/books/${bookId}/submissions`),
    enabled,
    refetchInterval: 15_000,
  };
}

export function Review({ id, onDone, readOnly = false }: { id: string; onDone: () => void; readOnly?: boolean }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const review = useQuery({
    queryKey: ["submission", id],
    queryFn: () => apiFetch<SubmissionReview>(`/api/submissions/${id}`),
    gcTime: 0,
  });

  if (review.isError) return <p role="alert" className="p-3 text-[0.8rem] text-red-800">{readErrorMessage(review.error)}</p>;
  if (!review.data) {
    return (
      <p role="status" className="m-3 flex items-center gap-2 text-[0.78rem] text-muted">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        Memuat usulan…
      </p>
    );
  }
  const { current, result, conflict } = review.data;

  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    try {
      await apiFetch(`/api/submissions/${id}/review`, {
        method: "POST",
        json: decision === "approve" ? { decision, expectedCurrent: current } : { decision, note },
      });
      toast.success(decision === "approve" ? "Disetujui dan diterapkan ke bab." : "Ditolak.");
      onDone();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
      await review.refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-line p-3">
      {conflict && !readOnly ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[0.78rem] text-red-800">
          Bab ini diubah di bagian yang sama setelah tamu mulai menyunting. Menyetujui akan mengganti seluruh bab dengan
          versi tamu; baris merah di bawah akan hilang.
        </p>
      ) : null}
      <DiffView before={current} after={result} className="max-h-72" />
      {readOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <input aria-label="Alasan penolakan" placeholder="Alasan, jika ditolak (opsional)" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} className={cn(INPUT, "min-w-40 flex-1")} />
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void decide("reject")}>
            <X className="h-3.5 w-3.5" /> Tolak
          </Button>
          <Button size="sm" disabled={busy} onClick={() => void decide("approve")}>
            <Check className="h-3.5 w-3.5" /> Setujui
          </Button>
        </div>
      )}
    </div>
  );
}

export function GuestsDialog({ open, onClose, bookId, publicContrib, publicListed, completed }: { open: boolean; onClose: () => void; bookId: string; publicContrib: boolean; publicListed: boolean; completed: boolean }) {
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);
  const submissions = useQuery(submissionsQuery(bookId, open));
  const list = submissions.data?.submissions ?? [];

  async function publish(change: { listed?: boolean; open?: boolean; completed?: boolean }) {
    if (change.listed && !window.confirm("Judul, keterangan, dan nama para penyunting buku ini akan terlihat oleh siapa pun di internet. Lanjutkan?")) return;
    if (change.open && !window.confirm("Siapa pun di internet akan dapat membaca naskah dan pindaian buku ini. Lanjutkan?")) return;
    try {
      await apiFetch(`/api/books/${bookId}/collection`, { method: "PUT", json: change });
      await queryClient.invalidateQueries({ queryKey: ["book", bookId] });
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

  return (
    <Modal open={open} onClose={onClose} kicker="Tamu dan penyunting" title="Tinjauan dan publikasi" size="lg">
      <div className="space-y-6 p-6">
        <section className="space-y-2 rounded-lg border border-line p-3">
          <h3 className="rule-label">Publikasi</h3>
          {[
            { key: "listed", on: publicListed, title: "Tampilkan di halaman publik", hint: "Judul, kemajuan, dan riwayat perubahan beserta nama muncul di /koleksi dan /riwayat." },
            { key: "open", on: publicContrib, title: "Buka untuk kontribusi umum", hint: "Siapa pun bisa membaca naskah dan pindaian serta mengusulkan perubahan." },
            { key: "completed", on: completed, title: "Tandai selesai", hint: "Tampil di halaman Hasil Kerja." },
          ].map((item) => (
            <label key={item.key} className="flex items-start gap-3 text-[0.82rem] text-ink">
              <input type="checkbox" className="mt-1" checked={item.on} onChange={(event) => void publish({ [item.key]: event.target.checked })} />
              <span>{item.title}<span className="block text-muted">{item.hint}</span></span>
            </label>
          ))}
        </section>
        <section className="space-y-2">
          <h3 className="rule-label">Menunggu tinjauan dan riwayat</h3>
          {list.length === 0 ? <p className="text-[0.82rem] text-muted">Belum ada kiriman.</p> : null}
          {list.map((item) => (
            <div key={item.id} className="rounded-lg border border-line">
              <div className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0 text-[0.82rem]">
                  <div className="font-medium text-ink">{item.guestName} · {item.chapterTitle}</div>
                  <div className="truncate text-muted">{formatDateTime(item.createdAt)}{item.note ? ` · ${item.note}` : ""}</div>
                </div>
                {item.status === "draft" ? <span className="rule-label ml-auto">{STATUS_LABELS.draft}</span> : null}
                 {item.status === "pending" || item.status === "draft" ? (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-expanded={openId === item.id}
                    onClick={() => setOpenId(openId === item.id ? null : item.id)}
                  >
                    {openId === item.id ? "Tutup" : item.status === "draft" ? "Lihat" : "Tinjau"}
                  </Button>
                ) : (
                  <span className="rule-label">{STATUS_LABELS[item.status]}</span>
                )}
              </div>
              {openId === item.id && (item.status === "pending" || item.status === "draft") ? (
                <Review
                  id={item.id}
                  readOnly={item.status === "draft"}
                  onDone={() => {
                    setOpenId(null);
                    void queryClient.invalidateQueries({ queryKey: ["submissions", bookId] });
                    void queryClient.invalidateQueries({ queryKey: ["reviews"] });
                  }}
                />
              ) : null}
            </div>
          ))}
        </section>

      </div>
    </Modal>
  );
}
