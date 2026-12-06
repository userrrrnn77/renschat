import { useId } from "react";

export interface DeepResearchToggleProps {
  label?: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  locale?: "id" | "en";
  /**
   * Phase 13B — varian toggle. `search` (default) untuk DeepSearch
   * cepat; `dive` untuk DeepDive (subpertanyaan + susulan berbatas).
   * Backend memilih DeepDive hanya bila `deepDive: true` dan
   * `DEEP_DIVE_ENABLED`; jika tidak, `deepDive` diabaikan atau jatuh
   * ke quick search (lihat `runTurn`).
   */
  kind?: "search" | "dive";
}

export function DeepResearchToggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  locale = "id",
  kind = "search",
}: DeepResearchToggleProps) {
  const id = useId();
  const defaults =
    kind === "dive"
      ? {
          label: "DeepDive",
          hint:
            locale === "en"
              ? "Split the question into sub-questions and run follow-up searches only when gaps remain (budgeted)."
              : "Pecah pertanyaan jadi subpertanyaan dan jalankan pencarian susulan hanya bila ada kekosongan (dengan budget).",
        }
      : {
          label: "DeepSearch",
          hint:
            locale === "en"
              ? "Search the web and read sources before answering."
              : "Cari di web dan baca sumber sebelum menjawab.",
        };
  const finalLabel = label ?? defaults.label;
  const hint = description ?? defaults.hint;

  return (
    <div className="inline-flex items-center gap-2">
      <button
        id={`${id}-button`}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={[
          "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2",
          checked
            ? "border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950 dark:text-blue-200"
            : "border-neutral-300 bg-white text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        ].join(" ")}
        title={hint}>
        <span
          aria-hidden="true"
          className={[
            "inline-block h-2.5 w-2.5 rounded-full",
            checked ? "bg-blue-600 dark:bg-blue-300" : "bg-neutral-400",
          ].join(" ")}
        />
        <span>{finalLabel}</span>
      </button>
      <span id={`${id}-hint`} className="sr-only">
        {hint}
      </span>
    </div>
  );
}
