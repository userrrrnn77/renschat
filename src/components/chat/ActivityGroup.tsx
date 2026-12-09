// src/components/chat/ActivityGroup.tsx
import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Loader2,
} from "lucide-react";
import {
  resolveActivityHeaderText,
  type TurnActivity,
} from "../../lib/turnActivity";
import {
  buildActivityGroupSummary,
  type ActivityDetailSummary,
  type ActivitySummaryStatus,
} from "../../lib/activitySummary";
import { isSilentThinkingGroup } from "../../lib/turnActivityView";

type Tone = "running" | "ok" | "error" | "stopped";

function toneForState(state: TurnActivity["state"]): Tone {
  switch (state) {
    case "running":
      return "running";
    case "done":
      return "ok";
    case "failed":
      return "error";
    case "stopped":
      return "stopped";
  }
}

function toneForStatus(status: ActivitySummaryStatus): Tone {
  switch (status) {
    case "running":
      return "running";
    case "done":
      return "ok";
    case "partial":
    case "failed":
      return "error";
    case "stopped":
      return "stopped";
  }
}

function Icon({ tone }: { tone: Tone }) {
  const common = "size-3.5 shrink-0";
  switch (tone) {
    case "running":
      return (
        <Loader2
          className={`${common} motion-safe:animate-spin`}
          aria-hidden="true"
        />
      );
    case "ok":
      return <CheckCircle2 className={common} aria-hidden="true" />;
    case "error":
      return <AlertCircle className={common} aria-hidden="true" />;
    case "stopped":
      return <Circle className={common} aria-hidden="true" />;
  }
}

function toneClass(tone: Tone): string {
  return tone === "error"
    ? "text-danger"
    : tone === "stopped"
      ? "text-warning"
      : "text-muted";
}

function durationSuffix(durationMs: number | undefined): string {
  return durationMs !== undefined && durationMs >= 1000
    ? ` (${(durationMs / 1000).toFixed(1)}s)`
    : "";
}

function formatWorkedForDuration(durationMs: number): string {
  return `${Math.max(0.1, durationMs / 1000).toFixed(1)}s`;
}

function maxTotalDuration(
  activities: readonly TurnActivity[],
): number | undefined {
  let max: number | undefined;
  for (const a of activities) {
    if (a.totalDurationMs === undefined) continue;
    max =
      max === undefined ? a.totalDurationMs : Math.max(max, a.totalDurationMs);
  }
  return max;
}

function ActivityRow({ detail }: { detail: ActivityDetailSummary }) {
  const tone = toneForState(detail.state);
  const suffix = durationSuffix(detail.durationMs);
  return (
    <div
      className={`flex items-center gap-2 px-1 ${toneClass(tone)}`}
      title={detail.label}>
      <Icon tone={tone} />
      <span className="min-w-0 flex-1 whitespace-normal wrap-break-word sm:truncate">
        {detail.label}
      </span>
      {suffix && <span className="text-muted/70">{suffix}</span>}
    </div>
  );
}

export function ActivityGroup({
  activities,
  trustedIdentity,
  hiddenActivityIds,
  groupKey,
}: {
  activities: TurnActivity[];
  trustedIdentity?: boolean;
  /** Activity ids suppressed from the summary (e.g. done file rows whose
   *  card is already visible). */
  hiddenActivityIds?: ReadonlySet<string>;
  /** Stable identity for the group; used to reset disclosure only when the
   *  group itself changes (e.g. new message, new anchor). */
  groupKey?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;

  // Default closed per Phase 2. Preserve user choice across live deltas
  // and completion; reset only when the group identity changes.
  const [open, setOpen] = useState(false);
  const [trackedKey, setTrackedKey] = useState(groupKey ?? "");
  const panelId = useId();

  useEffect(() => {
    if ((groupKey ?? "") !== trackedKey) {
      setOpen(false);
      setTrackedKey(groupKey ?? "");
    }
  }, [groupKey, trackedKey]);

  // Phase 3 fix — hook-order stability. Semua hook (`useMemo`) WAJIB
  // dipanggil pada SETIAP render sebelum early return apa pun.
  // Sebelumnya `useMemo` diletakkan setelah
  //   `if (visible.length === 0) return null;`
  // sehingga saat jumlah baris turun N>0 → 0 di tengah stream
  // (mis. `hiddenActivityIds` menyembunyikan baris file yang selesai,
  // atau `isSilentThinkingGroup` menjadi true pada tick `done`),
  // jumlah hook berubah dan React melempar
  // "Rendered fewer hooks than expected".
  const visible = useMemo(
    () =>
      hiddenActivityIds
        ? activities.filter((entry) => !hiddenActivityIds.has(entry.id))
        : activities,
    [activities, hiddenActivityIds],
  );

  const summary = useMemo(() => {
    if (visible.length === 0) return null;
    return buildActivityGroupSummary(visible, language, { trustedIdentity });
  }, [visible, language, trustedIdentity]);

  const headerState = useMemo(() => {
    if (!summary) {
      return {
        isRunning: false,
        total: undefined as number | undefined,
        resolved: "",
      };
    }
    let isRunning = false;
    for (const a of visible) {
      if (a.state === "running") {
        isRunning = true;
        break;
      }
    }
    const total = maxTotalDuration(visible);
    const resolved = resolveActivityHeaderText(visible, summary.summaryLabel);
    return { isRunning, total, resolved };
  }, [visible, summary]);

  const enrichedDetails = useMemo(() => {
    if (!summary) return [];
    const publicTextById = new Map<string, string>();
    for (const a of visible) {
      if (a.publicText) publicTextById.set(a.id, a.publicText);
    }
    if (publicTextById.size === 0) return summary.details;
    return summary.details.map((detail) => {
      const text = publicTextById.get(detail.id);
      return text ? { ...detail, label: text } : detail;
    });
  }, [summary, visible]);

  // ── Early returns SETELAH semua hook ─────────────────────────────
  if (activities.length === 0) return null;
  if (isSilentThinkingGroup(activities)) return null;
  if (visible.length === 0) return null;
  if (!summary) return null;

  const tone = toneForStatus(summary.status);
  const expandLabel = t("chat.activity.expand", {
    defaultValue: language.toLowerCase().startsWith("en")
      ? "Show details"
      : "Buka detail",
  });
  const collapseLabel = t("chat.activity.collapse", {
    defaultValue: language.toLowerCase().startsWith("en")
      ? "Hide details"
      : "Tutup detail",
  });
  const detailsLabel = t("chat.activity.detailsLabel", {
    defaultValue: language.toLowerCase().startsWith("en")
      ? "Activity details"
      : "Detail aktivitas",
  });

  const headerText = (() => {
    if (headerState.isRunning) return headerState.resolved;
    if (headerState.total !== undefined) {
      return t("chat.activity.workedFor", {
        duration: formatWorkedForDuration(headerState.total),
        defaultValue: language.toLowerCase().startsWith("en")
          ? `Worked for ${formatWorkedForDuration(headerState.total)}`
          : `Dikerjakan selama ${formatWorkedForDuration(headerState.total)}`,
      });
    }
    return summary.summaryLabel;
  })();

  return (
    <div
      className="my-1 flex flex-col gap-1"
      data-no-quote="true">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        title={open ? collapseLabel : expandLabel}
        onClick={() => setOpen((value) => !value)}
        className={`flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-xs focus-visible:outline focus-visible:outline-accent ${toneClass(tone)} cursor-pointer`}>
        <Icon tone={tone} />
        <span
          aria-live="polite"
          aria-atomic="true"
          className="min-w-0 flex-1 whitespace-normal wrap-break-word sm:truncate">
          {headerText}
        </span>
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" aria-hidden="true" />
        )}
      </button>

      <div id={panelId} hidden={!open} aria-label={detailsLabel}>
        {enrichedDetails.length > 0 && (
          <div className="ml-5 flex flex-col gap-0.5 text-xs">
            {enrichedDetails.map((detail) => (
              <ActivityRow key={detail.id} detail={detail} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
