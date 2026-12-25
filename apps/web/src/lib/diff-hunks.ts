import { diffLines, diffWordsWithSpace, type Change } from "diff";

/** Unchanged words kept on each side of a change, so it can be located. */
const CONTEXT_WORDS = 4;

export type Hunk = Pick<Change, "value" | "added" | "removed">[];

const same = (value: string) => ({ value, added: false, removed: false });

/**
 * Only the changed words, one hunk per cluster of edits. Lines are compared first because a Markdown
 * line is a whole paragraph; words are then compared inside replaced lines.
 */
export function diffHunks(before: string, after: string): Hunk[] {
  const changes = diffLines(`${before}\n`, `${after}\n`);
  const hunks: Hunk[] = [];
  for (let index = 0; index < changes.length; index++) {
    const change = changes[index]!;
    if (!change.added && !change.removed) continue;
    let parts: Hunk = [{ ...change, value: change.value.replace(/\n$/, "") }];
    const next = changes[index + 1];
    if (change.removed && next?.added) {
      const added = { ...next, value: next.value.replace(/\n$/, "") };
      parts = diffWordsWithSpace(parts[0]!.value, added.value, { maxEditLength: 2000 }) ?? [parts[0]!, added];
      index++;
    }

    let hunk: Hunk = [];
    const flush = () => {
      if (hunk.some((part) => (part.added || part.removed) && part.value.trim())) hunks.push(hunk);
      hunk = [];
    };
    parts.forEach((part, at) => {
      if (part.added || part.removed) return void hunk.push(part);
      const words = part.value.match(/\s*\S+\s*/g) ?? [part.value];
      const first = at === 0;
      const last = at === parts.length - 1;
      if (words.length <= CONTEXT_WORDS * (first || last ? 1 : 2)) return void hunk.push(part);
      if (!first) {
        hunk.push(same(`${words.slice(0, CONTEXT_WORDS).join("").trimEnd()} …`));
        flush();
      }
      if (!last) hunk.push(same(`… ${words.slice(-CONTEXT_WORDS).join("")}`));
    });
    flush();
  }
  return hunks;
}
