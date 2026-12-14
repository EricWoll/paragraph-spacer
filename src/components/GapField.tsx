import { useEffect, useId, useState } from "react";
import { RotateCcw } from "lucide-react";
import { clampGap, MAX_GAP, MIN_GAP, type Gap } from "@/lib/spacing";

interface Props {
  value: Gap;
  defaultValue: Gap;
  onChange: (value: Gap) => void;
}

/** Number of blank lines between paragraphs, with a small button that restores the default. */
export function GapField({ value, defaultValue, onChange }: Props) {
  const id = useId();
  const hintId = useId();
  // The box holds what the person is typing (it may be empty or half-typed); `value` is what's in use.
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (text: string) => {
    if (text.trim() === "" || !Number.isFinite(Number(text))) return setDraft(String(value));
    const next = clampGap(Number(text));
    setDraft(String(next));
    if (next !== value) onChange(next);
  };

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400"
      >
        Blank lines between paragraphs
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={MIN_GAP}
          max={MAX_GAP}
          step={1}
          value={draft}
          aria-describedby={hintId}
          onChange={(event) => {
            setDraft(event.target.value);
            const n = Number(event.target.value);
            // Apply as they type, but only once it is a complete, in-range number.
            if (event.target.value !== "" && Number.isInteger(n) && n >= MIN_GAP && n <= MAX_GAP) onChange(n);
          }}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && commit(event.currentTarget.value)}
          className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30 dark:border-slate-700 dark:bg-slate-900"
        />
        <button
          type="button"
          onClick={() => {
            setDraft(String(defaultValue));
            onChange(defaultValue);
          }}
          disabled={value === defaultValue}
          aria-label={`Reset to default (${defaultValue})`}
          title={`Reset to default (${defaultValue})`}
          className="grid size-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="size-4" aria-hidden="true" />
        </button>
      </div>
      <p id={hintId} className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
        {MIN_GAP}–{MAX_GAP}. Use 0 for a single line break.
      </p>
    </div>
  );
}
