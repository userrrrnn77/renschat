// src/lib/turnActivity.ts

import type { Block } from "../types";

export type ActivityKind = "thinking" | "tool" | "drafting";
export type ActivityState = "running" | "done" | "failed" | "stopped";

/**
 * Bentuk publik `activity.upsert` (fase 2 backend menambah `publicText`,
 * `revision`, dan `totalDurationMs`). `drafting` dipakai saat server
 * mempublikasikan kalimat progres sebelum tool pertama.
 */
export interface TurnActivity {
  id: string;
  order: number;
  beforeIndex: number;
  kind: ActivityKind;
  state: ActivityState;
  durationMs?: number;
  toolName?: string;
  publicText?: string;
  revision?: number;
  totalDurationMs?: number;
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
    (entry.durationMs === undefined || typeof entry.durationMs === "number") &&
    (entry.toolName === undefined || typeof entry.toolName === "string") &&
    (entry.revision === undefined || typeof entry.revision === "number") &&
    (entry.publicText === undefined || typeof entry.publicText === "string") &&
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
    if (merged.publicText === undefined) merged.publicText = existing.publicText;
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
 * Phase 3 — header untuk accordion aktivitas. Saat ada langkah running
 * dengan `publicText`, header = kalimat terbaru (order/revision tertinggi).
 * Bila tidak ada, header = `fallback` (label kategori lokal dari
 * `buildActivityGroupSummary`). Murni, tanpa i18n dan tanpa I/O.
 */
export function resolveActivityHeaderText(
  activities: readonly TurnActivity[],
  fallback: string,
): string {
  const running = activities.filter(
    (a) => a.state === "running" && a.publicText !== undefined,
  );
  if (running.length === 0) return fallback;
  const latest = running.reduce((best, curr) => {
    if (curr.order > best.order) return curr;
    if (curr.order === best.order) {
      return (curr.revision ?? 0) > (best.revision ?? 0) ? curr : best;
    }
    return best;
  });
  return latest.publicText ?? fallback;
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
