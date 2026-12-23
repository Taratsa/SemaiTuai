import { useMemo } from "react";
import { diffLines, diffWordsWithSpace, type Change } from "diff";
import { cn } from "../lib/utils";

const CONTEXT = 1;

type Row = { kind: "same" | "added" | "removed"; parts: Change[] } | { kind: "skip"; count: number };

/** A Markdown line is a whole paragraph, so changed words are marked inside replaced lines. */
function rows(before: string, after: string): Row[] {
  const changes = diffLines(`${before}\n`, `${after}\n`);
  const result: Row[] = [];
  const plain = (value: string): Change[] => [{ value, added: false, removed: false, count: 1 }];
  const lines = (value: string) => value.replace(/\n$/, "").split("\n");
  for (let index = 0; index < changes.length; index++) {
    const change = changes[index]!;
    const next = changes[index + 1];
    if (change.removed && next?.added) {
      const words = diffWordsWithSpace(change.value.replace(/\n$/, ""), next.value.replace(/\n$/, ""), { maxEditLength: 2000 });
      result.push({ kind: "removed", parts: words?.filter((word) => !word.added) ?? plain(change.value) });
      result.push({ kind: "added", parts: words?.filter((word) => !word.removed) ?? plain(next.value) });
      index++;
    } else if (change.added || change.removed) {
      result.push({ kind: change.added ? "added" : "removed", parts: plain(change.value.replace(/\n$/, "")) });
    } else {
      const same = lines(change.value).filter(Boolean);
      const head = index === 0 ? 0 : CONTEXT;
      const tail = index === changes.length - 1 ? 0 : CONTEXT;
      const hidden = same.length - head - tail;
      const show = (list: string[]) => list.forEach((line) => result.push({ kind: "same", parts: plain(line) }));
      if (hidden <= 0) show(same);
      else {
        show(same.slice(0, head));
        result.push({ kind: "skip", count: hidden });
        show(same.slice(same.length - tail));
      }
    }
  }
  return result;
}

export function DiffView({ before, after, className }: { before: string; after: string; className?: string }) {
  const list = useMemo(() => rows(before, after), [before, after]);
  return (
    <div
      role="region"
      aria-label="Perubahan teks"
      tabIndex={0}
      className={cn("overflow-auto rounded-lg border border-line bg-paper p-3 font-mono text-[0.72rem] leading-relaxed whitespace-pre-wrap", className)}
    >
      {list.every((row) => row.kind === "same" || row.kind === "skip") ? <p className="text-muted">Tidak ada perbedaan teks.</p> : null}
      {list.map((row, index) =>
        row.kind === "skip" ? (
          <div key={index} className="py-1 text-center text-muted">⋯ {row.count} baris tidak berubah ⋯</div>
        ) : (
          <div key={index} className={cn("px-1", row.kind === "added" && "bg-moss-soft text-moss", row.kind === "removed" && "bg-red-50 text-red-800", row.kind === "same" && "text-muted")}>
            {row.kind === "added" ? "+ " : row.kind === "removed" ? "− " : "  "}
            {row.parts.map((part, at) => (
              <span key={at} className={cn(part.added && "bg-moss/25 font-semibold text-ink", part.removed && "bg-red-200/70 line-through")}>{part.value}</span>
            ))}
          </div>
        ),
      )}
    </div>
  );
}
