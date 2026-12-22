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
