import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OCR_ENGINE_LABELS, type BookDetail, type OcrEngine } from "@semai-tuai/shared";
import { LoaderCircle, ScanText } from "lucide-react";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

/** OCR never starts on its own: a superadmin picks the engine and runs it here. */
export function OcrDialog({ open, onClose, book }: { open: boolean; onClose: () => void; book: BookDetail }) {
  const queryClient = useQueryClient();
  const engines = useQuery({ queryKey: ["ocr-engines"], enabled: open, queryFn: () => apiFetch<{ engines: OcrEngine[] }>("/api/ocr/engines") }).data?.engines;
  const [choice, setChoice] = useState<OcrEngine | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = book.sourceFile;
  const engine = choice ?? engines?.[0];
  const busy = source?.ocrStatus === "queued" || source?.ocrStatus === "running";

  async function run() {
    if (!engine) return;
    if (source?.ocrStatus === "done" && !window.confirm("OCR sudah pernah dijalankan. Hasil baru ditambahkan sebagai bab baru; bab lama tidak diubah. Lanjutkan?")) return;
    setSending(true);
    setError(null);
    try {
      await apiFetch(`/api/books/${book.id}/ocr`, { method: "POST", json: { engine } });
      await queryClient.invalidateQueries({ queryKey: ["book", book.id] });
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} kicker="Pindaian" title="Jalankan OCR" size="sm">
      <div className="space-y-4 p-6 text-[0.84rem] text-ink">
        {source?.status !== "ready" ? (
          <p>Unggah PDF dan tunggu sampai halaman selesai diproses.</p>
        ) : (
          <>
            <p className="text-muted">
              Teks dari {source.pageCount} halaman menjadi bab baru berupa Markdown mentah untuk dikoreksi. Teks yang sudah ada tidak diubah.
            </p>
            {engines?.length === 0 ? <p>Belum ada server OCR yang dikonfigurasi.</p> : null}
            <label className="block">
              <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Mesin OCR</span>
              <select className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3" value={engine ?? ""} disabled={busy} onChange={(event) => setChoice(event.target.value as OcrEngine)}>
                {engines?.map((item) => <option key={item} value={item}>{OCR_ENGINE_LABELS[item]}</option>)}
              </select>
            </label>
            <div role="status">
              {source.ocrStatus === "queued" ? "Menunggu antrean…" : null}
              {source.ocrStatus === "running" ? `Membaca halaman: ${source.ocrPagesDone} dari ${source.pageCount}` : null}
              {source.ocrStatus === "done" ? "OCR selesai. Bab hasil OCR ada di daftar bab." : null}
              {source.ocrStatus === "failed" ? <span className="text-red-800">{source.ocrError}</span> : null}
            </div>
            {error ? <p role="alert" className="text-red-800">{error}</p> : null}
            <Button onClick={() => void run()} disabled={!engine || busy || sending}>
              {busy || sending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
              Jalankan OCR
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
