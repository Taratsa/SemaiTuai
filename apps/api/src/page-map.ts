import { chapterRevisions, chapters, db, sourceFiles } from "@semai-tuai/db";
import { matchWords, type PageMap } from "@semai-tuai/shared";
import { getStorage } from "@semai-tuai/storage";
import { asc, eq } from "drizzle-orm";

const SHINGLE = 5;
const MIN_HITS = 3;
/** Hits this far (in words) from the typical one are coincidences, e.g. running headers. */
const SPREAD = 250;

interface Chapter {
  id: string;
  markdown: string;
}

/** Finds where each PDF page begins in the manuscript. Source-page markers win over text matching. */
export function buildPageMap(chapterList: Chapter[], pages: string[]): PageMap {
  // Every run of words that occurs exactly once in the book; repeated runs can't locate anything.
  const index = new Map<string, { chapter: number; at: number } | null>();
  const words = chapterList.map((chapter) =>
    matchWords(chapter.markdown.replace(/\^\[(?:[^\[\]]|\[[^\]]*\])*\]|<!--[\s\S]*?-->|!\[[^\]]*\]\([^)]*\)|\]\([^)]*\)/g, " ")),
  );
  words.forEach((list, chapter) => {
    for (let at = 0; at + SHINGLE <= list.length; at++) {
      const key = list.slice(at, at + SHINGLE).join(" ");
      index.set(key, index.has(key) ? null : { chapter, at });
    }
  });

  const map: PageMap = {};
  pages.forEach((text, page) => {
    const pageWords = matchWords(text);
    const hits: { chapter: number; at: number; offset: number }[] = [];
    for (let offset = 0; offset + SHINGLE <= pageWords.length; offset++) {
      const found = index.get(pageWords.slice(offset, offset + SHINGLE).join(" "));
      if (found) hits.push({ ...found, offset });
    }
    const perChapter = Map.groupBy(hits, (hit) => hit.chapter);
    const best = [...perChapter.values()].sort((a, b) => b.length - a.length)[0];
    if (!best || best.length < MIN_HITS) return;
    const starts = best.map((hit) => hit.at - hit.offset).sort((a, b) => a - b);
    const typical = starts[Math.floor(starts.length / 2)]!;
    const first = best.find((hit) => Math.abs(hit.at - hit.offset - typical) <= SPREAD)!;
    map[page + 1] = { chapterId: chapterList[first.chapter]!.id, words: words[first.chapter]!.slice(first.at, first.at + SHINGLE) };
  });

  for (const chapter of chapterList) {
    for (const marker of chapter.markdown.matchAll(/<!--\s*source-page:\s*(\d+)\s*-->/g)) {
      map[Number(marker[1])] = { chapterId: chapter.id, words: [] };
    }
  }
  return map;
}

export async function loadPageMap(bookId: string): Promise<PageMap> {
  const chapterList = await db
    .select({ id: chapters.id, markdown: chapterRevisions.markdown })
    .from(chapters)
    .innerJoin(chapterRevisions, eq(chapters.currentRevisionId, chapterRevisions.id))
    .where(eq(chapters.bookId, bookId))
    .orderBy(asc(chapters.position));
  const [source] = await db.select({ id: sourceFiles.id }).from(sourceFiles).where(eq(sourceFiles.bookId, bookId)).limit(1);
  const textKey = source ? `pages/${bookId}/${source.id}/text.txt` : null;
  const storage = getStorage();
  const text = textKey && (await storage.exists(textKey)) ? await Bun.file(storage.absolutePath(textKey)).text() : "";
  return buildPageMap(chapterList, text.split("\f"));
}
