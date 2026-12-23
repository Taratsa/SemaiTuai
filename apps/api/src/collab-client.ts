import { config } from "./config";
import { HttpError } from "./http";

function post(pathname: string, body: unknown, timeoutMs = 5000): Promise<Response> {
  return fetch(`${config.collabInternalUrl}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-secret": config.internalSecret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/** Saves open chapters to Markdown revisions before they are read. */
export async function flushCollabChapters(chapterIds: string[]): Promise<void> {
  let response: Response;
  try {
    response = await post("/internal/flush", { chapterIds });
  } catch (error) {
    // The collab service may intentionally be offline; in that case no live
    // Yjs state exists and the committed Markdown revisions are already current.
    console.warn(
      "[api] collab flush unavailable, using committed revisions:",
      error instanceof Error ? error.message : error,
    );
    return;
  }
  if (!response.ok) {
    throw new HttpError(502, "Bab yang sedang disunting gagal disimpan lebih dulu. Coba lagi.");
  }
}

/** Writes `markdown` into the live chapter; with `expected`, only if it still reads that. */
export async function applyToCollabChapter(input: {
  chapterId: string;
  expected?: string;
  markdown: string;
  userId: string;
  submissionId?: string;
}): Promise<void> {
  // Longer than a flush: giving up on a write that then succeeds would report a false failure.
  const response = await post("/internal/apply", input, 30_000).catch(() => null);
  if (response?.status === 409) {
    throw new HttpError(409, "Bab berubah saat Anda meninjau. Periksa perbedaan terbaru, lalu coba lagi.");
  }
  if (!response?.ok) throw new HttpError(503, "Layanan kolaborasi gagal menerapkan perubahan");
}
