import {
  BUILD_QUEUE,
  JOB_BUILD_EPUB,
  JOB_IMPORT_EPUB,
  JOB_OCR,
  JOB_RENDER_PDF,
} from "@semai-tuai/shared";
import { client } from "@semai-tuai/db";
import { Worker } from "bullmq";
import Redis from "ioredis";
import { processBuildEpub } from "./build-epub";
import { processImportEpub } from "./import-epub";
import { workerConfig } from "./config";
import { processOcr } from "./ocr";
import { processRenderPdf } from "./render-pdf";
import { warmEpubValidator } from "./validate-epub";

// BullMQ on Bun uses the ioredis adapter. The bun-native adapter has an open
// idle-worker reconnect bug after prolonged Redis stalls.
const redis = new Redis(workerConfig.redisUrl, { maxRetriesPerRequest: null });

const worker = new Worker(
  BUILD_QUEUE,
  async (job) => {
    console.log(`[worker] start ${job.name} (${job.id ?? "no-id"})`);
    if (job.name === JOB_RENDER_PDF) return processRenderPdf(job);
    if (job.name === JOB_BUILD_EPUB) return processBuildEpub(job);
    if (job.name === JOB_IMPORT_EPUB) return processImportEpub(job);
    if (job.name === JOB_OCR) return processOcr(job);
    throw new Error(`Jenis tugas tidak dikenal: ${job.name}`);
  },
  {
    connection: redis,
    concurrency: 1,
  },
);

worker.on("completed", (job) => {
  console.log(`[worker] completed ${job.name} (${job.id ?? "no-id"})`);
});

worker.on("failed", (job, error) => {
  console.error(`[worker] failed ${job?.name ?? "job"} (${job?.id ?? "no-id"}): ${error.message}`);
});

worker.on("error", (error) => {
  console.error("[worker] queue error", error);
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    await worker.close();
    await redis.quit();
    await client.close();
  } catch (error) {
    console.error("[worker] shutdown error", error);
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log("[worker] semai-tuai worker listening for PDF and EPUB jobs");

const warmStart = performance.now();
warmEpubValidator()
  .then(() => console.log(`[worker] EPUBCheck engine ready in ${Math.round(performance.now() - warmStart)}ms`))
  .catch((error) => console.error("[worker] EPUBCheck warm-up failed", error));
