import { useState } from "react";
import { assetContentUrl, assetIdFromSrc, MAX_IMAGE_BYTES, type AssetInfo, type CropFigureResponse } from "@semai-tuai/shared";
import { useEditorState, type Editor } from "@tiptap/react";
import { ImagePlus, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { readErrorMessage } from "../lib/utils";

/**
 * The open chapter's images. Alternative text is written straight into the shared
 * manuscript, so collaborators see it as it is typed.
 */
export function FiguresPanel({ editor, bookId, canAdd, onAdded }: { editor: Editor; bookId: string; canAdd: boolean; onAdded: (asset: AssetInfo) => void }) {
  const [busy, setBusy] = useState(false);
  const figures = useEditorState({
    editor,
    selector: ({ editor: instance }) => {
      const found: { pos: number; src: string; alt: string }[] = [];
      instance.state.doc.descendants((node, pos) => {
        if (node.type.name === "image") found.push({ pos, src: String(node.attrs.src), alt: String(node.attrs.alt ?? "") });
      });
      return found;
    },
  });

  async function upload(file: File) {
    if (file.size > MAX_IMAGE_BYTES) return void toast.error("Gambar maksimal 10 MB");
    setBusy(true);
    try {
      const { asset } = await apiFetch<CropFigureResponse>(`/api/books/${bookId}/assets`, { method: "POST", body: file });
      onAdded({ ...asset, alt: file.name.replace(/\.[^.]+$/, "").replace(/[\[\]]/g, "") });
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const show = (pos: number) => {
    const element = editor.view.nodeDOM(pos);
    if (element instanceof Element) element.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <div className="border-t border-line bg-surface">
      <details open={figures.length > 0 && figures.length <= 3}>
        <summary className="cursor-pointer px-4 py-1.5 text-[0.76rem] font-medium text-ink">Gambar di bab ini ({figures.length})</summary>
        <ul className="max-h-48 space-y-2 overflow-y-auto px-4 pb-2">
          {figures.map((figure, index) => (
            <li key={index} className="flex items-start gap-2">
              <button type="button" onClick={() => show(figure.pos)} aria-label={`Tampilkan gambar ${index + 1} di naskah`} className="shrink-0">
                <img src={assetContentUrl(assetIdFromSrc(figure.src) ?? "")} alt="" loading="lazy" className="h-14 w-14 rounded border border-line bg-paper object-contain" />
              </button>
              <textarea
                aria-label={`Teks alternatif gambar ${index + 1}`}
                placeholder="Teks alternatif: jelaskan isi gambar untuk pembaca layar"
                rows={2}
                value={figure.alt}
                onChange={(event) => {
                  // Brackets and line breaks would end the Markdown image early.
                  const alt = event.target.value.replace(/[\[\]]/g, "").replace(/\n/g, " ");
                  editor.commands.command(({ tr }) => {
                    tr.setNodeAttribute(figure.pos, "alt", alt);
                    return true;
                  });
                }}
                className="min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-2 py-1 text-[0.78rem] text-ink focus:border-accent focus:outline-none"
              />
            </li>
          ))}
        </ul>
      </details>
      {canAdd ? (
        <label className="mx-4 mb-2 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong px-3 text-[0.78rem] font-medium text-ink hover:bg-paper focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          Tambah gambar
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </label>
      ) : null}
    </div>
  );
}
