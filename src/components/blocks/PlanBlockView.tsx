// src/components/blocks/PlanBlockView.tsx
import { useTranslation } from "react-i18next";
import type { PlanBlock } from "../../types";
import { cn } from "../../lib/cn";

const STATUS_MARK: Record<PlanBlock["steps"][number]["status"], string> = {
  pending: "○",
  in_progress: "◐",
  done: "●",
  failed: "✕",
};

export function PlanBlockView({ block }: { block: PlanBlock }) {
  const { t } = useTranslation();
  const done = block.steps.filter((s) => s.status === "done").length;
  return (
    <div className="my-4 p-4 border border-line rounded-xl bg-surface">
      <p className="text-xs font-medium text-muted mb-2">
        {t("blocks.planTitle")} · {done}/{block.steps.length}
      </p>
      <ol className="space-y-1.5">
        {block.steps.map((step, i) => (
          <li
            key={i}
            className={cn(
              "flex items-start gap-2 text-sm",
              step.status === "done" && "text-muted line-through",
              step.status === "failed" && "text-danger",
              step.status === "in_progress" && "text-ink font-medium",
              step.status === "pending" && "text-muted",
            )}>
            <span aria-hidden className="shrink-0 leading-5">
              {STATUS_MARK[step.status]}
            </span>
            <span className="wrap-break-word">{step.title}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
