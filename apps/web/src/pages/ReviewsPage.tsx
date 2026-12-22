import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { formatDateTime, type ProposerRole } from "@semai-tuai/shared";
import { ROLE_LABELS, ROLES } from "@semai-tuai/shared/permissions";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/Button";
import { Review } from "../components/GuestsDialog";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { useReviews } from "../lib/queries";
import { readErrorMessage } from "../lib/utils";
import { PublicShell } from "./PublicShell";

const CARD = "rounded-lg border border-line bg-surface";

const PROPOSER_LABELS: Record<ProposerRole, string> = { guest: "Tamu", ...ROLE_LABELS };
/** Always offered; editor roles only appear if such a proposal is actually waiting. */
const COMMON_PROPOSERS: ProposerRole[] = ["guest", "contributor"];

export function ReviewsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session, isPending } = authClient.useSession();
  const reviews = useReviews(Boolean(session));
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProposerRole | null>(null);

  useEffect(() => {
    if (!isPending && !session) void navigate({ to: "/login", search: { next: "/tinjauan" } });
  }, [isPending, session, navigate]);

  const refresh = () => {
    setOpenId(null);
    void queryClient.invalidateQueries({ queryKey: ["reviews"] });
    void queryClient.invalidateQueries({ queryKey: ["submissions"] });
    void queryClient.invalidateQueries({ queryKey: ["books"] });
  };

  async function decideBook(id: string, approve: boolean) {
    if (!approve && !window.confirm("Tolak dan hapus buku usulan ini beserta isinya?")) return;
    try {
      await apiFetch(approve ? `/api/books/${id}/approve` : `/api/books/${id}`, { method: approve ? "POST" : "DELETE" });
      toast.success(approve ? "Buku disetujui." : "Buku ditolak dan dihapus.");
      refresh();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  }

  const data = reviews.data;
  const all = [...(data?.books ?? []), ...(data?.submissions ?? [])];
  const matches = (item: { role: ProposerRole }) => filter === null || item.role === filter;
  const books = data?.books.filter(matches) ?? [];
  const submissions = data?.submissions.filter(matches) ?? [];
  const filters = [
    { role: null, label: "Semua", count: all.length },
    ...(["guest", ...ROLES] as ProposerRole[])
      .map((role) => ({ role, label: PROPOSER_LABELS[role], count: all.filter((item) => item.role === role).length }))
      .filter((item) => item.count > 0 || item.role === filter || COMMON_PROPOSERS.includes(item.role)),
  ];
  return (
    <PublicShell title="Tinjauan" intro="Usulan perubahan dan buku baru yang menunggu keputusan Anda. Tidak ada yang masuk ke naskah sebelum disetujui.">
      {reviews.isPending ? <p role="status" className="mt-8 text-sm text-muted">Memuat antrean tinjauan…</p> : null}
      {reviews.isError ? <p role="alert" className="mt-8 text-sm text-red-800">{readErrorMessage(reviews.error)}</p> : null}
      {data && !data.canReview ? <p className="mt-8 text-sm text-muted">Hanya editor yang dapat meninjau.</p> : null}
      {data?.canReview ? (
        <div className="mt-8 space-y-8">
          <div role="group" aria-label="Saring menurut peran pengusul" className="flex flex-wrap gap-2">
            {filters.map((item) => (
              <Button key={item.label} size="sm" variant={filter === item.role ? "primary" : "outline"} aria-pressed={filter === item.role} onClick={() => setFilter(item.role)}>
                {item.label} ({item.count})
              </Button>
            ))}
          </div>
          {books.length > 0 ? (
            <section className="space-y-2">
              <h2 className="rule-label">Buku baru ({books.length})</h2>
              {books.map((book) => (
                <div key={book.id} className={`${CARD} flex flex-wrap items-center justify-between gap-3 p-3`}>
                  <div className="min-w-0 text-[0.84rem]">
                    <Link to="/books/$bookId" params={{ bookId: book.id }} className="font-medium text-ink hover:underline">{book.title}</Link>
                    <div className="text-muted">{book.proposedBy} ({PROPOSER_LABELS[book.role]}) · {formatDateTime(book.createdAt)}</div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => void decideBook(book.id, false)}><X className="h-3.5 w-3.5" /> Tolak</Button>
                    <Button size="sm" onClick={() => void decideBook(book.id, true)}><Check className="h-3.5 w-3.5" /> Setujui</Button>
                  </div>
                </div>
              ))}
            </section>
          ) : null}
          <section className="space-y-2">
            <h2 className="rule-label">Usulan perubahan ({submissions.length})</h2>
            {submissions.length === 0 ? <p className="text-sm text-muted">Tidak ada usulan yang menunggu.</p> : null}
            {submissions.map((item) => (
              <div key={item.id} className={CARD}>
                <div className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0 text-[0.84rem]">
                    <div className="font-medium text-ink">{item.guestName} <span className="font-normal text-muted">({PROPOSER_LABELS[item.role]})</span> · {item.chapterTitle}{item.chapterId ? "" : " (bab baru)"}</div>
                    <div className="truncate text-muted">
                      <Link to="/books/$bookId" params={{ bookId: item.bookId }} className="hover:underline">{item.bookTitle}</Link> · {formatDateTime(item.createdAt)}{item.note ? ` · ${item.note}` : ""}
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-expanded={openId === item.id}
                    onClick={() => setOpenId(openId === item.id ? null : item.id)}
                  >
                    {openId === item.id ? "Tutup" : "Tinjau"}
                  </Button>
                </div>
                {openId === item.id ? <Review id={item.id} onDone={refresh} /> : null}
              </div>
            ))}
          </section>
        </div>
      ) : null}
    </PublicShell>
  );
}
