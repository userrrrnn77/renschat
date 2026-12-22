import { useId } from "react";
import { Bot, Brain, Globe } from "lucide-react";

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
  /**
   * Phase 2 — ikon lucide di sisi label. `globe` untuk DeepCombo,
   * `brain` untuk DeepThink. Default `globe` (backward compatible).
   */
  icon?: "globe" | "brain" | "bot";
  /**
   * Phase 2 — ID eksplisit untuk hint `sr-only`/`aria-describedby`.
   * Disediakan agar tooltip ID stabil dan unik antar-instance
   * (persyaratan Phase 2: tooltip ID "composer-deepcombo-hint").
   */
  tooltipId?: string;
}

export function DeepResearchToggle({
  label,
  description,
  checked,
  onChange,
  disabled = false,
  locale = "id",
  kind = "search",
  icon = "globe",
  tooltipId,
}: DeepResearchToggleProps) {
  const id = useId();
  const hintId = tooltipId ?? `${id}-hint`;
  const Icon = icon === "brain" ? Brain : icon === "bot" ? Bot : Globe;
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
        aria-describedby={hintId}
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
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{finalLabel}</span>
      </button>
      <span id={hintId} className="sr-only">
        {hint}
      </span>
    </div>
  );
}
