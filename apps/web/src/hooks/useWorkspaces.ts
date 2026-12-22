import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { authClient } from "../lib/auth-client";

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  logo?: string | null;
}

const ACTIVE_ORG_KEY = "semai-tuai.activeWorkspace";

export function useWorkspaces() {
  const query = useQuery({
    queryKey: ["workspaces"],
    queryFn: async () => {
      const { data, error } = await authClient.organization.list();
      if (error) throw new Error(error.message ?? "Could not load workspaces");
      return (data ?? []) as Workspace[];
    },
    staleTime: 15_000,
  });

  const [storedId, setStoredId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(ACTIVE_ORG_KEY);
    } catch {
      return null;
    }
  });

  const workspaces = query.data ?? [];
  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === storedId) ?? workspaces[0] ?? null;

  useEffect(() => {
    if (activeWorkspace && activeWorkspace.id !== storedId) {
      setStoredId(activeWorkspace.id);
      try {
        window.localStorage.setItem(ACTIVE_ORG_KEY, activeWorkspace.id);
      } catch {
        // Ignore storage failures (private browsing).
      }
    }
  }, [activeWorkspace, storedId]);

  const setActiveWorkspaceId = (id: string) => {
    setStoredId(id);
    try {
      window.localStorage.setItem(ACTIVE_ORG_KEY, id);
    } catch {
      // Ignore storage failures.
    }
  };

  return {
    ...query,
    workspaces,
    activeWorkspace,
    activeWorkspaceId: activeWorkspace?.id ?? null,
    setActiveWorkspaceId,
  };
}
