import { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Loader2,
  Sparkles,
  BrainCircuit,
} from "lucide-react";
import { cn } from "../../lib/cn";
import {
  deriveResearchRunState,
  type ResearchProgressState,
} from "../../lib/researchProgress";

interface UnifiedProgressPanelProps {
  researchProgress: ResearchProgressState | null;
  thinking: { done: boolean; durationMs?: number } | null;
  isStreaming: boolean;
}

export function UnifiedProgressPanel({
  researchProgress,
  thinking,
  isStreaming,
}: UnifiedProgressPanelProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(true);

  // Auto-collapse kalo udah selesai dan ga streaming lagi
  const derivedState = researchProgress
    ? deriveResearchRunState(researchProgress)
    : null;
  useEffect(() => {
    if (
      !isStreaming &&
      (thinking?.done ||
        (derivedState !== null && derivedState !== "running"))
    ) {
      setIsOpen(false);
    } else if (isStreaming && derivedState === "running") {
      setIsOpen(true);
    }
  }, [isStreaming, thinking?.done, derivedState]);

  if (!researchProgress && !thinking) return null;

  const runState = researchProgress
    ? deriveResearchRunState(researchProgress)
    : null;
  const isDone =
    runState === "done" || (thinking?.done && !isStreaming);
  // Phase 13B — backend memetakan hasil parsial (mis. DeepDive yang
  // menghabiskan budget putaran sebelum semua subpertanyaan didukung)
  // ke `state: "failed"` pada `research.progress`. Bila ada minimal satu
  // langkah selesai, tampilkan sebagai parsial agar user tahu sebagian
  // hasil tetap tersedia dan hanya sebagian yang berhenti.
  const isPartial =
    runState === "failed" &&
    (researchProgress?.steps ?? []).some((s) => s.state === "done");
  const isFailed = runState === "failed" && !isPartial;
  const isCancelled = runState === "cancelled";

  // Drop the panel when the terminal state carries no actionable detail:
  // a bare generic "thinking done" header, or a research run whose steps
  // were all skipped/empty. Failure and cancellation stay visible because
  // they still need an explanation.
  const usefulStepCount = (researchProgress?.steps ?? []).filter(
    (step) =>
      step.state === "done" ||
      step.state === "running" ||
      step.state === "failed",
  ).length;

  // Phase 2 — skipped run without real work carries no information: drop
  // the panel and its empty checklist entirely.
  const isSkippedRun = runState === "skipped";
  if (isSkippedRun && usefulStepCount === 0) return null;

  if (!isStreaming) {
    if (!researchProgress) return null;
    const keepOnFailure =
      runState === "failed" || runState === "cancelled";
    if (!keepOnFailure && usefulStepCount === 0) return null;
  }

  const getHeaderText = () => {
    if (isPartial)
      return t("chat.progress.partial", "Sebagian selesai (parsial)");
    if (isFailed)
      return t("chat.progress.failed", "Proses gagal atau terhenti");
    if (isCancelled) return t("chat.progress.cancelled", "Dibatalkan");
    if (isDone) return t("chat.progress.done", "Selesai memproses");
    if (researchProgress?.currentLabel) return researchProgress.currentLabel;
    if (thinking && !thinking.done)
      return t("chat.progress.thinking", "Proses Berpikir...");
    return t("chat.progress.processing", "Memproses...");
  };

  const steps = researchProgress?.steps ?? [];
  const completedSteps = steps.filter((s) => s.state === "done").length;
  const percent =
    steps.length > 0 ? Math.round((completedSteps / steps.length) * 100) : 0;

  // Phase 2 — when the run finished as "skipped" but real work already
  // happened, keep the meaningful done/failed rows and fold the skipped
  // tail so the panel does not dangle a long checklist of strikethroughs.
  const displaySteps = isSkippedRun
    ? steps.filter((step) => step.state !== "skipped")
    : steps;

  return (
    <div className="mb-4 w-full rounded-xl border border-line bg-surface/50 overflow-hidden text-sm">
      {/* HEADER */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between px-4 py-3 hover:bg-surface2 transition-colors focus:outline-none focus-visible:bg-surface2">
        <div className="flex items-center gap-2.5 min-w-0">
          {isFailed ? (
            <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
          ) : isPartial ? (
            <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
          ) : isCancelled ? (
            <Circle className="w-4 h-4 text-muted shrink-0" />
          ) : isDone ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <Loader2 className="w-4 h-4 text-blue-500 animate-spin shrink-0" />
          )}
          <span
            className={cn(
              "font-medium truncate",
              isFailed
                ? "text-red-500"
                : isPartial
                  ? "text-amber-600 dark:text-amber-400"
                  : isDone
                    ? "text-muted"
                    : "text-ink",
            )}>
            {getHeaderText()}
          </span>
          {thinking?.durationMs && isDone && (
            <span className="text-xs text-muted ml-2">
              ({(thinking.durationMs / 1000).toFixed(1)}s)
            </span>
          )}
        </div>
        <div className="text-muted shrink-0 ml-2">
          {isOpen ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </div>
      </button>

      {/* BODY */}
      {isOpen && (
        <div className="border-t border-line px-4 py-3 bg-surface flex flex-col gap-3">
          {/* Progress Bar (Kalo ada steps) */}
          {steps.length > 0 && !isDone && !isFailed && (
            <div className="w-full bg-surface2 rounded-full h-1.5 mb-1 overflow-hidden">
              <div
                className="bg-blue-500 h-1.5 rounded-full transition-all duration-500 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>
          )}

          {/* Thinking Indicator */}
          {thinking && !thinking.done && (
            <div className="flex items-start gap-2.5">
              <BrainCircuit className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
              <div className="flex flex-col">
                <span className="text-ink font-medium">
                  {t("chat.progress.thinkingHeader", "Proses Berpikir")}
                </span>
                <span className="text-xs text-muted">
                  {t(
                    "chat.progress.thinkingDesc",
                    "Menganalisis konteks dan menyusun strategi...",
                  )}
                </span>
              </div>
            </div>
          )}

          {/* Research Steps Timeline */}
          {displaySteps.length > 0 && (
            <div className="flex flex-col gap-2 mt-1">
              {displaySteps.map((step) => {
                const isRunning = step.state === "running";
                const isDoneStep = step.state === "done";
                const isSkipped = step.state === "skipped";
                const isError = step.state === "failed";

                if (!step.label) return null;

                return (
                  <div key={step.stepId} className="flex items-center gap-2.5">
                    {isDoneStep ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin shrink-0" />
                    ) : isError ? (
                      <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0" />
                    ) : (
                      <Circle
                        className={cn(
                          "w-3.5 h-3.5 shrink-0",
                          isSkipped ? "text-muted/30" : "text-muted/50",
                        )}
                      />
                    )}
                    <span
                      className={cn(
                        "text-xs transition-colors",
                        isRunning ? "text-ink font-medium" : "text-muted",
                        isSkipped && "line-through opacity-50",
                      )}>
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Fallback kalo lagi nyari sumber tapi step belum keisi */}
          {researchProgress && steps.length === 0 && !isDone && (
            <div className="flex items-center gap-2.5 text-xs text-muted">
              <Sparkles className="w-3.5 h-3.5 text-blue-400" />
              {t("chat.progress.preparing", "Menyiapkan pencarian...")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
