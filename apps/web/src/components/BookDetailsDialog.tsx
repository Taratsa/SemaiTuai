import { useState, type FormEvent } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { LANGUAGE_SUGGESTIONS, type BookDetail, type UpdateBookInput } from "@semai-tuai/shared";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

const FIELD =
  "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none";

export function formFromBook(book: BookDetail): UpdateBookInput {
  return {
    title: book.title,
    subtitle: book.subtitle,
    author: book.author,
    language: book.language,
    publisher: book.publisher,
    rights: book.rights,
    description: book.description,
  };
}

export function isBookFormDirty(form: UpdateBookInput, book: BookDetail): boolean {
  return (Object.keys(form) as (keyof UpdateBookInput)[]).some((key) => form[key] !== book[key]);
}

export async function updateBookDetails(queryClient: QueryClient, bookId: string, form: UpdateBookInput): Promise<void> {
  await apiFetch(`/api/books/${bookId}`, { method: "PATCH", json: form });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["book", bookId] }),
    queryClient.invalidateQueries({ queryKey: ["books"] }),
  ]);
}

export function BookDetailFields({
  form,
  onChange,
  disabled = false,
}: {
  form: UpdateBookInput;
  onChange: (form: UpdateBookInput) => void;
  disabled?: boolean;
}) {
  const languageOptions = LANGUAGE_SUGGESTIONS.some((item) => item.code === form.language)
    ? LANGUAGE_SUGGESTIONS
    : [{ code: form.language, label: form.language }, ...LANGUAGE_SUGGESTIONS];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Judul</span>
        <input
          className={FIELD}
          value={form.title}
          onChange={(event) => onChange({ ...form, title: event.target.value })}
          disabled={disabled}
          required
          maxLength={200}
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Subjudul</span>
        <input
          className={FIELD}
          value={form.subtitle}
          onChange={(event) => onChange({ ...form, subtitle: event.target.value })}
          disabled={disabled}
          maxLength={300}
          placeholder="Opsional"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Penulis</span>
        <input
          className={FIELD}
          value={form.author}
          onChange={(event) => onChange({ ...form, author: event.target.value })}
          disabled={disabled}
          maxLength={300}
          placeholder="Nama penulis"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Bahasa</span>
        <select
          className={FIELD}
          value={form.language}
          onChange={(event) => onChange({ ...form, language: event.target.value })}
          disabled={disabled}
        >
          {languageOptions.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label} ({item.code})
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Penerbit</span>
        <input
          className={FIELD}
          value={form.publisher}
          onChange={(event) => onChange({ ...form, publisher: event.target.value })}
          disabled={disabled}
          maxLength={200}
          placeholder="Opsional"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Hak cipta</span>
        <input
          className={FIELD}
          value={form.rights}
          onChange={(event) => onChange({ ...form, rights: event.target.value })}
          disabled={disabled}
          maxLength={300}
          placeholder="© 2026 …"
        />
      </label>
      <label className="block sm:col-span-2">
        <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">Deskripsi</span>
        <textarea
          className="min-h-20 w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
          value={form.description}
          onChange={(event) => onChange({ ...form, description: event.target.value })}
          disabled={disabled}
          maxLength={4000}
          placeholder="Deskripsi singkat buku (opsional)."
        />
      </label>
    </div>
  );
}

/** Edits a book's metadata. Mounted only while open, so the fields start from the current values. */
export function BookDetailsDialog({ book, onClose }: { book: BookDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(() => formFromBook(book));
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await updateBookDetails(queryClient, book.id, form);
      toast.success("Detail buku disimpan.");
      onClose();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
      setSaving(false);
    }
  }

  return (
    <Modal open onClose={onClose} kicker="Buku" title="Ubah detail buku" size="lg">
      <form onSubmit={(event) => void save(event)} className="space-y-4 p-6">
        <BookDetailFields form={form} onChange={setForm} />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={saving || !form.title.trim() || !isBookFormDirty(form, book)}>
            {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
            Simpan detail
          </Button>
        </div>
      </form>
    </Modal>
  );
}
