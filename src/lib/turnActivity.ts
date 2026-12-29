// src/lib/turnActivity.ts

import type { Block } from "../types";

export type ActivityKind = "thinking" | "tool" | "drafting";
export type ActivityState = "running" | "done" | "failed" | "stopped";

/**
 * Bentuk publik `activity.upsert` (fase 2 backend menambah `publicText`,
 * `revision`, dan `totalDurationMs`). `drafting` dipakai saat server
 * mempublikasikan kalimat progres sebelum tool pertama.
 */
export type ActivityJobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired"
  | "pending";

export interface ActivityDetail {
  subject?: string;
  command?: string;
  output?: string;
  exitCode?: number;
  jobId?: string;
  jobStatus?: ActivityJobStatus;
}

export interface TurnActivity {
  id: string;
  order: number;
  beforeIndex: number;
  kind: ActivityKind;
  state: ActivityState;
  /** Fase menunggu eksplisit (self-check/revisi/fallback), bila dikirim BE. */
  waitStatus?: "verifying" | "revising" | "retrying";
  durationMs?: number;
  toolName?: string;
  publicText?: string;
  revision?: number;
  totalDurationMs?: number;
  /**
   * Phase 5 — backend now emits step detail flat on the activity record.
   * `detail` is kept as a legacy alias for old history; read via
   * `getActivityDetail`.
   */
  detail?: ActivityDetail;
  subject?: string;
  command?: string;
  exitCode?: number | null;
  output?: string;
  jobId?: string;
  jobStatus?: ActivityJobStatus;
}

const JOB_STATUSES: ReadonlySet<string> = new Set([
  "queued",
  "running",
  "cancelling",
  "succeeded",
  "failed",
  "cancelled",
  "expired",
  "pending",
]);

export function isValidActivityJobStatus(
  value: unknown,
): value is ActivityJobStatus {
  return typeof value === "string" && JOB_STATUSES.has(value);
}

/**
 * Normalize the flat (new) and nested (legacy) step detail shapes so
 * renderers can rely on one accessor. Returns `undefined` when the step
 * carries no detail at all (e.g. plain `workspace_list`).
 */
export function getActivityDetail(
  activity: TurnActivity | undefined | null,
): ActivityDetail | undefined {
  if (!activity) return undefined;
  const hasFlat =
    activity.subject !== undefined ||
    activity.command !== undefined ||
    activity.output !== undefined ||
    activity.exitCode !== undefined ||
    activity.jobId !== undefined ||
    activity.jobStatus !== undefined;
  if (hasFlat) {
    return {
      ...(activity.subject !== undefined ? { subject: activity.subject } : {}),
      ...(activity.command !== undefined ? { command: activity.command } : {}),
      ...(activity.output !== undefined ? { output: activity.output } : {}),
      ...(activity.exitCode !== undefined && activity.exitCode !== null
        ? { exitCode: activity.exitCode }
        : {}),
      ...(activity.jobId !== undefined ? { jobId: activity.jobId } : {}),
      ...(activity.jobStatus !== undefined
        ? { jobStatus: activity.jobStatus }
        : {}),
    };
  }
  return activity.detail;
}

const TERMINAL_STATES: ReadonlySet<ActivityState> = new Set([
  "done",
  "failed",
  "stopped",
]);

export function isTerminalActivity(state: ActivityState): boolean {
  return TERMINAL_STATES.has(state);
}

export function isTurnActivity(value: unknown): value is TurnActivity {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<TurnActivity>;
  return (
    typeof entry.id === "string" &&
    entry.id.length > 0 &&
    Number.isInteger(entry.order) &&
    Number.isInteger(entry.beforeIndex) &&
    (entry.beforeIndex as number) >= 0 &&
    (entry.kind === "thinking" ||
      entry.kind === "tool" ||
      entry.kind === "drafting") &&
    (entry.state === "running" ||
      entry.state === "done" ||
      entry.state === "failed" ||
      entry.state === "stopped") &&
    (entry.waitStatus === undefined ||
      entry.waitStatus === "verifying" ||
      entry.waitStatus === "revising" ||
      entry.waitStatus === "retrying") &&
    (entry.durationMs === undefined || typeof entry.durationMs === "number") &&
    (entry.toolName === undefined || typeof entry.toolName === "string") &&
    (entry.revision === undefined || typeof entry.revision === "number") &&
    (entry.publicText === undefined || typeof entry.publicText === "string") &&
    (entry.detail === undefined ||
      (entry.detail !== null &&
        typeof entry.detail === "object" &&
        !Array.isArray(entry.detail) &&
        (entry.detail.subject === undefined || typeof entry.detail.subject === "string") &&
        (entry.detail.command === undefined || typeof entry.detail.command === "string") &&
        (entry.detail.output === undefined || typeof entry.detail.output === "string") &&
        (entry.detail.exitCode === undefined || Number.isInteger(entry.detail.exitCode)) &&
        (entry.detail.jobId === undefined || typeof entry.detail.jobId === "string") &&
        (entry.detail.jobStatus === undefined ||
          isValidActivityJobStatus(entry.detail.jobStatus)))) &&
    (entry.subject === undefined || typeof entry.subject === "string") &&
    (entry.command === undefined || typeof entry.command === "string") &&
    (entry.output === undefined || typeof entry.output === "string") &&
    (entry.exitCode === undefined ||
      entry.exitCode === null ||
      Number.isInteger(entry.exitCode)) &&
    (entry.jobId === undefined || typeof entry.jobId === "string") &&
    (entry.jobStatus === undefined ||
      isValidActivityJobStatus(entry.jobStatus)) &&
    (entry.totalDurationMs === undefined ||
      typeof entry.totalDurationMs === "number")
  );
}

function compareActivity(left: TurnActivity, right: TurnActivity): number {
  if (left.beforeIndex !== right.beforeIndex) {
    return left.beforeIndex - right.beforeIndex;
  }
  if (left.order !== right.order) return left.order - right.order;
  return left.id.localeCompare(right.id);
}

function sortActivity(activity: TurnActivity[]): TurnActivity[] {
  return activity
    .slice()
    .sort(compareActivity)
    .map((entry) => ({ ...entry }));
}

export function nextActivityOrder(
  activity: readonly TurnActivity[] | undefined,
): number {
  let max = -1;
  for (const entry of activity ?? []) {
    if (entry.order > max) max = entry.order;
  }
  return max + 1;
}

/**
 * Merge satu `activity.upsert`.
 * - Dedupe per id.
 * - Terminal pertama menang; update `running` yang terlambat tidak
 *   menghidupkan spinner yang sudah selesai.
 * - Tidak menutup tool lain yang masih running.
 */
export function mergeActivityUpdate(
  current: readonly TurnActivity[] | undefined,
  update: TurnActivity,
): TurnActivity[] {
  const byId = new Map<string, TurnActivity>();
  for (const entry of current ?? []) byId.set(entry.id, { ...entry });

  const existing = byId.get(update.id);
  if (existing && isTerminalActivity(existing.state)) {
    return sortActivity([...byId.values()]);
  }
  if (
    existing &&
    existing.revision !== undefined &&
    update.revision !== undefined &&
    update.revision < existing.revision
  ) {
    return sortActivity([...byId.values()]);
  }
  if (
    existing &&
    existing.revision !== undefined &&
    update.revision === undefined &&
    existing.publicText !== undefined &&
    update.publicText === undefined
  ) {
    // In-place update tanpa publicText tidak boleh menghapus kalimat publik
    // yang sudah dipublikasikan. (Server selalu mengirim record lengkap,
    // jadi cabang ini hanya jaring pengaman.)
    const merged: TurnActivity = { ...existing, ...update };
    if (merged.publicText === undefined)
      merged.publicText = existing.publicText;
    byId.set(update.id, merged);
    return sortActivity([...byId.values()]);
  }

  byId.set(update.id, { ...existing, ...update });
  return sortActivity([...byId.values()]);
}

/**
 * Merge snapshot kanonik (history/pair/run) dengan activity yang sudah
 * diketahui. Snapshot kosong/legacy TIDAK menghapus activity live.
 * Snapshot non-kosong dianggap kanonik, tetapi terminal lokal yang sudah
 * diketahui tidak boleh mundur menjadi running.
 */
export function mergeActivityLists(
  current: TurnActivity[] | undefined,
  incoming: readonly TurnActivity[] | undefined,
): TurnActivity[] | undefined {
  if (!incoming || incoming.length === 0) return current;

  const currentById = new Map(
    (current ?? []).map((entry) => [entry.id, entry]),
  );
  const merged = incoming.map((entry) => {
    const previous = currentById.get(entry.id);
    if (
      previous &&
      isTerminalActivity(previous.state) &&
      !isTerminalActivity(entry.state)
    ) {
      return { ...previous };
    }
    if (
      previous &&
      previous.revision !== undefined &&
      entry.revision !== undefined &&
      entry.revision < previous.revision
    ) {
      // Snapshot pair/history yang datang lebih lambat tidak boleh
      // memundurkan revision yang sudah dipublikasikan lewat live.
      return { ...previous };
    }
    return { ...entry };
  });
  return sortActivity(merged);
}

/**
 * Phase 3 — header untuk accordion aktivitas.
 *
 * Urutan prioritas:
 * 1. Langkah `running` dengan `publicText` (kalimat live terbaru).
 * 2. Langkah `done` terbaru yang punya `publicText` — kalimat model yang
 *    sudah dipublikasikan tidak boleh hilang begitu spinner berhenti.
 * 3. `fallback` (label kategori lokal dari `buildActivityGroupSummary`).
 *
 * "Terbaru" = `order` tertinggi, tie-break `revision` tertinggi.
 * Murni, tanpa i18n dan tanpa I/O.
 */
export function resolveActivityHeaderText(
  activities: readonly TurnActivity[],
  fallback: string,
): string {
  const latestWithText = (
    entries: readonly TurnActivity[],
  ): TurnActivity | undefined =>
    entries.reduce<TurnActivity | undefined>((best, curr) => {
      if (!best) return curr;
      if (curr.order > best.order) return curr;
      if (curr.order === best.order) {
        return (curr.revision ?? 0) > (best.revision ?? 0) ? curr : best;
      }
      return best;
    }, undefined);

  const runningLatest = latestWithText(
    activities.filter(
      (a) => a.state === "running" && a.publicText !== undefined,
    ),
  );
  if (runningLatest) return runningLatest.publicText ?? fallback;

  const doneLatest = latestWithText(
    activities.filter((a) => a.state === "done" && a.publicText !== undefined),
  );
  if (doneLatest) return doneLatest.publicText ?? fallback;

  return fallback;
}

export function closeRunningActivities(
  activity: readonly TurnActivity[] | undefined,
  state: ActivityState,
): TurnActivity[] | undefined {
  if (!activity) return undefined;
  return activity.map((entry) =>
    entry.state === "running" ? { ...entry, state } : { ...entry },
  );
}

// ── Fallback backend lama ──────────────────────────────────────────
// Hanya dipakai saat belum ada `activity.upsert` dari server. Begitu event
// baru datang, representasi server menggantikan fallback.

export function startLegacyThinking(
  existing: readonly TurnActivity[] | undefined,
  beforeIndex: number,
): TurnActivity {
  const order = nextActivityOrder(existing);
  return {
    id: `thinking:legacy:${order}`,
    order,
    beforeIndex: Math.max(0, beforeIndex),
    kind: "thinking",
    state: "running",
  };
}

export function endLegacyThinking(
  existing: readonly TurnActivity[] | undefined,
  state: ActivityState = "done",
): TurnActivity[] | undefined {
  if (!existing) return undefined;
  const running = [...existing]
    .reverse()
    .find((entry) => entry.kind === "thinking" && entry.state === "running");
  if (!running) return existing.map((entry) => ({ ...entry }));
  return mergeActivityUpdate(existing, { ...running, state });
}

export function startLegacyTool(
  existing: readonly TurnActivity[] | undefined,
  callId: string,
  toolName: string,
  beforeIndex: number,
): TurnActivity {
  const id = `tool:${callId}`;
  const previous = existing?.find((entry) => entry.id === id);
  if (previous) return { ...previous };
  return {
    id,
    order: nextActivityOrder(existing),
    beforeIndex: Math.max(0, beforeIndex),
    kind: "tool",
    toolName,
    state: "running",
  };
}

export function endLegacyTool(
  existing: readonly TurnActivity[] | undefined,
  callId: string,
  ok: boolean,
): TurnActivity[] | undefined {
  if (!existing) return undefined;
  const id = `tool:${callId}`;
  const entry = existing.find((item) => item.id === id);
  if (!entry) return existing.map((item) => ({ ...item }));
  return mergeActivityUpdate(existing, {
    ...entry,
    state: ok ? "done" : "failed",
  });
}

// ── Penyusunan item renderer ──────────────────────────────────────

export type TurnRenderItem =
  | {
      kind: "block";
      key: string;
      index: number;
      block: Block;
    }
  | {
      kind: "activity";
      key: string;
      activity: TurnActivity;
    }
  | {
      kind: "recovery";
      key: "recovery";
      message: string;
    };

export interface BuildTurnRenderItemsInput {
  blocks: Block[];
  activity?: readonly TurnActivity[];
  recoveryMessage?: string;
}

/**
 * Urutan tunggal untuk live, reconnect, dan history:
 * - item diurutkan berdasarkan `beforeIndex` lalu `order`.
 * - blok baseline memakai identitas stabil `block:${index}`.
 * - activity memakai `activity:${id}`.
 * - anchor yang melebihi blok lokal TIDAK disisipkan di antara blok yang
 *   belum dipulihkan; ditampilkan satu status pemulihan jujur.
 */
export function buildTurnRenderItems(
  input: BuildTurnRenderItemsInput,
): TurnRenderItem[] {
  const blocks = input.blocks ?? [];
  const seen = new Set<string>();
  const activity = [...(input.activity ?? [])]
    .filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .sort(compareActivity);

  const valid = activity.filter((entry) => entry.beforeIndex <= blocks.length);
  const hasOverflow = activity.some(
    (entry) => entry.beforeIndex > blocks.length,
  );

  const byAnchor = new Map<number, TurnActivity[]>();
  for (const entry of valid) {
    const list = byAnchor.get(entry.beforeIndex) ?? [];
    list.push(entry);
    byAnchor.set(entry.beforeIndex, list);
  }

  const items: TurnRenderItem[] = [];
  for (let index = 0; index <= blocks.length; index++) {
    const anchored = byAnchor.get(index) ?? [];
    anchored.sort(compareActivity);
    for (const entry of anchored) {
      items.push({
        kind: "activity",
        key: `activity:${entry.id}`,
        activity: entry,
      });
    }
    if (index < blocks.length) {
      items.push({
        kind: "block",
        key: `block:${index}`,
        index,
        block: blocks[index]!,
      });
    }
  }

  if (hasOverflow) {
    items.push({
      kind: "recovery",
      key: "recovery",
      message:
        input.recoveryMessage ??
        "Sebagian aktivitas belum dapat dipulihkan. Menunggu data kanonik.",
    });
  }

  return items;
}
