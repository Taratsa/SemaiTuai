import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { coverSvg, MAX_IMAGE_BYTES, type CoverDetails } from "@semai-tuai/shared";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { Button } from "./Button";

export function CoverSection({ bookId, coverUrl, details, canEdit }: { bookId: string; coverUrl: string | null; details: CoverDetails; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function change(init: RequestInit, message: string) {
    setBusy(true);
    try {
      await apiFetch(`/api/books/${bookId}/cover`, init);
      await queryClient.invalidateQueries({ queryKey: ["book", bookId] });
      toast.success(message);
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-wrap items-start gap-4">
      <img
        src={coverUrl ?? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(coverSvg(details))}`}
        alt="Pratinjau sampul"
        className="h-48 w-30 rounded-md border border-line object-contain shadow-sm"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="font-display text-[1.3rem] leading-tight font-semibold text-ink">Sampul EPUB</h3>
        <p className="text-[0.8rem] text-muted">
          {coverUrl ? "Memakai gambar yang diunggah." : "Dibuat otomatis dari judul, subjudul, penulis, dan penerbit."}
        </p>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-line-strong bg-surface px-3 text-[0.8rem] font-medium text-ink hover:bg-paper focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
              Unggah gambar
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  if (file.size > MAX_IMAGE_BYTES) return void toast.error("Gambar sampul maksimal 10 MB");
                  void change({ method: "PUT", body: file }, "Sampul diganti.");
                }}
              />
            </label>
            {coverUrl ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void change({ method: "DELETE" }, "Kembali ke sampul otomatis.")}>
                Pakai sampul otomatis
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
