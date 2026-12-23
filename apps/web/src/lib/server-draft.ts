import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";

export type ServerDraftState = "idle" | "saving" | "saved" | "local";

const DELAY_MS = 2000;

/**
 * Copies the unsent draft to the server, so editors can see it. Requests run one at a time:
 * the server hands out the id, and a late save must never overtake a submission.
 */
export function useServerDraft(token: string, initialId: string | undefined, onId: (id: string | undefined) => void) {
  const [state, setState] = useState<ServerDraftState>("idle");
  const id = useRef(initialId);
  const pending = useRef<object | null>(null);
  const timer = useRef(0);
  const chain = useRef(Promise.resolve());
  const notify = useRef(onId);
  notify.current = onId;

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const body = pending.current;
      if (!body) return;
      pending.current = null;
      setState("saving");
      try {
        const result = await apiFetch<{ id: string | null }>(`/api/guest/${token}/drafts`, { method: "POST", json: { ...body, draftId: id.current } });
        id.current = result.id ?? undefined;
        notify.current(id.current);
        setState(result.id ? "saved" : "idle");
      } catch {
        // The browser copy is still there; the next change tries again.
        setState("local");
      }
    });
    return chain.current;
  }, [token]);

  const queue = useCallback(
    (body: object) => {
      pending.current = body;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), DELAY_MS);
    },
    [flush],
  );

  /** Drops what is waiting and returns the server id, for submitting. */
  const settle = useCallback(async () => {
    window.clearTimeout(timer.current);
    pending.current = null;
    await chain.current;
    return id.current;
  }, []);

  const forget = useCallback(() => {
    id.current = undefined;
    setState("idle");
  }, []);

  // Leaving the chapter must not lose the last few seconds.
  useEffect(() => () => void flush(), [flush]);

  return { state, queue, flush, settle, forget };
}
