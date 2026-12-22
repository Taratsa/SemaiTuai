import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { GuestLinkInfo, SubmissionReview, SubmissionStatus, SubmissionSummary } from "@semai-tuai/shared";
import { formatDateTime } from "@semai-tuai/shared";
import { diffLines } from "diff";
import { Check, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { cn, readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

const INPUT = "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none";

const STATUS_LABELS: Record<SubmissionStatus, string> = {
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

function Review({ id, onDone }: { id: string; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const review = useQuery({
    queryKey: ["submission", id],
    queryFn: () => apiFetch<SubmissionReview>(`/api/submissions/${id}`),
    gcTime: 0,
  });

  if (review.isError) return <p className="p-3 text-[0.8rem] text-red-800">{readErrorMessage(review.error)}</p>;
  if (!review.data) return <LoaderCircle className="m-3 h-4 w-4 animate-spin" />;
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
      {conflict ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[0.78rem] text-red-800">
          Bab ini diubah di bagian yang sama setelah tamu mulai menyunting. Menyetujui akan mengganti seluruh bab dengan
          versi tamu; baris merah di bawah akan hilang.
        </p>
      ) : null}
      <pre aria-label="Perubahan" className="max-h-72 overflow-auto rounded-lg border border-line bg-paper p-3 font-mono text-[0.72rem] leading-relaxed whitespace-pre-wrap">
        {diffLines(`${current}\n`, `${result}\n`).map((part, index) => (
          <span key={index} className={cn("block", part.added && "bg-moss-soft text-moss", part.removed && "bg-red-50 text-red-800 line-through", !part.added && !part.removed && "text-muted")}>
            {part.value.replace(/\n$/, "")}
          </span>
        ))}
      </pre>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Alasan penolakan" placeholder="Alasan, jika ditolak (opsional)" value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} className={cn(INPUT, "min-w-40 flex-1")} />
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void decide("reject")}>
          <X className="h-3.5 w-3.5" /> Tolak
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void decide("approve")}>
          <Check className="h-3.5 w-3.5" /> Setujui
        </Button>
      </div>
    </div>
  );
}

export function GuestsDialog({ open, onClose, bookId, publicContrib, publicListed, completed }: { open: boolean; onClose: () => void; bookId: string; publicContrib: boolean; publicListed: boolean; completed: boolean }) {
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [days, setDays] = useState(7);
  const [newUrl, setNewUrl] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const links = useQuery({
    queryKey: ["guest-links", bookId],
    queryFn: () => apiFetch<{ links: GuestLinkInfo[] }>(`/api/books/${bookId}/guest-links`),
    enabled: open,
  });
  const submissions = useQuery(submissionsQuery(bookId, open));
  const refreshLinks = () => queryClient.invalidateQueries({ queryKey: ["guest-links", bookId] });

  async function createLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const result = await apiFetch<{ token: string }>(`/api/books/${bookId}/guest-links`, {
        method: "POST",
        json: { label, days },
      });
      setNewUrl(`${window.location.origin}/guest/${result.token}`);
      setLabel("");
      await refreshLinks();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

  async function revoke(id: string) {
    try {
      await apiFetch(`/api/books/${bookId}/guest-links/${id}`, { method: "DELETE" });
      await refreshLinks();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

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
  const activeLinks = (links.data?.links ?? []).filter((link) => !link.revoked && new Date(link.expiresAt) > new Date());

  return (
    <Modal open={open} onClose={onClose} kicker="Penyuntingan tamu" title="Tautan dan tinjauan" size="lg">
      <div className="space-y-6 p-6">
        <section className="space-y-2 rounded-lg border border-line p-3">
          <h3 className="rule-label">Publikasi</h3>
          {[
            { key: "listed", on: publicListed, title: "Tampilkan di halaman publik", hint: "Judul, kemajuan, dan riwayat perubahan beserta nama muncul di /koleksi dan /riwayat." },
            { key: "open", on: publicContrib, title: "Buka untuk kontribusi umum", hint: "Siapa pun bisa membaca naskah dan pindaian serta mengusulkan perubahan." },
            { key: "completed", on: completed, title: "Tandai selesai", hint: "Pindah ke bagian Koleksi selesai." },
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
                {item.status === "pending" ? (
                  <Button variant="outline" size="sm" onClick={() => setOpenId(openId === item.id ? null : item.id)}>
                    {openId === item.id ? "Tutup" : "Tinjau"}
                  </Button>
                ) : (
                  <span className="rule-label">{STATUS_LABELS[item.status]}</span>
                )}
              </div>
              {openId === item.id && item.status === "pending" ? (
                <Review
                  id={item.id}
                  onDone={() => {
                    setOpenId(null);
                    void queryClient.invalidateQueries({ queryKey: ["submissions", bookId] });
                  }}
                />
              ) : null}
            </div>
          ))}
        </section>

        <section className="space-y-2">
          <h3 className="rule-label">Tautan tamu</h3>
          <form onSubmit={createLink} className="flex flex-wrap items-center gap-2">
            <input aria-label="Label tautan" placeholder="Untuk siapa? (opsional)" value={label} maxLength={100} onChange={(event) => setLabel(event.target.value)} className={cn(INPUT, "min-w-40 flex-1")} />
            <select aria-label="Masa berlaku tautan" value={days} onChange={(event) => setDays(Number(event.target.value))} className={INPUT}>
              <option value={1}>1 hari</option>
              <option value={7}>7 hari</option>
              <option value={30}>30 hari</option>
            </select>
            <Button type="submit" size="sm">Buat tautan</Button>
          </form>
          {newUrl ? (
            <div className="rounded-lg border border-moss/25 bg-moss-soft p-3 text-[0.78rem] text-ink">
              Salin sekarang; tautan ini hanya ditampilkan sekali.
              <input readOnly aria-label="Tautan tamu" value={newUrl} onFocus={(event) => event.target.select()} className={cn(INPUT, "mt-2 w-full font-mono text-[0.72rem]")} />
            </div>
          ) : null}
          {activeLinks.map((link) => (
            <div key={link.id} className="flex items-center justify-between gap-3 text-[0.8rem]">
              <span className="text-ink">{link.label || "Tautan tanpa nama"} <span className="text-muted">· kedaluwarsa {formatDateTime(link.expiresAt)}</span></span>
              <Button variant="ghost" size="sm" onClick={() => void revoke(link.id)}>Cabut</Button>
            </div>
          ))}
        </section>
      </div>
    </Modal>
  );
}
