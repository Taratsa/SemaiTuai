import { useCallback, useEffect, useRef, useState } from "react";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { SAVE_REQUEST, type SaveMessage } from "@semai-tuai/shared";
import * as Y from "yjs";

export type SaveStatus = "saved" | "unsaved" | "saving" | "failed";

/** Ctrl/Cmd+S saves instead of opening the browser's "save page" dialog. */
export function useSaveShortcut(save: () => void): void {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Whether the open chapter, as seen on this screen, has been written by the server. */
export function useSaveState(session: { ydoc: Y.Doc; provider: HocuspocusProvider } | null, enabled: boolean) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    setStatus("saved");
    setSavedAt(null);
    if (!session || !enabled) return;
    const { ydoc, provider } = session;
    // What arrives from the server while (re)synchronising is not an unsaved edit of ours.
    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin !== provider || provider.isSynced) setStatus((current) => (current === "saving" ? current : "unsaved"));
    };
    const onStateless = ({ payload }: { payload: string }) => {
      const message = JSON.parse(payload) as SaveMessage;
      if (message.type === "save-failed") return setStatus("failed");
      const saved = Y.decodeSnapshot(Uint8Array.from(atob(message.snapshot), (char) => char.charCodeAt(0)));
      const current = Y.equalSnapshots(saved, Y.snapshot(ydoc));
      setStatus(current ? "saved" : "unsaved");
      if (current) setSavedAt(message.at);
    };
    ydoc.on("update", onUpdate);
    provider.on("stateless", onStateless);
    return () => {
      ydoc.off("update", onUpdate);
      provider.off("stateless", onStateless);
    };
  }, [session, enabled]);

  useEffect(() => {
    if (status === "saved") return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  const save = useCallback(() => {
    if (!session || !enabled) return;
    setStatus("saving");
    session.provider.sendStateless(SAVE_REQUEST);
  }, [session, enabled]);

  return { status, savedAt, save };
}
