import { useId } from "react";

export interface DeepResearchToggleProps {
  label?: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  locale?: "id" | "en";
}

export function DeepResearchToggle({
  label = "DeepSearch",
  description,
  checked,
  onChange,
  disabled = false,
  locale = "id",
}: DeepResearchToggleProps) {
  const id = useId();
  const hint = description ?? (
    locale === "en"
      ? "Search the web and read sources before answering."
      : "Cari di web dan baca sumber sebelum menjawab.");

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
        <span>{label}</span>
      </button>
      <span id={`${id}-hint`} className="sr-only">
        {hint}
      </span>
    </div>
  );
}
