import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/core";
import type NSpell from "nspell";
import { matchSpellingCase, suggestSpelling, type SpellcheckError } from "../lib/spellcheck";
import { cn } from "../lib/utils";
import { Button } from "./Button";

const WIDTH = 304;

interface Target {
  error: SpellcheckError;
  suggestions: string[];
  top: number;
  left: number;
}

/** Clicking an underlined word offers a correction; nothing changes until the user confirms it. */
export function SpellingPopup({
  editor,
  spell,
  errors,
  onReplace,
  onAddWord,
}: {
  editor: Editor;
  spell: NSpell | null;
  errors: SpellcheckError[];
  onReplace: (error: SpellcheckError, suggestion: string) => void;
  /** Absent for visitors, who may not change the shared dictionary. */
  onAddWord?: (word: string) => void;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const [picked, setPicked] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  // A new check (typing, or a collaborator's edit) makes the stored positions stale.
  useEffect(() => setTarget(null), [errors]);

  useEffect(() => {
    if (!spell) return;
    const dom = editor.view.dom;
    const open = (event: MouseEvent) => {
      const mark = event.target instanceof Element ? event.target.closest(".spellcheck-error") : null;
      if (!mark || !editor.isEditable) return;
      const pos = editor.view.posAtDOM(mark, 0);
      const error = errors.find((item) => pos >= item.from && pos < item.to);
      if (!error) return;
      const rect = mark.getBoundingClientRect();
      setPicked(0);
      setTarget({
        error,
        suggestions: suggestSpelling(spell, error.checkedWord),
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - WIDTH - 8)),
      });
    };
    dom.addEventListener("click", open);
    return () => dom.removeEventListener("click", open);
  }, [editor, spell, errors]);

  useEffect(() => {
    if (!target) return;
    const close = () => setTarget(null);
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || !ref.current?.contains(event.target)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    // The popup is fixed to the screen, so it would drift away from its word.
    document.addEventListener("scroll", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      document.removeEventListener("scroll", outside, true);
    };
  }, [target]);

  if (!target) return null;
  const { error, suggestions } = target;
  const choice = suggestions[picked];

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label={`Perbaiki ejaan ${error.checkedWord}`}
      className="fixed z-50 rounded-xl border border-line bg-surface p-3 text-[0.78rem] shadow-lg"
      style={{ top: target.top, left: target.left, width: WIDTH }}
    >
      {choice ? (
        <>
          <p className="text-ink-soft">
            Ganti <s className="break-words">{error.checkedWord}</s> dengan{" "}
            <strong className="break-words text-ink">{matchSpellingCase(choice, error.checkedWord)}</strong>?
          </p>
          {suggestions.length > 1 ? (
            <div className="mt-2 flex flex-wrap gap-1" aria-label="Saran lain">
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion}
                  type="button"
                  aria-pressed={index === picked}
                  onClick={() => setPicked(index)}
                  className={cn("rounded-md border border-line px-2 py-0.5 text-[0.74rem] text-ink hover:bg-accent-soft", index === picked && "border-accent/40 bg-accent-soft")}
                >
                  {matchSpellingCase(suggestion, error.checkedWord)}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-ink-soft">
          Tidak ada saran untuk <strong className="break-words text-ink">{error.checkedWord}</strong>.
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        {onAddWord ? (
          <Button
            variant="outline"
            size="sm"
            className="mr-auto"
            title="Berlaku untuk semua buku"
            onClick={() => {
              setTarget(null);
              onAddWord(error.checkedWord);
            }}
          >
            Tambah ke kamus
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" onClick={() => setTarget(null)}>
          Batal
        </Button>
        {choice ? (
          <Button
            size="sm"
            onClick={() => {
              setTarget(null);
              onReplace(error, choice);
            }}
          >
            Lanjutkan
          </Button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
