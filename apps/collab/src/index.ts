import { timingSafeEqual } from "node:crypto";
import { Hocuspocus } from "@hocuspocus/server";
import { verifyCollabToken } from "@semai-tuai/auth/tokens";
import { jsonToMarkdown, markdownToJson, replaceYDocMarkdown, yDocToMarkdown } from "@semai-tuai/editor-schema";
import { chapterIdFromDocName, docNameForChapter } from "@semai-tuai/shared";
import type { Peer } from "crossws";
import crossws from "crossws/adapters/bun";
import * as Y from "yjs";
import { z } from "zod";
import { collabConfig } from "./config";
import { authorizeChapter, loadDocument, persistDocument, type CollabContext } from "./persistence";

const activeDocs = new Map<string, Y.Doc>();

const applyRequestSchema = z.object({
  chapterId: z.uuid(),
  expected: z.string(),
  markdown: z.string(),
  userId: z.string(),
  submissionId: z.uuid(),
});

const hocuspocus = new Hocuspocus<CollabContext>({
  name: "semai-tuai-collab",
  debounce: collabConfig.debounce,
  maxDebounce: collabConfig.maxDebounce,
  timeout: 60000,

  async onAuthenticate({ documentName, token, connectionConfig }) {
    const payload = verifyCollabToken(token);
    if (!payload) throw new Error("Tidak diizinkan");
    const context = await authorizeChapter(documentName, payload.sub);
    connectionConfig.readOnly = context.readOnly;
    return context;
  },

  async onLoadDocument({ documentName, document }) {
    await loadDocument(documentName, document);
    activeDocs.set(documentName, document);
    return document;
  },

  async onStoreDocument({ documentName, document, lastContext }) {
    await persistDocument(documentName, document, lastContext?.userId ?? null);
  },

  async afterUnloadDocument({ documentName }) {
    activeDocs.delete(documentName);
  },
});

// Access is checked on connect; re-check so disabled accounts and changed roles lose open sessions too.
setInterval(async () => {
  for (const [documentName, document] of hocuspocus.documents) {
    for (const connection of document.getConnections()) {
      const context = connection.context as CollabContext;
      if (!context?.userId) continue;
      const fresh = await authorizeChapter(documentName, context.userId).catch(() => null);
      if (!fresh || fresh.readOnly !== context.readOnly) {
        connection.readOnly = true;
        connection.close({ code: 4403, reason: "Hak akses berubah" });
      }
    }
  }
}, 15_000);

interface CollabSocketHandle {
  handleMessage(update: Uint8Array): void;
  handleClose(event?: { code?: number; reason?: string }): void;
  touch(): void;
}

const connections = new WeakMap<Peer, CollabSocketHandle>();

const ws = crossws({
  hooks: {
    open(peer) {
      const wsLike = {
        get readyState() {
          return peer.websocket.readyState ?? 3;
        },
        send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
          peer.send(data);
        },
        close(code?: number, reason?: string) {
          peer.close(code, reason);
        },
      };
      connections.set(peer, hocuspocus.handleConnection(wsLike, peer.request));
    },
    message(peer, message) {
      connections.get(peer)?.handleMessage(message.uint8Array());
    },
    pong(peer) {
      connections.get(peer)?.touch();
    },
    close(peer, event) {
      connections.get(peer)?.handleClose({ code: event.code, reason: event.reason });
    },
    error(peer, error) {
      console.error("[collab] websocket error", peer.id, error);
    },
  },
});

function secretsMatch(provided: string, expected: string): boolean {
  if (!expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readChapterIds(body: unknown): string[] | null {
  if (typeof body !== "object" || body === null || !("chapterIds" in body)) return null;
  const value = body.chapterIds;
  if (!Array.isArray(value)) return null;
  if (!value.every((item): item is string => typeof item === "string")) return null;
  return value;
}

async function handleApply(request: Request): Promise<Response> {
  const parsed = applyRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const { chapterId, expected, markdown, userId, submissionId } = parsed.data;

  const documentName = docNameForChapter(chapterId);
  const connection = await hocuspocus.openDirectConnection(documentName);
  try {
    let applied = false;
    // Compare and write in one synchronous transaction, so no live edit can slip in between.
    await connection.transact((document) => {
      if (jsonToMarkdown(markdownToJson(yDocToMarkdown(document))) !== expected) return;
      replaceYDocMarkdown(document, markdown);
      applied = true;
    });
    if (!applied) return Response.json({ error: "Chapter changed" }, { status: 409 });
    if (connection.document) await persistDocument(documentName, connection.document, userId, submissionId);
    return Response.json({ ok: true });
  } finally {
    await connection.disconnect();
  }
}

async function handleFlush(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const chapterIds = readChapterIds(body);
  if (!chapterIds) {
    return Response.json({ error: "chapterIds must be an array of strings" }, { status: 400 });
  }

  const wanted = new Set(chapterIds);
  let flushed = 0;
  const errors: string[] = [];

  for (const [documentName, document] of activeDocs) {
    const chapterId = chapterIdFromDocName(documentName);
    if (!chapterId || !wanted.has(chapterId)) continue;
    try {
      await persistDocument(documentName, document, null);
      flushed += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "flush failed";
      errors.push(`${documentName}: ${message}`);
      console.error(`[collab] flush failed for ${documentName}:`, error);
    }
  }

  return Response.json({ flushed, errors }, { status: errors.length > 0 ? 500 : 200 });
}

const server = Bun.serve({
  hostname: collabConfig.host,
  port: collabConfig.port,
  websocket: {
    ...ws.websocket,
    maxPayloadLength: collabConfig.maxPayloadBytes,
  },
  async fetch(request, srv) {
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const response = await ws.handleUpgrade(request, srv);
      return response ?? new Response("Gagal beralih ke WebSocket", { status: 400 });
    }

    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname.startsWith("/internal/")) {
      if (!secretsMatch(request.headers.get("x-internal-secret") ?? "", collabConfig.internalSecret)) {
        return Response.json({ error: "Forbidden" }, { status: 403 });
      }
      if (url.pathname === "/internal/flush") return handleFlush(request);
      if (url.pathname === "/internal/apply") return handleApply(request);
    }
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, name: "semai-tuai-collab" });
    }
    return new Response("Layanan kolaborasi semai-tuai", {
      status: url.pathname === "/" ? 200 : 404,
    });
  },
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    server.stop(true);
    await hocuspocus.destroy();
  } catch (error) {
    console.error("[collab] shutdown error", error);
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("SIGQUIT", shutdown);

console.log(`[collab] semai-tuai collaboration service listening on ws://localhost:${collabConfig.port}`);
