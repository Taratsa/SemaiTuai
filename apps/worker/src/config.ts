export const workerConfig = {
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:56379",
  /** Pandoc reads these from disk; a compiled worker cannot hand it embedded files. */
  filterDir: process.env.FILTER_DIR ?? import.meta.dir,
  pandocBin: process.env.PANDOC_BIN ?? "pandoc",
  pdftoppmBin: process.env.PDFTOPPM_BIN ?? "pdftoppm",
  pdfinfoBin: process.env.PDFINFO_BIN ?? "pdfinfo",
  qpdfBin: process.env.QPDF_BIN ?? "qpdf",
  renderScaleTo: Number(process.env.PDF_RENDER_SCALE_TO ?? 2000),
  renderQuality: Number(process.env.PDF_RENDER_QUALITY ?? 84),
  ocr: {
    turboocr: { url: process.env.TURBOOCR_URL ?? "", key: process.env.TURBOOCR_API_KEY ?? "" },
    paddleocr: { url: process.env.PADDLEOCR_URL ?? "", key: process.env.PADDLEOCR_API_KEY ?? "" },
  },
  toolTimeoutMs: Number(process.env.WORKER_TOOL_TIMEOUT_MS ?? 180_000),
};
