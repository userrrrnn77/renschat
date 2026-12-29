// src/lib/composerActivity.ts
//
// Pure resolver for the one-line activity label shown above the composer.
// Reads only from the chat store's already-reduced session snapshot, so the
// UI never opens a second SSE connection nor keeps its own tool/research
// lifecycle copy.
//
// Priority (evaluated top-down, matching the Phase 1 contract):
//   1. Session not streaming / pending clarification  → null
//   2. Running tool (most recently started)           → tool label
//   3. Research running on the same turn               → research label
//   4. Text/code already visible                       → null
//   5. Retrieving / preparing                          → generic label
//
// `key` is stable across renders that resolve to the same semantic state,
// so callers can memoize on it. `label` is already localized to the UI
// language passed in (same convention as `getToolProgressLabel`).

import type { ChatMessage, PendingClarification, StreamPhase } from "../types";
import type { ResearchProgressState } from "./researchProgress";
import { getToolProgressLabel } from "./toolLabels";
import { isSilentThinkingGroup } from "./turnActivityView";
import { activeWaitPhase } from "./streamPhase";

/**
 * Minimal slice of the chat store's `bySession[id]` shape that the resolver
 * needs. The store's session object is structurally assignable to this, so
 * the resolver can be called straight from a Zustand selector.
 */
export interface ComposerActivitySession {
  streaming: boolean;
  phase: StreamPhase;
  pendingClarification: PendingClarification | null;
  researchProgress: ResearchProgressState | null;
  messages: ChatMessage[];
}

export interface ComposerActivity {
  /** Stable identity — changes only when the displayed source/label changes. */
  key: string;
  /** Human-readable label, already localized to the UI language. */
  label: string;
}

const PREPARING = {
  id: "Menyiapkan jawaban…",
  en: "Preparing a response…",
} as const;

const RETRIEVING = {
  id: "Mengambil konteks…",
  en: "Gathering context…",
} as const;

function localeFor(language: string | undefined): "id" | "en" {
  return language?.toLowerCase().startsWith("en") ? "en" : "id";
}

function hasVisibleOutput(message: ChatMessage): boolean {
  for (const block of message.blocks) {
    if (!block) continue;
    if (block.type === "text" && block.markdown.length > 0) return true;
    if (block.type === "code" && block.content.length > 0) return true;
  }
  return false;
}

/**
 * Returns the current one-line activity for the given chat session, or
 * `null` when nothing should be shown above the composer.
 */
export function resolveComposerActivity(
  session: ComposerActivitySession | undefined | null,
  language: string | undefined,
): ComposerActivity | null {
  if (!session) return null;
  if (!session.streaming) return null;
  if (session.pendingClarification) return null;

  // Phase 2 — `checking_safety` is rendered inline at the active
  // assistant message (see AssistantMessage). Composer must stay quiet
  // so the same label is not shown twice.
  if (session.phase === "checking_safety") return null;

  // Fase menunggu eksplisit dirender inline di pesan (ThinkingIndicator
  // + elapsed); composer diam agar label tidak dobel.
  const lastMsg = session.messages[session.messages.length - 1];
  if (
    activeWaitPhase(
      lastMsg?.role === "assistant" ? lastMsg.activity : undefined,
      session.phase,
    )
  ) {
    return null;
  }

  const messages = session.messages;
  const last = messages.length > 0 ? messages[messages.length - 1] : null;
  const active =
    last && last.role === "assistant" && last.status === "streaming"
      ? last
      : null;

  // Canonical activity (Phase 1) that the message renderer will actually
  // draw. Non-silent activity groups own the activity indicator for the
  // turn; legacy `tools[]` only adds a label when canonical is empty or
  // only done thinking.
  const canonical = active?.activity;
  const hasCanonicalActivity =
    !!canonical &&
    canonical.length > 0 &&
    !isSilentThinkingGroup(canonical);

  // 2. Running legacy tool — most recently started wins. `tool.start`
  //    appends to `tools[]` and `tool.end` mutates in place, so array
  //    order reflects start order. Skipped when the canonical activity
  //    list already renders the same work in the message.
  if (!hasCanonicalActivity && active?.tools && active.tools.length > 0) {
    for (let i = active.tools.length - 1; i >= 0; i -= 1) {
      const tool = active.tools[i];
      if (tool.status === "running") {
        return {
          key: `tool:${tool.callId}`,
          label: getToolProgressLabel(tool.name, "running", language),
        };
      }
    }
  }

  // 3. Research running on the same turn. `runId` equals the active
  //    assistant message id (see `applyResearchProgress` in chatStore),
  //    so a stale run cannot leak into the next turn. UnifiedProgressPanel
  //    is the single owner of research activity in the message, so the
  //    composer stays quiet whenever it would duplicate that panel.
  const research = session.researchProgress;
  if (
    active &&
    research &&
    research.state === "running" &&
    research.runId === active.id
  ) {
    return null;
  }

  // 4. First visible text/code suppresses the status line. Phase 2: a
  //    rendered activity group (summary in the message) also suppresses
  //    the composer's generic status — only silent "done thinking" is
  //    allowed to fall through so a lone waiting indicator still appears.
  if (active) {
    if (hasVisibleOutput(active)) return null;
    if (hasCanonicalActivity) return null;
  }

  // 5. Retrieving / preparing fallback. `phase === "clarifying"` without a
  //    pending question falls through to preparing (wait-for-clarification
  //    only applies when there truly is a pending question, handled above).
  const locale = localeFor(language);
  if (session.phase === "retrieving") {
    return { key: "phase:retrieving", label: RETRIEVING[locale] };
  }
  return { key: "phase:preparing", label: PREPARING[locale] };
}
