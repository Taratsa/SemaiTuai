import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { CropFigureInput, PageInfo, SourceFileInfo } from "@semai-tuai/shared";
import { formatBytes } from "@semai-tuai/shared";
import {
  ChevronLeft,
  ChevronRight,
  Crop,
  Download,
  FileUp,
  ImageIcon,
  LoaderCircle,
  Minus,
  Plus,
  ScanLine,
  X,
} from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./Button";

interface DragRect {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export interface ScanPaneProps {
  pageUrl: (pageNumber: number, variant: "image" | "thumb") => string;
  /** Original PDF download; omitted for guests. */
  sourceHref?: string;
  sourceFile: SourceFileInfo | null;
  pages: PageInfo[];
  activePage: number;
  onActivePageChange: (page: number) => void;
  canEdit: boolean;
  onUpload: (file: File, onProgress: (fraction: number) => void) => Promise<void>;
  uploading: boolean;
  uploadProgress: number | null;
  uploadError: string | null;
  cropMode: boolean;
  onToggleCrop: () => void;
  onCrop: (input: CropFigureInput) => Promise<void>;
  cropping: boolean;
  cropError: string | null;
}

const ZOOM_STEPS = [0.75, 1, 1.25, 1.5, 1.85, 2.25];

function UploadDropzone({
  onUpload,
  uploading,
  uploadProgress,
  uploadError,
  canEdit,
  compact = false,
}: {
  onUpload: ScanPaneProps["onUpload"];
  uploading: boolean;
  uploadProgress: number | null;
  uploadError: string | null;
  canEdit: boolean;
  compact?: boolean;
}) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pick = (file: File | undefined | null) => {
    if (!file || uploading || !canEdit) return;
    void onUpload(file, () => {});
  };

  if (!canEdit) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-paper text-muted">
          <FileUp className="h-5 w-5" />
        </div>
        <p className="font-display text-[1.3rem] text-ink">Belum ada pindaian</p>
        <p className="max-w-xs text-[0.84rem] leading-relaxed text-muted">
          Editor perlu mengunggah PDF sumber agar pindaian tampil di sini.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full items-center justify-center p-5 sm:p-8">
      <div
        onDragEnter={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          if (event.currentTarget === event.target) setDragActive(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragActive(false);
          pick(event.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex w-full flex-col items-center rounded-2xl border border-dashed px-6 text-center transition-colors",
          compact ? "py-8" : "max-w-md py-12",
          dragActive ? "border-accent bg-accent-soft/70" : "border-line-strong bg-surface/70",
          uploading && "pointer-events-none opacity-80",
        )}
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-surface shadow-[0_10px_24px_-12px_rgba(29,26,22,0.6)]">
          {uploading ? <LoaderCircle className="h-6 w-6 animate-spin" /> : <ScanLine className="h-6 w-6" />}
        </div>
        <h3 className="mt-5 font-display text-[1.65rem] leading-tight font-medium tracking-tight text-ink">
          {uploading ? "Mengirim pindaian Anda…" : "Unggah PDF hasil pindaian"}
        </h3>
        <p className="mt-2 max-w-sm text-[0.85rem] leading-relaxed text-ink-soft">
          {uploading
            ? "Biarkan tab ini terbuka selama berkas disimpan ke server."
            : "Setiap halaman diubah menjadi gambar web yang tajam, sehingga naskah dapat berdampingan dengannya."}
        </p>

        {uploading ? (
          <div className="mt-6 w-full max-w-xs">
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${Math.round((uploadProgress ?? 0) * 100)}%` }}
              />
            </div>
            <div className="mt-2 font-mono text-[0.68rem] tracking-wide text-muted">
              {Math.round((uploadProgress ?? 0) * 100)}% terunggah
            </div>
          </div>
        ) : (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              tabIndex={-1}
              aria-label="Berkas PDF untuk diunggah"
              onChange={(event) => {
                pick(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
              <Button onClick={() => inputRef.current?.click()}>
                <FileUp className="h-4 w-4" />
                Pilih PDF
              </Button>
              <span className="text-[0.78rem] text-muted">atau letakkan di sini</span>
            </div>
            <p className="mt-4 text-[0.72rem] text-muted">Hanya PDF · maksimal 500 MB · tersimpan di penyimpanan server</p>
          </>
        )}

        {uploadError ? (
          <div role="alert" className="mt-4 w-full rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-left text-[0.8rem] text-red-800">
            {uploadError}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function ScanPane({
  pageUrl,
  sourceHref,
  sourceFile,
  pages,
  activePage,
  onActivePageChange,
  canEdit,
  onUpload,
  uploading,
  uploadProgress,
  uploadError,
  cropMode,
  onToggleCrop,
  onCrop,
  cropping,
  cropError,
}: ScanPaneProps) {
  const [zoom, setZoom] = useState(1);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [drag, setDrag] = useState<DragRect | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  const totalPages = pages.length;
  const safePage = totalPages > 0 ? Math.min(Math.max(activePage, 1), totalPages) : 1;
  const currentPage = pages.find((page) => page.pageNumber === safePage) ?? pages[0] ?? null;
  const pageNumber = currentPage?.pageNumber ?? safePage;
  const ready = sourceFile?.status === "ready" && totalPages > 0;

  useEffect(() => {
    setImageLoaded(false);
    setImageFailed(false);
  }, [pageNumber, sourceFile?.id]);

  useEffect(() => {
    if (!cropMode) setDrag(null);
  }, [cropMode]);

  useEffect(() => {
    if (!cropMode) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !cropping) onToggleCrop();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cropMode, cropping, onToggleCrop]);

  if (!sourceFile) {
    return (
      <UploadDropzone
        onUpload={onUpload}
        uploading={uploading}
        uploadProgress={uploadProgress}
        uploadError={uploadError}
        canEdit={canEdit}
      />
    );
  }

  if (sourceFile.status === "failed") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto p-5">
        <div role="alert" className="w-full max-w-md rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[0.82rem] leading-relaxed text-red-800">
          <div className="font-semibold">PDF ini tidak dapat diproses.</div>
          <div className="mt-1 break-words">{sourceFile.error || "Berkas mungkin rusak atau dilindungi kata sandi."}</div>
        </div>
        <UploadDropzone
          compact
          onUpload={onUpload}
          uploading={uploading}
          uploadProgress={uploadProgress}
          uploadError={uploadError}
          canEdit={canEdit}
        />
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <div className="relative flex h-40 w-28 items-center justify-center overflow-hidden rounded-md border border-line bg-surface shadow-[0_16px_35px_-22px_rgba(29,26,22,0.5)]">
          <ImageIcon className="h-7 w-7 text-line-strong" />
          <div className="absolute inset-x-0 top-0 h-14 animate-[scan-sweep_2.4s_ease-in-out_infinite] bg-gradient-to-b from-transparent via-accent/25 to-transparent" />
        </div>
        <div className="mt-6 inline-flex items-center gap-2 font-display text-[1.45rem] font-medium text-ink">
          <LoaderCircle className="h-4 w-4 animate-spin text-accent" />
          Memproses pindaian
        </div>
        <p className="mt-2 max-w-xs text-[0.84rem] leading-relaxed text-ink-soft">
          {sourceFile.originalName} · {formatBytes(sourceFile.byteSize)}
          {sourceFile.pageCount > 0 ? ` · ${sourceFile.pageCount} halaman` : ""}
        </p>
        <p className="mt-3 max-w-sm text-[0.78rem] leading-relaxed text-muted">
          Sistem memeriksa PDF dan mengubah setiap halaman menjadi gambar web. Panel ini diperbarui otomatis.
        </p>
        <style>{`@keyframes scan-sweep { 0% { transform: translateY(-56px); } 50% { transform: translateY(170px); } 100% { transform: translateY(-56px); } }`}</style>
      </div>
    );
  }

  const zoomIndex = ZOOM_STEPS.findIndex((step) => step === zoom);
  const canZoomOut = zoomIndex > 0;
  const canZoomIn = zoomIndex < ZOOM_STEPS.length - 1;

  const adjustZoom = (direction: -1 | 1) => {
    const nextIndex = Math.min(Math.max((zoomIndex === -1 ? 1 : zoomIndex) + direction, 0), ZOOM_STEPS.length - 1);
    setZoom(ZOOM_STEPS[nextIndex] ?? 1);
  };

  const normalizedPoint = (event: PointerEvent<HTMLDivElement>) => {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
  };

  const selection = drag
    ? {
        left: Math.min(drag.startX, drag.currentX),
        top: Math.min(drag.startY, drag.currentY),
        width: Math.abs(drag.currentX - drag.startX),
        height: Math.abs(drag.currentY - drag.startY),
      }
    : null;

  const finishDrag = async (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const point = normalizedPoint(event);
    const start = { x: drag.startX, y: drag.startY };
    setDrag(null);
    const x = Math.min(start.x, point.x);
    const y = Math.min(start.y, point.y);
    const width = Math.abs(point.x - start.x);
    const height = Math.abs(point.y - start.y);
    if (width < 0.025 || height < 0.025) return;
    await onCrop({
      pageNumber,
      x,
      y,
      width,
      height,
      alt: `Pindaian dari halaman ${pageNumber}`,
      caption: "",
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper-deep/45">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/70 px-3 py-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Halaman sebelumnya"
            disabled={pageNumber <= 1}
            onClick={() => onActivePageChange(pageNumber - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[6.8rem] text-center font-mono text-[0.72rem] tracking-[0.08em] text-ink-soft uppercase">
            Pindaian {String(pageNumber).padStart(2, "0")} / {String(totalPages).padStart(2, "0")}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Halaman berikutnya"
            disabled={pageNumber >= totalPages}
            onClick={() => onActivePageChange(pageNumber + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Perkecil" disabled={!canZoomOut} onClick={() => adjustZoom(-1)}>
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            title="Pas dengan panel"
            aria-label={`${Math.round(zoom * 100)}% — pas dengan panel`}
            className="min-w-[3rem] rounded-md px-1.5 py-1 font-mono text-[0.69rem] text-ink-soft transition-colors hover:bg-paper"
          >
            {Math.round(zoom * 100)}%
          </button>
          <Button variant="ghost" size="icon" aria-label="Perbesar" disabled={!canZoomIn} onClick={() => adjustZoom(1)}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <span className="mx-1 h-5 w-px bg-line" />
          {canEdit ? (
            <Button
              variant={cropMode ? "primary" : "ghost"}
              size="sm"
              onClick={onToggleCrop}
              disabled={cropping || !currentPage}
              className="h-8 px-2.5 text-[0.75rem]"
            >
              {cropping ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : cropMode ? <X className="h-3.5 w-3.5" /> : <Crop className="h-3.5 w-3.5" />}
              {cropMode ? "Batal" : "Potong gambar"}
            </Button>
          ) : null}
          {sourceHref ? (
            <a
              href={sourceHref}
              title="Unduh PDF asli"
              aria-label="Unduh PDF asli"
              className="flex h-8 w-8 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-paper hover:text-ink"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          ) : null}
        </div>
      </div>

      {cropMode ? (
        <div className="flex items-center gap-2 border-b border-accent/20 bg-accent-soft px-4 py-2 text-[0.78rem] text-accent-dark">
          <Crop className="h-3.5 w-3.5 shrink-0" />
          <span>Seret kotak di sekeliling gambar yang ingin dimasukkan ke naskah. Tekan Esc untuk batal.</span>
        </div>
      ) : null}
      {cropError ? (
        <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-[0.8rem] text-red-800">{cropError}</div>
      ) : null}

      <div role="region" aria-label="Area pindaian" tabIndex={0} className="min-h-0 flex-1 overflow-auto">
        <div className="flex min-h-full min-w-full justify-center p-4 sm:p-6">
          <div
            className="relative h-fit shrink-0"
            style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? "100%" : "none" }}
          >
            <div
              ref={surfaceRef}
              className="relative overflow-hidden rounded-sm bg-surface shadow-[0_24px_55px_-32px_rgba(29,26,22,0.6)] ring-1 ring-ink/10"
              style={{ aspectRatio: currentPage ? `${currentPage.width} / ${currentPage.height}` : undefined }}
            >
              {!imageLoaded && !imageFailed ? (
                <div className="absolute inset-0 flex items-center justify-center bg-surface">
                  <LoaderCircle className="h-5 w-5 animate-spin text-line-strong" />
                </div>
              ) : null}
              {imageFailed ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-surface p-6 text-center text-[0.82rem] text-muted">
                  <ImageIcon className="h-6 w-6 text-line-strong" />
                  Gambar halaman ini tidak dapat dimuat.
                </div>
              ) : (
                <img
                  key={`${sourceFile.id}-${pageNumber}`}
                  src={`${pageUrl(pageNumber, "image")}?v=${sourceFile.id}`}
                  alt={`Pindaian halaman ${pageNumber}`}
                  draggable={false}
                  onLoad={() => setImageLoaded(true)}
                  onError={() => setImageFailed(true)}
                  className={cn(
                    "block h-auto w-full select-none transition-opacity duration-200",
                    imageLoaded ? "opacity-100" : "opacity-0",
                  )}
                />
              )}

              {cropMode ? (
                <div
                  className="absolute inset-0 cursor-crosshair touch-none"
                  onPointerDown={(event) => {
                    if (cropping) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    const point = normalizedPoint(event);
                    setDrag({ startX: point.x, startY: point.y, currentX: point.x, currentY: point.y });
                  }}
                  onPointerMove={(event) => {
                    if (!drag) return;
                    const point = normalizedPoint(event);
                    setDrag({ ...drag, currentX: point.x, currentY: point.y });
                  }}
                  onPointerUp={(event) => {
                    void finishDrag(event);
                  }}
                  onPointerCancel={() => setDrag(null)}
                >
                  {selection ? (
                    <div
                      className="pointer-events-none absolute border-2 border-accent bg-accent/12 shadow-[0_0_0_9999px_rgba(29,26,22,0.38)]"
                      style={{
                        left: `${selection.left * 100}%`,
                        top: `${selection.top * 100}%`,
                        width: `${selection.width * 100}%`,
                        height: `${selection.height * 100}%`,
                      }}
                    />
                  ) : null}
                  {cropping ? (
                    <div className="absolute inset-0 flex items-center justify-center bg-surface/55">
                      <span className="inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-2 text-[0.78rem] font-medium text-surface shadow-lg">
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        Mengambil gambar…
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-line bg-surface/75 px-3 py-2.5">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {pages.map((page) => {
            const active = page.pageNumber === pageNumber;
            return (
              <button
                key={page.pageNumber}
                type="button"
                onClick={() => onActivePageChange(page.pageNumber)}
                aria-label={`Buka halaman ${page.pageNumber}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative h-[4.4rem] w-[3.25rem] shrink-0 overflow-hidden rounded-[3px] border bg-surface transition-[border-color,transform,box-shadow]",
                  active
                    ? "border-accent ring-2 ring-accent/25"
                    : "border-line hover:-translate-y-0.5 hover:border-line-strong",
                )}
              >
                <img
                  src={`${pageUrl(page.pageNumber, "thumb")}?v=${sourceFile.id}`}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-1 bottom-1 rounded bg-ink/75 px-1 py-px font-mono text-[0.56rem] leading-tight text-surface">
                  {page.pageNumber}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
