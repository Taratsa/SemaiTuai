export const config = {
  host: process.env.BIND_HOST ?? "127.0.0.1",
  apiPort: Number(process.env.API_PORT ?? 3401),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5273",
  maxUploadBytes: Number(process.env.MAX_UPLOAD_BYTES ?? 500 * 1024 * 1024),
  collabInternalUrl: process.env.COLLAB_INTERNAL_URL ?? "http://127.0.0.1:3402",
  internalSecret: process.env.INTERNAL_SECRET ?? "",
  ocrUrls: { turboocr: process.env.TURBOOCR_URL ?? "", paddleocr: process.env.PADDLEOCR_URL ?? "" },
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:56379",
};
