// src/lib/turnActivityView.ts

import type { Block } from "../types";
import type { TurnActivity, TurnRenderItem } from "./turnActivity";

// ── Pengelompokan berurutan ────────────────────────────────────────
// Gabungkan hanya aktivitas yang berdampingan tanpa blok apa pun di
// antaranya (teks, file, kode, tabel, dst.). Setiap blok atau status
// pemulihan mereset akumulator.

export type ViewItem =
  | { kind: "block"; key: string; index: number; block: Block }
  | { kind: "activity-group"; key: string; activities: TurnActivity[] }
  | { kind: "recovery"; key: "recovery"; message: string };

export function groupRenderItems(
  items: TurnRenderItem[],
  groupIdPrefix?: string,
): ViewItem[] {
  const out: ViewItem[] = [];
  let buffer: TurnActivity[] = [];
  const flush = (): void => {
    if (buffer.length === 0) return;
    out.push({
      kind: "activity-group",
      key: `${groupIdPrefix ?? "activity-group"}:${buffer[0]!.beforeIndex}:${buffer[0]!.id}`,
      activities: buffer,
    });
    buffer = [];
  };

  for (const item of items) {
    if (item.kind === "activity") {
      buffer.push(item.activity);
      continue;
    }
    flush();
    if (item.kind === "block") {
      out.push({
        kind: "block",
        key: item.key,
        index: item.index,
        block: item.block,
      });
    } else {
      out.push(item);
    }
  }
  flush();
  return out;
}

// ── Kartu file ─────────────────────────────────────────────────────

export interface FileCard {
  key: string;
  index: number;
  fileId: string;
  version: number;
  block: Block & { type: "file" };
}

/**
 * Ambil kartu file dari `blocks[]` dan dedupe berdasarkan `fileId` +
 * `version`. Urutan mengikuti blok BE. File berbeda dengan nama sama
 * tetap tampil karena kuncinya fileId, bukan nama.
 */
export function extractFileCards(blocks: Block[]): FileCard[] {
  const seen = new Set<string>();
  const cards: FileCard[] = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (!block || block.type !== "file") continue;
    const key = `file:${block.fileId}:${block.version}`;
    if (seen.has(key)) continue;
    seen.add(key);
    cards.push({
      key,
      index,
      fileId: block.fileId,
      version: block.version,
      block,
    });
  }
  return cards;
}

// ── Korelasi tool ↔ kartu file ─────────────────────────────────────
// Tool file yang berjalan dengan `beforeIndex` yang sudah memiliki kartu
// file dianggap "sudah terwakili" oleh kartu. Ini yang mencegah munculnya
// pesan "file siap" berdasarkan tool.end saja dan mencegah spinner
// berulang pada paralel tool.

const FILE_PRODUCING_TOOLS: ReadonlySet<string> = new Set([
  "create_file",
  "generate_pdf",
  "present_files",
]);

export function isFileProducingTool(name: string | undefined): boolean {
  return name !== undefined && FILE_PRODUCING_TOOLS.has(name);
}

/**
 * Kembalikan set `id` aktivitas yang kartu filenya sudah terlihat di
 * anchor yang sama. UI dapat memperlakukan baris aktivitas sebagai
 * "terhubung secara visual" dengan kartu.
 */
export function findUnifiedFileActivity(
  items: TurnRenderItem[],
  fileCards: FileCard[],
): Set<string> {
  // Phase 5 — group file-producing tool activities by anchor. Hiding a
  // row is only safe when there is exactly one tool at that anchor:
  // two `create_file` calls producing two cards must stay distinguishable
  // ("Menulis sum.ts" vs "Menulis utils.ts"), so we do NOT hide them.
  const anchorsWithCards = new Set(fileCards.map((card) => card.index));

  const toolsByAnchor = new Map<number, string[]>();
  for (const item of items) {
    if (item.kind !== "activity") continue;
    const activity = item.activity;
    if (activity.kind !== "tool") continue;
    if (!isFileProducingTool(activity.toolName)) continue;
    if (activity.state !== "done") continue;
    const list = toolsByAnchor.get(activity.beforeIndex) ?? [];
    list.push(activity.id);
    toolsByAnchor.set(activity.beforeIndex, list);
  }

  const unified = new Set<string>();
  for (const [anchor, ids] of toolsByAnchor) {
    if (!anchorsWithCards.has(anchor)) continue;
    // Exactly one file-producing tool at this anchor: the visible card(s)
    // already convey the outcome, so the row is redundant.
    if (ids.length === 1) unified.add(ids[0]!);
    // ids.length >= 2 → keep all rows visible so two writes stay
    // distinguishable even when two cards appear at the same anchor.
  }
  return unified;
}

/**
 * A group made only of terminal "done" thinking entries carries no
 * actionable signal — the answer body already implies the model thought —
 * and renders no widget after Phase 2. Running/failed/stopped thinking
 * and any tool activity keep the group visible.
 *
 * Phase 3 — grup thinking `done` yang memuat `publicText` TIDAK silent:
 * kalimat model yang sudah dipublikasikan harus tetap terbaca setelah
 * grup tutup. `ActivityGroup` memakai helper ini untuk memutuskan
 * `return null`, jadi perubahan di sini sudah berlaku di komponen tanpa
 * mengubah guard-nya.
 */
export function isSilentThinkingGroup(
  activities: readonly TurnActivity[],
): boolean {
  if (activities.length === 0) return false;
  if (activities.some((entry) => entry.publicText !== undefined)) {
    return false;
  }
  return activities.every(
    (entry) => entry.kind === "thinking" && entry.state === "done",
  );
}
