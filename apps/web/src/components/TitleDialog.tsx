import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { BookDetail } from "@semai-tuai/shared";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

/** Renames a book. Mounted only while open, so the field starts from the current title. */
export function TitleDialog({ book, onClose }: { book: BookDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(book.title);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      // The update replaces every detail, so the others are sent back unchanged.
      const { subtitle, author, language, publisher, rights, description } = book;
      await apiFetch(`/api/books/${book.id}`, { method: "PATCH", json: { title, subtitle, author, language, publisher, rights, description } });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["book", book.id] }),
        queryClient.invalidateQueries({ queryKey: ["books"] }),
      ]);
      toast.success("Judul buku disimpan.");
      onClose();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} kicker="Buku" title="Ubah judul">
      <form onSubmit={(event) => void save(event)} className="space-y-3 p-4">
        <label className="block">
          <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Judul</span>
          <input
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-[0.9rem] text-ink"
          />
        </label>
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={saving || !title.trim() || title.trim() === book.title}>
            {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
            Simpan judul
          </Button>
        </div>
      </form>
    </Modal>
  );
}
