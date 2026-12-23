import { handleAuthRequest } from "@semai-tuai/auth";
import { APP_NAME } from "@semai-tuai/shared";
import { debugEnabled } from "@semai-tuai/shared/log";
import { Hono } from "hono";
import { logger } from "hono/logger";
import { config } from "./config";
import { HttpError } from "./http";
import { assetRoutes } from "./routes/assets";
import { bookRoutes } from "./routes/books";
import { coverRoutes } from "./routes/cover";
import { dictionaryRoutes } from "./routes/dictionary";
import { ocrRoutes } from "./routes/ocr";
import { buildRoutes } from "./routes/builds";
import { publicRoutes } from "./routes/public";
import { historyRoutes } from "./routes/history";
import { guestRoutes } from "./routes/guest";
import { sessionRoutes } from "./routes/session";
import { sourceRoutes } from "./routes/sources";

// Default validation messages reach users through readJson.

export const app = new Hono();

if (debugEnabled) app.use(logger());
app.all("/api/auth/*", (c) => handleAuthRequest(c.req.raw));
app.route("/api", sessionRoutes);
app.route("/api", bookRoutes);
app.route("/api", coverRoutes);
app.route("/api", dictionaryRoutes);
app.route("/api", ocrRoutes);
app.route("/api", sourceRoutes);
app.route("/api", assetRoutes);
app.route("/api", buildRoutes);
app.route("/api", guestRoutes);
app.route("/api", historyRoutes);
app.route("/api", publicRoutes);

app.notFound((c) => c.json({ error: "Tidak ditemukan" }, 404));

app.onError((error, c) => {
  if (error instanceof HttpError) {
    return c.json({ error: error.message }, error.status);
  }
  console.error("[api] unhandled error", error);
  return c.json({ error: "Terjadi kesalahan pada server" }, 500);
});

const server = {
  hostname: config.host,
  port: config.apiPort,
  fetch: app.fetch,
  idleTimeout: 60,
  maxRequestBodySize: config.maxUploadBytes + 2 * 1024 * 1024,
};

// As PID 1 in a container, an unhandled signal is ignored until Docker kills the process,
// which also loses the CPU profile.
process.on("SIGTERM", () => process.exit(0));

console.log(`[api] ${APP_NAME} API listening on http://localhost:${config.apiPort}`);

export default server;
