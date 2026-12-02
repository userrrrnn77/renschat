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
import {
  fallbackResearchLabel,
  type ResearchProgressState,
} from "./researchProgress";
import { getToolProgressLabel } from "./toolLabels";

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

  const messages = session.messages;
  const last = messages.length > 0 ? messages[messages.length - 1] : null;
  const active =
    last && last.role === "assistant" && last.status === "streaming"
      ? last
      : null;

  // 2. Running tool — most recently started wins. `tool.start` appends to
  //    `tools[]` and `tool.end` mutates in place, so array order reflects
  //    start order. The last still-running entry is the freshest one.
  if (active?.tools && active.tools.length > 0) {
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
  //    so a stale run cannot leak into the next turn.
  const research = session.researchProgress;
  if (
    active &&
    research &&
    research.state === "running" &&
    research.runId === active.id
  ) {
    const locale = localeFor(language);
    const label =
      research.locale === locale && research.currentLabel
        ? research.currentLabel
        : fallbackResearchLabel("running", locale);
    return { key: `research:${research.runId}:${label}`, label };
  }

  // 4. First visible text/code suppresses the status line. A new tool or
  //    research step starting later re-enters at (2)/(3), which is how the
  //    line "re-shows" after output per the contract.
  if (active && hasVisibleOutput(active)) return null;

  // 5. Retrieving / preparing fallback. `phase === "clarifying"` without a
  //    pending question falls through to preparing (wait-for-clarification
  //    only applies when there truly is a pending question, handled above).
  const locale = localeFor(language);
  if (session.phase === "retrieving") {
    return { key: "phase:retrieving", label: RETRIEVING[locale] };
  }
  return { key: "phase:preparing", label: PREPARING[locale] };
}
