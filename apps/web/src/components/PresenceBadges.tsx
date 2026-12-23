import type { Peer } from "../lib/presence";
import { initials } from "../lib/utils";

/** One badge per person in the chapter; a badge with a page opens that scan page. */
export function PresenceBadges({ peers, onJump }: { peers: Peer[]; onJump: (page: number) => void }) {
  if (peers.length === 0) return null;
  return (
    <div role="group" className="flex items-center gap-1" aria-label="Kolaborator yang hadir">
      {peers.slice(0, 4).map((peer) => {
        const who = peer.guest ? `${peer.name} (tamu)` : peer.name;
        return (
          <button
            key={peer.clientId}
            type="button"
            disabled={peer.page === null}
            onClick={() => peer.page !== null && onJump(peer.page)}
            title={peer.page === null ? `${who} sedang di bab ini` : `${who} sedang melihat pindaian hal. ${peer.page}. Klik untuk membukanya.`}
            className={`relative flex h-6 min-w-6 items-center justify-center gap-1 rounded-full border-2 px-1 text-[0.58rem] font-semibold text-white ${peer.guest ? "border-dashed border-ink/60" : "border-surface"}`}
            style={{ backgroundColor: peer.color }}
          >
            <span className="sr-only">{who} </span>
            {initials(peer.name)}
            {peer.page === null ? null : <span className="font-mono font-normal">h.{peer.page}</span>}
          </button>
        );
      })}
      {peers.length > 4 ? (
        <span className="flex h-6 items-center rounded-full border-2 border-surface bg-paper px-1.5 text-[0.6rem] font-medium text-ink-soft">+{peers.length - 4}</span>
      ) : null}
    </div>
  );
}
