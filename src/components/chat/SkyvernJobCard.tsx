import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import {
  isTerminalSkyvernStatus,
  skyvernErrorMessage,
  skyvernPeriodLabel,
  type SkyvernJobView,
} from "../../lib/skyvern";
import { cn } from "../../lib/cn";

export function SkyvernJobCard({
  job,
  locale,
  onStop,
  onReload,
  onReplay,
}: {
  job: SkyvernJobView;
  locale: "id" | "en";
  onStop: () => void;
  onReload: () => void;
  onReplay: () => void;
}) {
  const { t } = useTranslation();
  const periodLabel = skyvernPeriodLabel(job.period, locale);
  const isRunning = job.status === "queued" || job.status === "running";
  const terminal = isTerminalSkyvernStatus(job.status);

  const statusLabel =
    job.status === "queued"
      ? t("skyvern.status.queued", "Menunggu")
      : job.status === "running"
        ? t("skyvern.status.running", "Berjalan")
        : job.status === "succeeded"
          ? t("skyvern.status.succeeded", "Berhasil")
          : job.status === "failed"
            ? t("skyvern.status.failed", "Gagal")
            : t("skyvern.status.cancelled", "Dibatalkan");

  const headerIcon = isRunning ? (
    <Loader2 className="w-4 h-4 animate-spin text-blue-500 shrink-0" />
  ) : job.status === "succeeded" ? (
    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
  ) : job.status === "cancelled" ? (
    <XCircle className="w-4 h-4 text-muted shrink-0" />
  ) : (
    <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
  );

  const errorInfo =
    job.status === "failed" || job.status === "cancelled"
      ? skyvernErrorMessage(job.errorCode, job.errorMessage, locale)
      : null;

  return (
    <section
      aria-label={t("skyvern.title", "Riset Skyvern")}
      className={cn(
        "mb-4 w-full rounded-xl border bg-surface/50 p-4 text-sm",
        job.status === "failed" ? "border-red-500/30" : "border-line",
      )}>
      <div className="flex items-center gap-2 min-w-0">
        {headerIcon}
        <span className="font-medium truncate">
          {t("skyvern.title", "Riset Skyvern")} · {periodLabel}
        </span>
        <span className="ml-auto text-xs text-muted">{statusLabel}</span>
      </div>

      {isRunning && (
        <div className="mt-3 flex items-center gap-3">
          <span className="text-xs text-muted">
            {t(
              "skyvern.runningHint",
              "Workflow sedang berjalan; ini bisa memakan waktu beberapa menit.",
            )}
          </span>
          <button
            type="button"
            onClick={onStop}
            className="ml-auto inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-line hover:bg-surface2">
            <X className="w-3 h-3" />
            {t("common.stop", "Stop")}
          </button>
        </div>
      )}

      {job.status === "succeeded" && job.finalUrl && (
        <div className="mt-3 flex flex-col gap-2">
          <div className="text-xs text-muted">
            {t("skyvern.periodLabel", "Periode")}: {periodLabel}
          </div>
          <a
            href={job.finalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent hover:underline wrap-anywhere">
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            {t("skyvern.openReport", "Buka laporan")}
          </a>
          {job.passages.length > 0 && (
            <ul className="mt-1 space-y-1 text-xs text-muted list-disc pl-4">
              {job.passages.slice(0, 3).map((p, i) => (
                <li key={i} className="wrap-anywhere">
                  {p}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {errorInfo && (
        <div className="mt-3 flex flex-col gap-1">
          <div className="text-red-500 font-medium text-xs">
            {errorInfo.title}
          </div>
          {errorInfo.detail && (
            <div className="text-xs text-muted">{errorInfo.detail}</div>
          )}
          {job.errorCode === "SKYVERN_EMPTY_PERIOD" && (
            <div className="text-xs text-muted">
              {t(
                "skyvern.emptyPeriodHint",
                "Coba periode lain, misalnya bulan atau kuartal berbeda.",
              )}
            </div>
          )}
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onReload}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-line hover:bg-surface2">
              <RotateCcw className="w-3 h-3" />
              {t("skyvern.refresh", "Muat ulang status")}
            </button>
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-line hover:bg-surface2">
              {t("skyvern.retry", "Coba periode ini lagi")}
            </button>
          </div>
        </div>
      )}

      {terminal && job.status === "succeeded" && (
        <button
          type="button"
          onClick={onReload}
          className="mt-2 inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-line hover:bg-surface2">
          <RotateCcw className="w-3 h-3" />
          {t("skyvern.refresh", "Muat ulang status")}
        </button>
      )}
    </section>
  );
}
