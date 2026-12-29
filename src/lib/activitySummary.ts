// src/lib/activitySummary.ts

import {
  getThinkingActionLabel,
  getToolActionLabel,
  getToolCategory,
  getToolCategoryCountLabel,
  type ToolActionStatus,
  type ToolCategory,
} from "./toolLabels";
import {
  getActivityDetail,
  isTerminalActivity,
  type TurnActivity,
} from "./turnActivity";

export type ActivitySummaryStatus =
  | "running"
  | "done"
  | "partial"
  | "failed"
  | "stopped";

export interface ActivityCountSummary {
  category: ToolCategory;
  label: string;
  count: number;
}

export interface ActivityDetailSummary {
  id: string;
  label: string;
  state: TurnActivity["state"];
  durationMs?: number;
  detail?: TurnActivity["detail"];
}

export interface ActivityGroupSummary {
  status: ActivitySummaryStatus;
  statusLabel: string;
  summaryLabel: string;
  counts: ActivityCountSummary[];
  details: ActivityDetailSummary[];
  totalTools: number;
  numbersReliable: boolean;
  hasThinking: boolean;
}

export interface BuildActivityGroupSummaryOptions {
  /** `false` untuk history lama yang dedupe-nya tidak dapat dipastikan. */
  trustedIdentity?: boolean;
}

const STATUS_LABELS = {
  id: {
    running: "Berjalan",
    done: "Selesai",
    partial: "Sebagian gagal",
    failed: "Gagal",
    stopped: "Dihentikan",
  },
  en: {
    running: "Running",
    done: "Done",
    partial: "Partially failed",
    failed: "Failed",
    stopped: "Stopped",
  },
} as const;

function isEnglish(language: string | undefined): boolean {
  return Boolean(language?.toLowerCase().startsWith("en"));
}

function statusLabel(
  status: ActivitySummaryStatus,
  language: string | undefined,
): string {
  return (isEnglish(language) ? STATUS_LABELS.en : STATUS_LABELS.id)[status];
}

const WAIT_LABELS = {
  id: {
    verifying: "Memeriksa jawaban…",
    revising: "Menyempurnakan jawaban…",
    retrying: "Model utama bermasalah, mencoba cadangan…",
  },
  en: {
    verifying: "Checking the answer…",
    revising: "Refining the answer…",
    retrying: "The main model hit a problem, trying a backup…",
  },
} as const;

export function waitPhaseLabel(
  phase: "verifying" | "revising" | "retrying",
  language: string | undefined,
): string {
  return (isEnglish(language) ? WAIT_LABELS.en : WAIT_LABELS.id)[phase];
}

function toToolStatus(state: TurnActivity["state"]): ToolActionStatus {
  if (state === "failed") return "error";
  if (state === "done") return "done";
  if (state === "stopped") return "stopped";
  return "running";
}

function dedupeActivities(activities: readonly TurnActivity[]): TurnActivity[] {
  const byId = new Map<string, TurnActivity>();
  for (const activity of activities) {
    const previous = byId.get(activity.id);
    if (!previous) {
      byId.set(activity.id, activity);
      continue;
    }
    if (
      isTerminalActivity(previous.state) &&
      !isTerminalActivity(activity.state)
    ) {
      continue;
    }
    byId.set(activity.id, activity);
  }
  return [...byId.values()];
}

function aggregateStatus(
  states: readonly TurnActivity["state"][],
): ActivitySummaryStatus {
  if (states.some((state) => state === "running")) return "running";
  if (states.some((state) => state === "stopped")) return "stopped";

  const hasFailed = states.some((state) => state === "failed");
  const hasDone = states.some((state) => state === "done");
  if (hasFailed && hasDone) return "partial";
  if (hasFailed) return "failed";
  return "done";
}

function representativeState(
  states: readonly TurnActivity["state"][],
): TurnActivity["state"] {
  if (states.some((state) => state === "running")) return "running";
  if (states.some((state) => state === "stopped")) return "stopped";
  if (states.some((state) => state === "failed")) return "failed";
  return "done";
}

/**
 * Proyeksi tampilan murni di atas data aktivitas final.
 * - Dedupe per id, termasuk canonical/legacy dengan id sama.
 * - Angka hanya ditampilkan jika identitas dianggap tepercaya.
 * - Thinking tidak diulang sebagai deretan "Selesai berpikir" saat ada tool.
 */
export function buildActivityGroupSummary(
  activities: readonly TurnActivity[],
  language: string | undefined,
  options: BuildActivityGroupSummaryOptions = {},
): ActivityGroupSummary {
  const deduped = dedupeActivities(activities);
  const tools = deduped.filter((entry) => entry.kind === "tool");
  const thinking = deduped.filter((entry) => entry.kind === "thinking");
  const numbersReliable =
    options.trustedIdentity !== false &&
    deduped.every((entry) => !entry.id.includes(":legacy:"));

  const details: ActivityDetailSummary[] = [];
  let counts: ActivityCountSummary[] = [];
  let status: ActivitySummaryStatus;

  if (tools.length > 0) {
    status = aggregateStatus(tools.map((entry) => entry.state));

    for (const tool of tools) {
      const meta = getActivityDetail(tool);
      details.push({
        id: tool.id,
        label: getToolActionLabel(
          tool.toolName ?? "",
          toToolStatus(tool.state),
          language,
          meta?.subject || meta?.command,
        ),
        ...(meta ? { detail: meta } : {}),
        state: tool.state,
        durationMs: tool.durationMs,
      });
    }

    const countByCategory = new Map<ToolCategory, number>();
    for (const tool of tools) {
      const category = getToolCategory(tool.toolName ?? "");
      countByCategory.set(category, (countByCategory.get(category) ?? 0) + 1);
    }

    counts = [...countByCategory.entries()].map(([category, count]) => ({
      category,
      count,
      label: getToolCategoryCountLabel(category, count, language),
    }));
  } else {
    const states = thinking.map((entry) => entry.state);
    status = aggregateStatus(states);

    if (thinking.length > 0) {
      const state = representativeState(states);
      const durationMs = thinking.reduce(
        (sum, entry) => sum + (entry.durationMs ?? 0),
        0,
      );
      // Phase 3 — narasi thinking yang sudah `done` tetap harus terbaca
      // di detail. Id sintetis `thinking-summary` tidak akan cocok
      // dengan `publicTextById` di `ActivityGroup.enrichedDetails`
      // (yang di-key oleh id asli), jadi promosikan publicText terbaru
      // (order/revision tertinggi) ke `label`. Tanpa ini, detail jatuh
      // ke label generik "Selesai berpikir" dan kalimat model hilang
      // setelah grup tutup.
      const latestThinkingNarration = thinking.reduce<TurnActivity | undefined>(
        (best, entry) => {
          if (!entry.publicText) return best;
          if (!best) return entry;
          if (entry.order > best.order) return entry;
          if (
            entry.order === best.order &&
            (entry.revision ?? 0) > (best.revision ?? 0)
          ) {
            return entry;
          }
          return best;
        },
        undefined,
      );
      const runningWait = [...thinking]
        .reverse()
        .find((entry) => entry.state === "running" && entry.waitStatus);
      details.push({
        id: "thinking-summary",
        label: runningWait?.waitStatus
          ? waitPhaseLabel(runningWait.waitStatus, language)
          : (latestThinkingNarration?.publicText ??
            getThinkingActionLabel(toToolStatus(state), language)),
        state,
        durationMs: durationMs > 0 ? durationMs : undefined,
      });
    }
  }

  const label = statusLabel(status, language);
  const countsText = numbersReliable
    ? counts.map((entry) => entry.label).join(" · ")
    : "";

  return {
    status,
    statusLabel: label,
    summaryLabel: countsText ? `${label} · ${countsText}` : label,
    counts,
    details,
    totalTools: tools.length,
    numbersReliable,
    hasThinking: thinking.length > 0,
  };
}
