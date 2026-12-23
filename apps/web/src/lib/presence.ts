import { useEffect, useRef, useState } from "react";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { PRESENCE_PREFIX, type PresenceUser } from "@semai-tuai/shared";
import * as Y from "yjs";
import { apiFetch, collabWebSocketUrl } from "./api";

export interface Peer extends PresenceUser {
  clientId: number;
  /** The scan page they are looking at. */
  page: number | null;
}

/** Who else is in this chapter. `publicKey` is `public-<bookId>` for visitors without an account. */
export function usePresence({ chapterId, publicKey, name, color, page }: { chapterId: string; publicKey?: string; name: string; color: string; page: number | null }): Peer[] {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const mine = useRef({ name, color, page });
  mine.current = { name, color, page };

  useEffect(() => {
    setPeers([]);
    // "" is a chapter that does not exist yet.
    if (!chapterId) return;
    const document = new Y.Doc();
    const next = new HocuspocusProvider({
      url: collabWebSocketUrl(),
      name: `${PRESENCE_PREFIX}${chapterId}`,
      document,
      token: publicKey ?? (async () => (await apiFetch<{ token: string }>("/api/collab/token")).token),
    });
    next.setAwarenessField("user", { name: mine.current.name, color: mine.current.color });
    next.setAwarenessField("page", mine.current.page);
    next.on("awarenessChange", ({ states }: { states: { clientId: number; [field: string]: unknown }[] }) => {
      setPeers(
        states.flatMap((state) => {
          const user = state.user as PresenceUser | undefined;
          if (!user?.name || state.clientId === next.awareness?.clientID) return [];
          return [{ ...user, clientId: state.clientId, page: typeof state.page === "number" ? state.page : null }];
        }),
      );
    });
    setProvider(next);
    return () => {
      next.destroy();
      document.destroy();
      setProvider(null);
    };
  }, [chapterId, publicKey]);

  useEffect(() => {
    provider?.setAwarenessField("user", { name, color });
    provider?.setAwarenessField("page", page);
  }, [provider, name, color, page]);

  return peers;
}
