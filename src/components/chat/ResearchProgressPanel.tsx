import { useChatStore } from "../../store/chatStore";
import {
  fallbackResearchLabel,
  type ResearchStepProgress,
} from "../../lib/researchProgress";

function stepGlyph(state: ResearchStepProgress["state"]): string {
  switch (state) {
    case "pending":
      return "○";
    case "running":
      return "◌";
    case "done":
      return "✓";
    case "failed":
      return "!";
    case "skipped":
      return "–";
  }
}

export function ResearchProgressPanel({ sessionId }: { sessionId: string }) {
  const progress = useChatStore(
    (state) => state.bySession[sessionId]?.researchProgress ?? null,
  );

  if (!progress) return null;

  const locale = progress.locale;
  const running = progress.state === "running";

  return (
    <details open
      aria-live="polite"
      aria-busy={running}
      aria-label={
        locale === "en" ? "DeepSearch progress" : "Progres DeepSearch"
      }
      className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm dark:border-neutral-800 dark:bg-neutral-900">
      <summary className="cursor-pointer flex items-start justify-between gap-3">
        <h3 className="font-medium text-neutral-900 dark:text-neutral-100">
          {progress.taskTitle}
        </h3>
        <span className="shrink-0 text-xs text-neutral-500">
          {progress.state === "done"
            ? locale === "en"
              ? "Done"
              : "Selesai"
            : progress.state === "failed"
              ? locale === "en"
                ? "Failed"
                : "Gagal"
              : progress.state === "skipped"
                ? locale === "en" ? "Skipped" : "Dilewati"
              : progress.state === "cancelled"
                ? locale === "en"
                  ? "Stopped"
                  : "Dihentikan"
                : locale === "en"
                  ? "Running"
                  : "Berjalan"}
        </span>
      </summary>

      <p className="mt-1 text-neutral-600 dark:text-neutral-300">
        {progress.currentLabel ?? fallbackResearchLabel(progress.state, locale)}
      </p>

      <ol className="mt-2 space-y-1">
        {progress.steps.map((step) => {
          const isRunning = step.state === "running";
          return (
            <li
              key={step.stepId}
              aria-current={isRunning ? "step" : undefined}
              className={
                isRunning
                  ? "flex items-start gap-2 text-neutral-900 dark:text-neutral-100"
                  : "flex items-start gap-2 text-neutral-600 dark:text-neutral-400"
              }>
              <span
                aria-hidden="true"
                className="mt-0.5 w-4 shrink-0 text-center">
                {stepGlyph(step.state)}
              </span>
              <span
                className={
                  step.state === "failed"
                    ? "text-red-600 dark:text-red-400"
                    : undefined
                }>
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}
