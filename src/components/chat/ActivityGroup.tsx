// src/components/chat/ActivityGroup.tsx
//
// v2: timeline vertikal + baris yang bisa dibuka untuk melihat perintah,
// output, dan exit code (bila backend mengirim `activity.detail`).
import { useEffect, useId, useMemo, useRef, useState } from "react";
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
  getActivityDetail,
  resolveActivityHeaderText,
  type ActivityDetail,
  type TurnActivity,
} from "../../lib/turnActivity";
import {
  buildActivityGroupSummary,
  type ActivityDetailSummary,
  type ActivitySummaryStatus,
} from "../../lib/activitySummary";
import { isSilentThinkingGroup } from "../../lib/turnActivityView";
import { cn } from "../../lib/cn";

type Tone = "running" | "ok" | "error" | "stopped";

const MAX_OUTPUT_CHARS = 4000;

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

function Icon({ tone, className }: { tone: Tone; className?: string }) {
  const common = cn("size-3.5 shrink-0", className);
  switch (tone) {
    case "running":
      return (
        <Loader2
          className={cn(common, "text-accent motion-safe:animate-spin")}
          aria-hidden="true"
        />
      );
    case "ok":
      return (
        <CheckCircle2
          className={cn(common, "text-success")}
          aria-hidden="true"
        />
      );
    case "error":
      return (
        <AlertCircle className={cn(common, "text-danger")} aria-hidden="true" />
      );
    case "stopped":
      return (
        <Circle className={cn(common, "text-warning")} aria-hidden="true" />
      );
  }
}

function headerToneClass(tone: Tone): string {
  return tone === "error"
    ? "text-danger"
    : tone === "stopped"
      ? "text-warning"
      : "text-muted";
}

function formatDuration(ms: number | undefined): string | null {
  if (ms === undefined) return null;
  if (ms < 100) return null;
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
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

interface RowModel {
  summary: ActivityDetailSummary;
  meta?: ActivityDetail;
}

function hasExpandable(meta: ActivityDetail | undefined): boolean {
  return Boolean(
    meta &&
      (meta.command ||
        meta.output ||
        meta.exitCode !== undefined ||
        meta.jobId !== undefined),
  );
}

function TerminalBlock({ meta }: { meta: ActivityDetail }) {
  const out = meta.output ?? "";
  const shown =
    out.length > MAX_OUTPUT_CHARS ? `…${out.slice(-MAX_OUTPUT_CHARS)}` : out;
  return (
    <div className="mb-1 mt-1.5 overflow-hidden rounded-lg border border-line bg-codebg">
      {meta.command && (
        <div className="border-b border-line bg-codehead px-3 py-1.5 font-mono text-[11px] text-muted">
          <span aria-hidden="true" className="select-none">
            ${" "}
          </span>
          {meta.command}
        </div>
      )}
      {shown && (
        <pre className="max-h-52 overflow-auto whitespace-pre-wrap wrap-break-word px-3 py-2 font-mono text-[11px] leading-relaxed text-ink">
          {shown}
        </pre>
      )}
      {meta.exitCode !== undefined && (
        <div
          className={cn(
            "border-t border-line px-3 py-1 font-mono text-[10px]",
            meta.exitCode === 0 ? "text-success" : "text-danger",
          )}>
          exit {meta.exitCode}
        </div>
      )}
    </div>
  );
}

function ActivityRow({ row }: { row: RowModel }) {
  const { t, i18n } = useTranslation();
  const isEn = (i18n.resolvedLanguage ?? i18n.language)
    .toLowerCase()
    .startsWith("en");
  const { summary, meta } = row;
  const jobPending = ["pending", "queued", "running", "cancelling"].includes(
    meta?.jobStatus ?? "",
  );
  // Job belum selesai tidak boleh tampil centang hijau.
  const tone: Tone = jobPending ? "stopped" : toneForState(summary.state);
  const duration = formatDuration(summary.durationMs);
  const expandable = hasExpandable(meta);
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  const content = (
    <>
      <span
        className={cn(
          "min-w-0 flex-1 whitespace-normal wrap-break-word sm:truncate",
          tone === "error" ? "text-danger" : "text-ink/80",
        )}>
        {summary.label}
      </span>
      {meta?.jobStatus === "expired" && (
        <span className="shrink-0 text-[10px] text-danger">
          {t("workspace.job.expired")}
        </span>
      )}
      {jobPending && (
        <span
          className="shrink-0 rounded bg-warning/10 px-1.5 py-px text-[10px] text-warning"
          title={t("chat.activity.jobPendingHint", {
            defaultValue: isEn
              ? "Job still running; see workspace panel for status"
              : "Job masih berjalan; lihat panel workspace untuk status",
          })}>
          {t("chat.activity.jobPending", {
            defaultValue: isEn ? "pending" : "tertunda",
          })}
        </span>
      )}
      {meta?.exitCode !== undefined && meta.exitCode !== 0 && (
        <span className="shrink-0 rounded bg-danger/10 px-1.5 py-px font-mono text-[10px] text-danger">
          exit {meta.exitCode}
        </span>
      )}
      {duration && (
        <span className="shrink-0 tabular-nums text-muted/70">{duration}</span>
      )}
      {expandable &&
        (open ? (
          <ChevronDown
            className="size-3 shrink-0 text-muted"
            aria-hidden="true"
          />
        ) : (
          <ChevronRight
            className="size-3 shrink-0 text-muted"
            aria-hidden="true"
          />
        ))}
    </>
  );

  return (
    <li className="relative">
      <span className="absolute -left-5.75 top-1.75 bg-bg">
        <Icon tone={tone} />
      </span>
      {expandable ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
          title={summary.label}
          className="flex w-full items-center gap-2 rounded px-1 py-1 text-left hover:bg-surface2 focus-visible:outline focus-visible:outline-accent">
          {content}
        </button>
      ) : (
        <div
          className="flex items-center gap-2 px-1 py-1"
          title={summary.label}>
          {content}
        </div>
      )}
      {expandable && meta && open && (
        <div id={bodyId}>
          <TerminalBlock meta={meta} />
        </div>
      )}
    </li>
  );
}

export interface ActivityTurnContext {
  /** Nama lampiran pesan user pemicu turn ini. */
  attachmentNames?: string[];
  searchOn?: boolean;
  deepThinkOn?: boolean;
  /** Jumlah sumber (file + web) pada jawaban final. */
  sourceCount?: number;
}


type Translate = (key: string, opts?: Record<string, unknown>) => string;

/** Bagian ringkasan selesai satu baris hasil (file, sumber, pemeriksaan,
 *  fallback, durasi). Dipakai header ActivityGroup dan baris mandiri
 *  untuk turn tanpa grup aktivitas yang terlihat. */
export function buildDoneSummaryText(
  t: Translate,
  context: ActivityTurnContext | undefined,
  waitPhases: ReadonlySet<string>,
  totalMs: number | undefined,
): string {
  const parts: string[] = [t("chat.activity.doneSummary")];
  const fileCount = context?.attachmentNames?.length ?? 0;
  if (fileCount > 0) parts.push(t("chat.activity.readFiles", { count: fileCount }));
  if (context?.sourceCount) {
    parts.push(t("chat.activity.sourcesCount", { count: context.sourceCount }));
  }
  if (waitPhases.has("revising")) parts.push(t("chat.activity.answerRevised"));
  else if (waitPhases.has("verifying")) parts.push(t("chat.activity.answerChecked"));
  if (waitPhases.has("retrying")) parts.push(t("chat.activity.fallbackUsed"));
  if (totalMs !== undefined) parts.push(formatWorkedForDuration(totalMs));
  return parts.join(" · ");
}

/** Baris ringkasan selesai untuk turn tanpa grup aktivitas terlihat
 *  (mis. review lampiran: grup thinking murni silent). Tanpa ini
 *  ringkasan hasil hilang dan jawaban tampil langsung. */
export function TurnDoneSummary({
  context,
  waitPhases,
  totalMs,
}: {
  context?: ActivityTurnContext;
  waitPhases: ReadonlySet<string>;
  totalMs?: number;
}) {
  const { t } = useTranslation();
  return (
    <div
      data-no-quote="true"
      className="my-2 flex items-center gap-2 px-1 py-1 text-[13px] text-muted">
      <Icon tone="ok" />
      <span className="min-w-0 flex-1 whitespace-normal wrap-break-word sm:truncate">
        {buildDoneSummaryText(t, context, waitPhases, totalMs)}
      </span>
    </div>
  );
}

export function ActivityGroup({
  activities,
  trustedIdentity,
  hiddenActivityIds,
  groupKey,
  context,
}: {
  activities: TurnActivity[];
  trustedIdentity?: boolean;
  context?: ActivityTurnContext;
  /** Activity ids suppressed from the summary (e.g. done file rows whose
   *  card is already visible). */
  hiddenActivityIds?: ReadonlySet<string>;
  /** Stable identity for the group; resets disclosure only when it changes. */
  groupKey?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isEn = language.toLowerCase().startsWith("en");

  const [open, setOpen] = useState(false);
  const [trackedKey, setTrackedKey] = useState(groupKey ?? "");
  const panelId = useId();

  useEffect(() => {
    if ((groupKey ?? "") !== trackedKey) {
      setOpen(false);
      setTrackedKey(groupKey ?? "");
    }
  }, [groupKey, trackedKey]);

  // Semua hook WAJIB dipanggil sebelum early return (lihat Phase 3 fix).
  const visible = useMemo(
    () =>
      hiddenActivityIds
        ? activities.filter((entry) => !hiddenActivityIds.has(entry.id))
        : activities,
    [activities, hiddenActivityIds],
  );

  // Fase menunggu yang PERNAH terjadi selama turn ini, untuk ringkasan
  // selesai yang jujur (jawaban diperiksa/direvisi, fallback). Activity
  // terminal bisa kehilangan waitStatus, jadi akumulasi selama mount.
  const seenWaitPhases = useRef<Set<string>>(new Set());
  for (const entry of activities) {
    if (entry.waitStatus) seenWaitPhases.current.add(entry.waitStatus);
  }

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
        specific: null as string | null,
      };
    }
    const isRunning = visible.some((a) => a.state === "running");
    const total = maxTotalDuration(visible);
    const resolved = resolveActivityHeaderText(visible, summary.summaryLabel);

    // Phase 5 — specific step label so a running "Menulis sum.ts" surfaces
    // in the group header even when the backend did not send `publicText`.
    // Prefer the latest running step with a subject/command; fall back to
    // the latest done step.
    const specific = (() => {
      const ordered = [...visible].sort((a, b) => b.order - a.order);
      for (const a of ordered) {
        const meta = getActivityDetail(a);
        if (!meta || (!meta.subject && !meta.command)) continue;
        const detail = summary.details.find((d) => d.id === a.id);
        if (detail) {
          return a.publicText?.trim() || detail.label;
        }
      }
      return null;
    })();

    return { isRunning, total, resolved, specific };
  }, [visible, summary]);

  // Label baris: publicText > label berbasis subject (mis. "Menulis sum.ts")
  // > label ringkasan bawaan.
  const rows = useMemo<RowModel[]>(() => {
    if (!summary) return [];
    const byId = new Map(visible.map((a) => [a.id, a]));
    return summary.details.map((detail) => {
      const a = byId.get(detail.id);
      const label = a?.publicText?.trim() || detail.label;
      const meta = getActivityDetail(a);
      return {
        summary: { ...detail, label },
        ...(meta ? { meta } : {}),
      };
    });
  }, [summary, visible]);

  if (activities.length === 0) return null;
  if (isSilentThinkingGroup(activities)) return null;
  if (visible.length === 0) return null;
  if (!summary) return null;

  const hasPendingJob = rows.some((r) =>
    ["pending", "queued", "running", "cancelling"].includes(r.meta?.jobStatus ?? ""),
  );
  const baseTone = toneForStatus(summary.status);
  const tone: Tone = hasPendingJob && baseTone === "ok" ? "stopped" : baseTone;
  const expandLabel = t("chat.activity.expand", {
    defaultValue: isEn ? "Show details" : "Buka detail",
  });
  const collapseLabel = t("chat.activity.collapse", {
    defaultValue: isEn ? "Hide details" : "Tutup detail",
  });
  const detailsLabel = t("chat.activity.detailsLabel", {
    defaultValue: isEn ? "Activity details" : "Detail aktivitas",
  });

  const headerText = (() => {
    if (headerState.isRunning) {
      // Langkah spesifik ("Menulis sum.ts") menang. Bila tidak ada,
      // label kontekstual dari data FE menggantikan "Running" generik:
      // lampiran > Search > DeepThink.
      if (headerState.specific) return headerState.specific;
      const firstAttachment = context?.attachmentNames?.[0];
      if (firstAttachment) {
        return t("chat.activity.readingFile", { name: firstAttachment });
      }
      if (context?.searchOn) return t("chat.activity.searchingWeb");
      if (context?.deepThinkOn) return t("chat.activity.deepThinking");
      return headerState.resolved;
    }
    // Ringkasan selesai satu baris hasil, bukan hanya durasi.
    const text = buildDoneSummaryText(
      t,
      context,
      seenWaitPhases.current,
      headerState.total,
    );
    if (text.includes(" · ")) return text;
    return headerState.specific ?? summary.summaryLabel;
  })();

  return (
    <div className="my-2 flex flex-col" data-no-quote="true">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        title={open ? collapseLabel : expandLabel}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex w-full cursor-pointer items-center gap-2 rounded px-1 py-1 text-left text-[13px] hover:bg-surface2 focus-visible:outline focus-visible:outline-accent",
          headerToneClass(tone),
        )}>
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
        {rows.length > 0 && (
          <ul className="my-1 ml-2.75 flex flex-col border-l border-line pl-4 text-xs">
            {rows.map((row) => (
              <ActivityRow key={row.summary.id} row={row} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
