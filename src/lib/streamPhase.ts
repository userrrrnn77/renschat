// src/lib/streamPhase.ts
//
// Fase menunggu eksplisit dari backend: self-check (verifying), revisi
// jawaban (revising), dan fallback provider (retrying). Bentuk final BE:
// BUKAN event baru — reuse event `status` + field `phase`, pola sama
// dengan checking_safety/generating:
//   event: status / data: {"phase":"verifying"}
//   event: status / data: {"phase":"revising"}
//   event: status / data: {"phase":"retrying","attempt":2}
// verifying tepat sebelum verifier self-check; revising hanya bila
// temuan valid; retrying saat attempt fallback >=2 benar-benar mulai
// (attempt 1-based, tanpa provider/model di payload). Fase bertahan
// sampai status berikutnya atau message.end. Id activity attempt>=2
// ber-namespace (mis. thinking:a2:0) dengan order lanjutan: FE
// memperlakukan id opaque dan sort by order (sudah begitu).
// Konsumsi tetap defensif: status tak dikenal diabaikan aman.

import {
  isTurnActivity,
  type TurnActivity,
} from "./turnActivity";

export type WaitPhase = "verifying" | "revising" | "retrying";

export const WAIT_PHASES: readonly WaitPhase[] = [
  "verifying",
  "revising",
  "retrying",
];

export function isWaitPhase(value: unknown): value is WaitPhase {
  return (
    value === "verifying" || value === "revising" || value === "retrying"
  );
}

/**
 * Baca fase menunggu dari bentuk apa pun yang masuk akal:
 * string langsung, atau objek dengan salah satu field
 * phase/status/state/kind/activityStatus (termasuk bersarang di
 * `activity`). Nilai tak dikenal → null (diabaikan).
 */
export function parseWaitPhase(raw: unknown): WaitPhase | null {
  if (isWaitPhase(raw)) return raw;
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  for (const key of ["phase", "status", "state", "kind", "activityStatus"]) {
    if (isWaitPhase(rec[key])) return rec[key];
  }
  if (rec.activity && typeof rec.activity === "object") {
    return parseWaitPhase(rec.activity);
  }
  return null;
}

const KNOWN_PHASES = new Set([
  "clarifying",
  "retrieving",
  "generating",
  "checking_safety",
  ...WAIT_PHASES,
]);

/**
 * Parse event `status` defensif: terima {phase} lama maupun
 * {status}/{state} baru. Fase tak dikenal → null, pemanggil TIDAK
 * mengubah phase yang sedang tampil (bukan menimpanya dengan sampah).
 */
export function parseStreamPhase(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  for (const key of ["phase", "status", "state"]) {
    const value = rec[key];
    if (typeof value === "string" && KNOWN_PHASES.has(value)) return value;
  }
  return null;
}

/**
 * Normalisasi satu `activity.upsert` mentah menjadi TurnActivity.
 * Selain bentuk kanonik lama, terima varian fase menunggu:
 * - { ..., status: "verifying" }            (field status tambahan)
 * - { ..., kind: "verifying", state: "running" }
 * - { ..., kind: "thinking", state: "verifying" }
 * Ketiganya menjadi kind "thinking" + waitStatus, id attempt dipertahankan
 * apa adanya sehingga tiap attempt adalah baris activity tersendiri.
 * Bentuk yang tidak valid sama sekali → null (diabaikan aman).
 */
export function normalizeTurnActivity(raw: unknown): TurnActivity | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = { ...(raw as Record<string, unknown>) };
  const wait = parseWaitPhase(rec);
  if (isWaitPhase(rec.kind)) rec.kind = "thinking";
  if (isWaitPhase(rec.state)) rec.state = "running";
  // Field status asing tidak boleh ikut tersimpan sebagai kebenaran UI.
  delete rec.status;
  if (!isTurnActivity(rec)) return null;
  return wait ? { ...rec, waitStatus: wait } : rec;
}

/**
 * Fase menunggu yang sedang aktif untuk satu pesan: activity running
 * dengan waitStatus terbaru (order tertinggi) menang; bila tidak ada,
 * phase sesi dipakai. Activity terminal tidak lagi "menunggu".
 */
export function activeWaitPhase(
  activity: readonly TurnActivity[] | undefined,
  sessionPhase: unknown,
): WaitPhase | null {
  let best: TurnActivity | undefined;
  for (const entry of activity ?? []) {
    if (entry.state !== "running" || !isWaitPhase(entry.waitStatus)) continue;
    if (!best || entry.order >= best.order) best = entry;
  }
  if (best?.waitStatus) return best.waitStatus;
  return isWaitPhase(sessionPhase) ? sessionPhase : null;
}

/** Kunci stabil indikator: berganti attempt/fase = timer elapsed mulai lagi. */
export function waitPhaseKey(
  activity: readonly TurnActivity[] | undefined,
  sessionPhase: unknown,
): string | null {
  let best: TurnActivity | undefined;
  for (const entry of activity ?? []) {
    if (entry.state !== "running" || !isWaitPhase(entry.waitStatus)) continue;
    if (!best || entry.order >= best.order) best = entry;
  }
  if (best?.waitStatus) return `${best.waitStatus}:${best.id}`;
  return isWaitPhase(sessionPhase) ? `${sessionPhase}:phase` : null;
}

/** Attempt 1-based dari payload status retrying; selain itu null. */
export function parseWaitAttempt(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const attempt = (raw as Record<string, unknown>).attempt;
  return typeof attempt === "number" &&
    Number.isInteger(attempt) &&
    attempt >= 1
    ? attempt
    : null;
}
