import { BUILD_QUEUE, JOB_BUILD_EPUB, JOB_IMPORT_EPUB, JOB_RENDER_PDF } from "@semai-tuai/shared";
import { Queue, QueueEvents } from "bullmq";
import Redis from "ioredis";
import { config } from "./config";

// BullMQ on Bun must use the ioredis adapter; the bun-native Redis adapter
// has an open idle-worker reconnect bug after long Redis stalls.
export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: null });

export const pipelineQueue = new Queue(BUILD_QUEUE, { connection: redis });

// Blocking reads need their own connection.
const pipelineEvents = new QueueEvents(BUILD_QUEUE, { connection: new Redis(config.redisUrl, { maxRetriesPerRequest: null }) });

/** Queues an EPUB import and waits for it. Returns null if it is still running after `waitMs`. */
export async function importEpub(
  data: { uploadKey: string; organizationId: string; userId: string; filename: string; status: string },
  waitMs: number,
): Promise<{ bookId: string } | null> {
  await pipelineEvents.waitUntilReady();
  const job = await pipelineQueue.add(JOB_IMPORT_EPUB, data, { attempts: 1, removeOnComplete: 100, removeOnFail: 100 });
  try {
    return (await job.waitUntilFinished(pipelineEvents, waitMs)) as { bookId: string };
  } catch (error) {
    if (error instanceof Error && error.message.includes("timed out before finishing")) return null;
    throw error;
  }
}

export async function enqueueRenderPdf(bookId: string, sourceFileId: string): Promise<void> {
  await pipelineQueue.add(
    JOB_RENDER_PDF,
    { bookId, sourceFileId },
    {
      jobId: `render-${sourceFileId}`,
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}

export async function enqueueBuildEpub(buildId: string, bookId: string): Promise<void> {
  await pipelineQueue.add(
    JOB_BUILD_EPUB,
    { buildId, bookId },
    {
      jobId: `build-${buildId}`,
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 100,
    },
  );
}
