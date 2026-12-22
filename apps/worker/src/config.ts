export const workerConfig = {
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:56379",
  pandocBin: process.env.PANDOC_BIN ?? "pandoc",
  pdftoppmBin: process.env.PDFTOPPM_BIN ?? "pdftoppm",
  pdfinfoBin: process.env.PDFINFO_BIN ?? "pdfinfo",
  qpdfBin: process.env.QPDF_BIN ?? "qpdf",
  renderScaleTo: Number(process.env.PDF_RENDER_SCALE_TO ?? 2000),
  renderQuality: Number(process.env.PDF_RENDER_QUALITY ?? 84),
  toolTimeoutMs: Number(process.env.WORKER_TOOL_TIMEOUT_MS ?? 180_000),
};
