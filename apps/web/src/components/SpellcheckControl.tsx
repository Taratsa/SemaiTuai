import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import type NSpell from "nspell";
import { LoaderCircle, SpellCheck } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "../lib/auth-client";
import { readErrorMessage } from "../lib/utils";
import {
  addDictionaryWord,
  applySpellingSuggestion,
  CHECK_DEBOUNCE_MS,
  clearSpellcheck,
  findSpellingErrors,
  loadSpellchecker,
  matchSpellingCase,
  setSpellcheckResults,
  spellcheckLanguage,
  suggestSpelling,
  type SpellcheckError,
} from "../lib/spellcheck";
import { SpellingPopup } from "./SpellingPopup";

const MAX_LISTED_ERRORS = 100;

/** Spellcheck results and suggestion controls for one editor. */
export function SpellcheckControl({ editor, language }: { editor: Editor; language: string }) {
  const code = spellcheckLanguage(language);
  // Only accounts may change the shared dictionary.
  const signedIn = Boolean(authClient.useSession().data);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(code ? "loading" : "idle");
  const [errors, setErrors] = useState<SpellcheckError[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Record<string, string[]>>({});
  const spellRef = useRef<NSpell | null>(null);
  const ignoredRef = useRef<Set<string>>(new Set());
  const recheckRef = useRef<() => void>(() => {});
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    spellRef.current = null;
    ignoredRef.current = new Set();
    setErrors([]);
    setSuggestions({});
    setFailure(null);
    if (!code) {
      setStatus("idle");
      clearSpellcheck(editor);
      return;
    }

    let cancelled = false;
    let timer: number | undefined;
    setStatus("loading");
    clearSpellcheck(editor);

    const runCheck = () => {
      if (cancelled || editor.isDestroyed) return;
      const spell = spellRef.current;
      if (!spell) return;
      const checkedDoc = editor.state.doc;
      const nextErrors = findSpellingErrors(checkedDoc, spell, ignoredRef.current);
      if (setSpellcheckResults(editor, checkedDoc, nextErrors)) setErrors(nextErrors);
    };

    const scheduleCheck = (delay = CHECK_DEBOUNCE_MS) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(runCheck, delay);
    };

    recheckRef.current = () => {
      window.clearTimeout(timer);
      runCheck();
    };

    const onUpdate = () => {
      // Keep the same array when there is nothing to clear, so remote edits do not re-render on each keystroke.
      setErrors((current) => (current.length > 0 ? [] : current));
      scheduleCheck();
    };
    editor.on("update", onUpdate);

    loadSpellchecker(code)
      .then((spell) => {
        if (cancelled) return;
        spellRef.current = spell;
        setStatus("ready");
        runCheck();
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setStatus("error");
        setFailure(cause instanceof Error ? cause.message : "Kamus ejaan gagal dimuat.");
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      editor.off("update", onUpdate);
      recheckRef.current = () => {};
      if (!editor.isDestroyed) clearSpellcheck(editor);
    };
  }, [editor, code]);

  if (!code) return null;

  const replace = (error: SpellcheckError, suggestion: string) => {
    applySpellingSuggestion(editor, error, suggestion);
    recheckRef.current();
  };

  const ignore = (word: string) => {
    ignoredRef.current.add(word.replaceAll("’", "'").toLowerCase());
    recheckRef.current();
  };

  const addWord = async (word: string) => {
    const spell = spellRef.current;
    if (!spell) return;
    try {
      await addDictionaryWord(code, word, spell);
      recheckRef.current();
      toast.success(`“${word}” ditambahkan ke kamus bersama.`);
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    }
  };

  const suggest = (word: string) => {
    const spell = spellRef.current;
    if (spell) setSuggestions((known) => ({ ...known, [word]: suggestSpelling(spell, word) }));
  };

  const visibleErrors = errors.slice(0, MAX_LISTED_ERRORS);
  const remaining = errors.length - visibleErrors.length;

  return (
    <>
    <SpellingPopup editor={editor} spell={status === "ready" ? spellRef.current : null} errors={errors} onReplace={replace} onAddWord={signedIn ? (word) => void addWord(word) : undefined} />
    <details
      ref={detailsRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        detailsRef.current?.removeAttribute("open");
        const summary = detailsRef.current?.querySelector("summary");
        if (summary instanceof HTMLElement) summary.focus();
      }}
    >
      <summary
        className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-md px-2 text-[0.76rem] font-medium text-ink-soft hover:bg-paper"
        title="Periksa ejaan bab"
      >
        <SpellCheck className="h-4 w-4" /> Ejaan
        {status === "loading" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
        {errors.length > 0 ? (
          <span className="rounded-full bg-accent px-1.5 text-[0.65rem] text-surface">{errors.length}</span>
        ) : null}
      </summary>
      <div className="absolute right-0 z-30 mt-1 max-h-[26rem] w-80 overflow-y-auto rounded-xl border border-line bg-surface p-3 text-[0.76rem] shadow-lg">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="rule-label">Pemeriksaan ejaan</span>
          {status === "ready" ? (
            <span className="text-[0.7rem] text-muted">
              {errors.length === 0 ? "Tidak ada temuan" : `${errors.length} temuan`}
            </span>
          ) : null}
        </div>
        {status === "loading" ? (
          <p role="status" className="text-muted">Memuat kamus ejaan…</p>
        ) : null}
        {status === "error" ? (
          <p role="alert" className="text-red-800">{failure ?? "Kamus ejaan gagal dimuat."}</p>
        ) : null}
        {status === "ready" && errors.length === 0 ? (
          <p role="status" className="text-muted">Tidak ada ejaan yang perlu diperiksa.</p>
        ) : null}
        {status === "ready" && errors.length > 0 ? (
          <>
            <ul className="space-y-2">
              {visibleErrors.map((error) => (
                <li key={`${error.from}-${error.to}`} className="rounded-lg border border-line bg-paper/50 p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-medium break-words text-ink">{error.checkedWord}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {signedIn ? (
                        <button
                          type="button"
                          aria-label={`Tambahkan ${error.checkedWord} ke kamus`}
                          onClick={() => void addWord(error.checkedWord)}
                          className="rounded px-1.5 py-0.5 text-[0.7rem] font-medium text-ink-soft hover:bg-surface hover:text-ink"
                        >
                          Kamus
                        </button>
                      ) : null}
                      <button
                        type="button"
                        aria-label={`Abaikan ${error.checkedWord}`}
                        onClick={() => ignore(error.checkedWord)}
                        className="rounded px-1.5 py-0.5 text-[0.7rem] font-medium text-ink-soft hover:bg-surface hover:text-ink"
                      >
                        Abaikan
                      </button>
                    </div>
                  </div>
                  {!Object.hasOwn(suggestions, error.checkedWord) ? (
                    <button
                      type="button"
                      aria-label={`Cari saran untuk ${error.checkedWord}`}
                      onClick={() => suggest(error.checkedWord)}
                      className="mt-1 rounded text-[0.72rem] font-medium text-accent-dark hover:underline"
                    >
                      Cari saran
                    </button>
                  ) : suggestions[error.checkedWord]!.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {suggestions[error.checkedWord]!.map((suggestion) => {
                        const replacement = matchSpellingCase(suggestion, error.checkedWord);
                        return (
                          <button
                            key={suggestion}
                            type="button"
                            aria-label={`Ganti ${error.checkedWord} dengan ${replacement}`}
                            onClick={() => replace(error, suggestion)}
                            className="rounded-md border border-line bg-surface px-2 py-0.5 text-[0.74rem] text-ink hover:border-accent/40 hover:bg-accent-soft"
                          >
                            {replacement}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-1 text-[0.72rem] text-muted">Tidak ada saran.</p>
                  )}
                </li>
              ))}
            </ul>
            {remaining > 0 ? (
              <p className="mt-2 text-[0.72rem] text-muted">… dan {remaining} temuan lain.</p>
            ) : null}
          </>
        ) : null}
      </div>
    </details>
    </>
  );
}
