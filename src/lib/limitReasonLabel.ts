// src/lib/limitReasonLabel.ts

import type { Block, LimitReason } from "../types";

export interface LimitReasonDisplayMessage {
  truncated?: boolean;
  limitReason?: LimitReason;
  blocks: Block[];
}

export interface LimitReasonDisplay {
  label: string;
  tone: "warning" | "neutral";
}

/**
 * Phase 3 — label penyebab berhenti di chat. Tidak pernah menebak dari
 * prosa kanonik: hanya membaca `truncated`/`limitReason` yang dikirim
 * backend plus keberadaan blok teks (untuk kasus tool_calls yang sudah
 * dijelaskan inline oleh backend lewat atomic text block).
 *
 * Aturan:
 * - `!truncated` → tidak ada label (Stop user, sukses, error biasa).
 * - `tool_calls` + sudah ada teks kanonik → null (pakai pesan itu).
 * - `tool_calls` tanpa teks → satu label batas tindakan.
 * - `output_tokens` → label batas panjang jawaban.
 * - lainnya (legacy tanpa alasan) → label netral "Jawaban belum lengkap.".
 *
 * Tidak pernah memakai nama tool internal, JSON, atau identifier apapun.
 */
export function resolveLimitReasonDisplay(
  message: LimitReasonDisplayMessage,
  language: string | undefined,
): LimitReasonDisplay | null {
  if (!message.truncated) return null;

  const en = language?.toLowerCase().startsWith("en") ?? false;

  if (message.limitReason === "tool_calls") {
    // Backend selalu menyisipkan blok text "Batas tindakan…" saat
    // limitReason=tool_calls. Kalau blok itu sudah ada, jangan
    // duplikasi label; cukup andalkan pesan kanonik.
    const hasCanonicalText = message.blocks.some(
      (block) => block.type === "text" && block.markdown.trim().length > 0,
    );
    if (hasCanonicalText) return null;
    return {
      label: en ? "Action limit reached" : "Batas tindakan tercapai",
      tone: "warning",
    };
  }

  if (message.limitReason === "output_tokens") {
    return {
      label: en
        ? "Response length limit reached"
        : "Batas panjang jawaban tercapai",
      tone: "warning",
    };
  }

  return {
    label: en ? "Response incomplete" : "Jawaban belum lengkap.",
    tone: "neutral",
  };
}
