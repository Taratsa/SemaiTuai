import { Decoration, Extension, type Editor } from "@tiptap/core";
import NSpell from "nspell";

const DICTIONARY_CODES: Record<string, true> = { en: true, id: true };
const CHECK_DEBOUNCE_MS = 300;
const MAX_SUGGESTIONS = 8;
const CUSTOM_WORDS_PREFIX = "semai-tuai.spellcheck.words.";
const WORD_PATTERN = /[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;
const LATIN_WORD = /^\p{Script=Latin}[\p{Script=Latin}\p{M}]*(?:['’]\p{Script=Latin}[\p{Script=Latin}\p{M}]*)*$/u;
const CAPITALIZED = /^\p{Lu}/u;
const ALL_CAPS = /^\p{Lu}{2,}$/u;
// Nothing, or closing punctuation, before the word (ignoring opening quotes and brackets).
const SENTENCE_START = /(?:^|[.!?…]["'”’)\]]*)[\s"'“‘(\[]*$/u;

export interface SpellcheckError {
  from: number;
  to: number;
  checkedWord: string;
}

export interface SpellcheckStorage {
  checkedDoc: Editor["state"]["doc"] | null;
  errors: SpellcheckError[];
}

export function spellcheckLanguage(language: string | null | undefined): string | null {
  const base = language?.trim().toLowerCase().split(/[-_]/)[0];
  return base && DICTIONARY_CODES[base] === true ? base : null;
}

export function supportsCustomSpellcheck(language: string | null | undefined): boolean {
  return spellcheckLanguage(language) !== null;
}

function customWordsKey(code: string): string {
  return `${CUSTOM_WORDS_PREFIX}${code}`;
}

function readCustomWords(code: string): string[] {
  try {
    const raw = localStorage.getItem(customWordsKey(code));
    const parsed: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((word): word is string => typeof word === "string" && word.trim().length > 0) : [];
  } catch {
    return [];
  }
}

function addWordToSpell(spell: NSpell, word: string): void {
  spell.add(word);
  const lower = word.toLowerCase();
  if (lower !== word) spell.add(lower);
}

const dictionaryCache = new Map<string, Promise<NSpell>>();

async function loadDictionary(code: string): Promise<NSpell> {
  const [aff, dic] = await Promise.all(
    ["aff", "dic"].map(async (extension) => {
      const url = `/dictionaries/${code}.${extension}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Kamus ejaan gagal dimuat (${response.status}).`);
      return response.text();
    }),
  );
  const spell = NSpell({ aff, dic });
  for (const word of readCustomWords(code)) addWordToSpell(spell, word);
  return spell;
}

export function loadSpellchecker(language: string): Promise<NSpell> {
  const code = spellcheckLanguage(language);
  if (!code) return Promise.reject(new Error("Bahasa ini belum didukung untuk pemeriksaan ejaan."));
  let pending = dictionaryCache.get(code);
  if (!pending) {
    const promise = loadDictionary(code);
    dictionaryCache.set(code, promise);
    promise.catch(() => {
      if (dictionaryCache.get(code) === promise) dictionaryCache.delete(code);
    });
    pending = promise;
  }
  return pending;
}

export function addCustomWord(language: string, word: string, spell: NSpell): void {
  const code = spellcheckLanguage(language);
  const trimmed = word.trim();
  if (!code || !trimmed) return;
  addWordToSpell(spell, trimmed);
  try {
    const words = new Set(readCustomWords(code));
    words.add(trimmed);
    localStorage.setItem(customWordsKey(code), JSON.stringify([...words]));
  } catch {
    // A full or unavailable localStorage should not prevent checking this session.
  }
}

export function findSpellingErrors(
  doc: Editor["state"]["doc"],
  spell: NSpell,
  ignored: ReadonlySet<string> = new Set(),
): SpellcheckError[] {
  const errors: SpellcheckError[] = [];
  // A capital in mid-sentence marks a proper name, which no dictionary covers.
  const names = new Set<string>();
  const sentenceStarts: SpellcheckError[] = [];

  doc.descendants((block, blockPos) => {
    if (block.type.spec.code) return false;
    if (!block.isTextblock) return;

    let text = "";
    block.forEach((child) => {
      const isCode = child.marks.some((mark) => mark.type.spec.code);
      // Spaces keep document positions aligned across code, hard breaks, and inline nodes.
      text += child.isText && !isCode ? (child.text ?? "") : " ".repeat(child.nodeSize);
    });

    for (const match of text.matchAll(WORD_PATTERN)) {
      const checkedWord = match[0];
      if (!LATIN_WORD.test(checkedWord)) continue;
      const capitalized = CAPITALIZED.test(checkedWord);
      const startsSentence = capitalized && SENTENCE_START.test(text.slice(0, match.index));
      if (capitalized && !startsSentence) {
        names.add(checkedWord);
        continue;
      }
      const word = checkedWord.replaceAll("’", "'");
      if (ALL_CAPS.test(word) || ignored.has(word.toLowerCase()) || spell.correct(word)) continue;

      const from = blockPos + 1 + (match.index ?? 0);
      const error = { from, to: from + checkedWord.length, checkedWord };
      errors.push(error);
      if (startsSentence) sentenceStarts.push(error);
    }

    // This textblock is fully checked; do not visit its children again.
    return false;
  });

  // A name may also open a sentence; it is known once seen mid-sentence anywhere in the chapter.
  const known = new Set(sentenceStarts.filter((error) => names.has(error.checkedWord)));
  return known.size > 0 ? errors.filter((error) => !known.has(error)) : errors;
}

/** Slow (nspell tries many variants of the word), so only ever call it for one word the user asked about. */
export function suggestSpelling(spell: NSpell, word: string): string[] {
  return spell.suggest(word.replaceAll("’", "'")).slice(0, MAX_SUGGESTIONS);
}

export function matchSpellingCase(replacement: string, original: string): string {
  const first = original.charAt(0);
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    if (original === original.toUpperCase()) return replacement.toUpperCase();
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

export const Spellcheck = Extension.create<Record<string, never>, SpellcheckStorage>({
  name: "spellcheck",

  addStorage() {
    // Keep checker results outside the saved document.
    return { checkedDoc: null, errors: [] };
  },

  addDecorations() {
    return {
      update: "document",
      create: ({ state }) => {
        if (this.storage.checkedDoc !== state.doc) return [];
        return this.storage.errors.map(({ from, to }) => Decoration.Inline(from, to, { class: "spellcheck-error" }));
      },
    };
  },
});

function storageFor(editor: Editor): SpellcheckStorage | null {
  const storage = (editor.storage as unknown as Record<string, unknown>).spellcheck as SpellcheckStorage | undefined;
  return storage ?? null;
}

export function setSpellcheckResults(
  editor: Editor,
  checkedDoc: Editor["state"]["doc"],
  errors: SpellcheckError[],
): boolean {
  if (editor.isDestroyed || editor.state.doc !== checkedDoc) return false;
  const storage = storageFor(editor);
  if (!storage) return false;
  storage.checkedDoc = checkedDoc;
  storage.errors = errors;
  editor.commands.updateDecorations("spellcheck");
  return true;
}

export function clearSpellcheck(editor: Editor): void {
  if (editor.isDestroyed) return;
  const storage = storageFor(editor);
  if (!storage) return;
  storage.checkedDoc = null;
  storage.errors = [];
  editor.commands.updateDecorations("spellcheck");
}

export function applySpellingSuggestion(editor: Editor, error: SpellcheckError, replacement: string): boolean {
  if (editor.isDestroyed) return false;
  const { state, view } = editor;
  const storage = storageFor(editor);
  if (!storage || storage.checkedDoc !== state.doc) return false;
  if (state.doc.textBetween(error.from, error.to, "") !== error.checkedWord) return false;
  view.dispatch(state.tr.insertText(matchSpellingCase(replacement, error.checkedWord), error.from, error.to));
  return true;
}

export { CHECK_DEBOUNCE_MS };
