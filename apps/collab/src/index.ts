import { timingSafeEqual } from "node:crypto";
import { Hocuspocus, type Document } from "@hocuspocus/server";
import { verifyCollabToken } from "@semai-tuai/auth/tokens";
import { jsonToMarkdown, markdownToJson, replaceYDocMarkdown, yDocToMarkdown } from "@semai-tuai/editor-schema";
import { chapterIdFromDocName, docNameForChapter, SAVE_REQUEST, type SaveMessage } from "@semai-tuai/shared";
import { debug } from "@semai-tuai/shared/log";
import type { Peer } from "crossws";
import crossws from "crossws/adapters/bun";
import * as Y from "yjs";
import { z } from "zod";
import { collabConfig } from "./config";
import { authorizePresence, filterPresence, isPresenceDocument, releasePresence, type PresenceContext } from "./presence";
import { authorizeChapter, loadDocument, persistDocument, type CollabContext } from "./persistence";

const activeDocs = new Map<string, Document>();

/** Latest document changes and saved version, so overlapping flushes can share one write. */
interface DocumentSaveState {
  version: number;
  storedVersion: number;
  inFlight: Set<Promise<void>>;
}
const saveStates = new WeakMap<Document, DocumentSaveState>();

/** Writes a chapter and tells everyone in it exactly which state was written. */
async function store(document: Document, userId: string | null, submissionId: string | null = null): Promise<void> {
  // Taken in the same tick as persistDocument reads the document.
  const snapshot = Buffer.from(Y.encodeSnapshot(Y.snapshot(document))).toString("base64");
  const announce = (message: SaveMessage) => document.broadcastStateless(JSON.stringify(message));
  const saveState = saveStates.get(document);
  let capturedVersion = saveState?.version ?? 0;
  const task = (async () => {
    try {
      const started = performance.now();
      const materialized = await persistDocument(document.name, document, userId, submissionId, () => {
        if (saveState) capturedVersion = saveState.version;
      });
      if (saveState && materialized) saveState.storedVersion = Math.max(saveState.storedVersion, capturedVersion);
      debug(`[collab] store ${document.name} materialized=${materialized} ${Math.round(performance.now() - started)}ms`);
      announce(materialized ? { type: "saved", snapshot, at: new Date().toISOString() } : { type: "save-failed" });
    } catch (error) {
      announce({ type: "save-failed" });
      throw error;
    }
  })();
  if (saveState) {
    saveState.inFlight.add(task);
    void task.then(
      () => saveState.inFlight.delete(task),
      () => saveState.inFlight.delete(task),
    );
  }
  return task;
}

const applyRequestSchema = z.object({
  chapterId: z.uuid(),
  /** Omitted to overwrite whatever the chapter says now (restoring a version). */
  expected: z.string().optional(),
  markdown: z.string(),
  userId: z.string(),
  submissionId: z.uuid().optional(),
});

const hocuspocus = new Hocuspocus<CollabContext>({
  name: "semai-tuai-collab",
  debounce: collabConfig.debounce,
  maxDebounce: collabConfig.maxDebounce,
  timeout: 60000,

  async onAuthenticate({ documentName, token, connectionConfig }): Promise<CollabContext> {
    if (isPresenceDocument(documentName)) {
      connectionConfig.readOnly = true;
      const occupants: number = hocuspocus.documents.get(documentName)?.getConnectionsCount() ?? 0;
      // A separate shape from CollabContext: these connections have no rights on any manuscript.
      return (await authorizePresence(documentName, token, occupants)) as unknown as CollabContext;
    }
    const payload = verifyCollabToken(token);
    if (!payload) throw new Error("Tidak diizinkan");
    return authorizeChapter(documentName, payload.sub);
  },

  async beforeHandleAwareness(data) {
    if (isPresenceDocument(data.documentName) && data.context) filterPresence(data, data.context as unknown as PresenceContext);
  },

  async onDisconnect({ socketId, documentName }) {
    releasePresence(socketId, documentName);
  },

  async onLoadDocument({ documentName, document }) {
    if (isPresenceDocument(documentName)) return document;
    await loadDocument(documentName, document);
    saveStates.set(document, { version: 0, storedVersion: 0, inFlight: new Set() });
    activeDocs.set(documentName, document);
    debug(`[collab] load ${documentName}`);
    return document;
  },

  async onChange({ document }) {
    const saveState = saveStates.get(document);
    if (saveState) saveState.version += 1;
  },

  async onStoreDocument({ document, lastContext }) {
    if (isPresenceDocument(document.name)) return;
    await store(document, lastContext?.userId ?? null);
  },

  async onStateless({ payload, document, documentName, connection }) {
    if (payload !== SAVE_REQUEST || connection.readOnly) return;
    // Running the pending write keeps the credit with whoever typed, not whoever pressed Save.
    const pending = `onStoreDocument-${documentName}`;
    if (hocuspocus.debouncer.isDebounced(pending)) await hocuspocus.debouncer.executeNow(pending);
    else await store(document, (connection.context as CollabContext).userId);
  },

  async afterUnloadDocument({ documentName }) {
    activeDocs.delete(documentName);
    debug(`[collab] unload ${documentName}`);
  },
});

// Access is checked on connect; re-check so disabled accounts and deleted chapters lose open sessions too.
setInterval(async () => {
  for (const [documentName, document] of hocuspocus.documents) {
    for (const connection of document.getConnections()) {
      const context = connection.context as CollabContext;
      if (!context?.userId) continue;
      const fresh = await authorizeChapter(documentName, context.userId).catch(() => null);
      if (!fresh) {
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
    // What is about to be overwritten must be in the history, credited to whoever typed it.
    const pending = `onStoreDocument-${documentName}`;
    if (expected === undefined && hocuspocus.debouncer.isDebounced(pending)) await hocuspocus.debouncer.executeNow(pending);
    let applied = false;
    // Compare and write in one synchronous transaction, so no live edit can slip in between.
    await connection.transact((document) => {
      if (expected !== undefined && jsonToMarkdown(markdownToJson(yDocToMarkdown(document))) !== expected) return;
      replaceYDocMarkdown(document, markdown);
      applied = true;
    });
    if (!applied) return Response.json({ error: "Chapter changed" }, { status: 409 });
    if (connection.document) await store(connection.document, userId, submissionId);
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
      const saveState = saveStates.get(document);
      const startVersion = saveState?.version ?? 0;
      // Run the pending write first: it knows who typed. If it saved a version at least as new as
      // this request, a second write is unnecessary. Otherwise the direct write surfaces failures.
      const pending = `onStoreDocument-${documentName}`;
      if (hocuspocus.debouncer.isDebounced(pending)) await hocuspocus.debouncer.executeNow(pending);
      if (saveState) {
        while (saveState.inFlight.size > 0) await Promise.allSettled([...saveState.inFlight]);
        if (saveState.storedVersion >= startVersion) {
          flushed += 1;
          continue;
        }
      }
      await store(document, null);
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
