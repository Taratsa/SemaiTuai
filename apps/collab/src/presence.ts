import { verifyCollabToken } from "@semai-tuai/auth/tokens";
import { books, chapters, db, user } from "@semai-tuai/db";
import { PRESENCE_PREFIX, type PresenceUser } from "@semai-tuai/shared";
import { and, eq, isNull, or } from "drizzle-orm";

const MAX_GUESTS_PER_CHAPTER = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PresenceContext {
  /** Never set, so the manuscript permission checks skip these connections. */
  userId?: undefined;
  /** Null for a visitor, who names themselves. */
  accountName: string | null;
}

export const isPresenceDocument = (documentName: string) => documentName.startsWith(PRESENCE_PREFIX);

/** `token` is a signed account token, or `public-<bookId>` for a visitor to an open book. */
export async function authorizePresence(documentName: string, token: string, occupants: number): Promise<PresenceContext> {
  const chapterId = documentName.slice(PRESENCE_PREFIX.length);
  const payload = verifyCollabToken(token);
  const openBookId = token.startsWith("public-") ? token.slice("public-".length) : "";
  if (!UUID_RE.test(chapterId) || (!payload && !UUID_RE.test(openBookId))) throw new Error("Akses ditolak");

  if (payload) {
    const [account] = await db
      .select({ name: user.name })
      .from(chapters)
      .innerJoin(user, eq(user.id, payload.sub))
      .where(and(eq(chapters.id, chapterId), or(isNull(user.banned), eq(user.banned, false))))
      .limit(1);
    if (!account) throw new Error("Akses ditolak");
    return { accountName: account.name };
  }

  const [open] = await db
    .select({ id: chapters.id })
    .from(chapters)
    .innerJoin(books, eq(books.id, chapters.bookId))
    .where(and(eq(chapters.id, chapterId), eq(books.id, openBookId), eq(books.publicContrib, true), eq(books.status, "active")))
    .limit(1);
  if (!open || occupants >= MAX_GUESTS_PER_CHAPTER) throw new Error("Akses ditolak");
  return { accountName: null };
}

/** Which awareness id each connection owns, so nobody can rewrite or remove somebody else. */
const owners = new Map<string, number>();

export function releasePresence(socketId: string, documentName: string): void {
  owners.delete(`${socketId}:${documentName}`);
}

export function filterPresence(
  data: { socketId: string; documentName: string; states: Map<number, Record<string, any>>; removedClients: Set<number> },
  context: PresenceContext,
): void {
  const key = `${data.socketId}:${data.documentName}`;
  let own = owners.get(key);
  if (own === undefined) {
    const taken = new Set([...owners].filter(([other]) => other.endsWith(`:${data.documentName}`)).map(([, id]) => id));
    own = [...data.states.keys()].find((id) => !taken.has(id));
    if (own !== undefined) owners.set(key, own);
  }
  for (const id of data.removedClients) if (id !== own) data.removedClients.delete(id);
  for (const [id, state] of data.states) {
    if (id !== own) {
      data.states.delete(id);
      continue;
    }
    const claimed = (state.user ?? {}) as Record<string, unknown>;
    const name = typeof claimed.name === "string" ? claimed.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
    const published: PresenceUser = {
      name: context.accountName ?? (name || "Tamu"),
      color: typeof claimed.color === "string" && /^#[0-9a-f]{6}$/i.test(claimed.color) ? claimed.color : "#b44622",
      guest: context.accountName === null,
    };
    data.states.set(id, { user: published, page: Number.isInteger(state.page) && state.page > 0 ? state.page : null });
  }
}
