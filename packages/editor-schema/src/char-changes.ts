import { diffChars, diffLines } from "diff";

export interface CharChanges {
  added: number;
  deleted: number;
}

/**
 * Characters inserted and removed between two versions of a chapter. Lines are compared first,
 * so cost follows the size of the edit rather than the size of the chapter.
 */
export function countCharChanges(before: string, after: string): CharChanges {
  const total: CharChanges = { added: 0, deleted: 0 };
  // Most saves change a small part of the chapter. Trim the common outer text first so the
  // line diff below does not walk the whole chapter on every autosave.
  let start = 0;
  const common = Math.min(before.length, after.length);
  while (start < common && before.charCodeAt(start) === after.charCodeAt(start)) start += 1;
  let end = 0;
  while (
    end < common - start &&
    before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  ) {
    end += 1;
  }
  before = before.slice(start, before.length - end);
  after = after.slice(start, after.length - end);
  if (!before && !after) return total;
  let removed = "";
  let inserted = "";
  const settle = () => {
    // A rewrite too large to compare character by character counts in full.
    const parts = removed && inserted ? diffChars(removed, inserted, { maxEditLength: 4000 }) : undefined;
    if (parts) {
      for (const part of parts) {
        if (part.added) total.added += part.value.length;
        else if (part.removed) total.deleted += part.value.length;
      }
    } else {
      total.added += inserted.length;
      total.deleted += removed.length;
    }
    removed = inserted = "";
  };
  // Equal trailing newlines keep the last line from looking changed when text is appended.
  for (const part of diffLines(`${before}\n`, `${after}\n`)) {
    if (part.removed) removed += part.value;
    else if (part.added) inserted += part.value;
    else settle();
  }
  settle();
  return total;
}
