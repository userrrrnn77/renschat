// src/components/composer/ComposerActivityLine.tsx
//
// One-line activity indicator rendered immediately above the composer input.
// Deliberately isolated into its own component so that:
//   * The expensive composer tree (textarea, attachments, toolbar) does not
//     re-render when the activity label changes.
//   * This component does not re-render on every SSE token — the Zustand
//     selector returns a shallow-comparable {key, label} object, and
//     useShallow short-circuits when the semantic state is unchanged.
//   * When the resolver returns null, this component returns null, so no
//     visual space is reserved.

import { memo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useChatStore } from "../../store/chatStore";
import { resolveComposerActivity } from "../../lib/composerActivity";

interface ComposerActivityLineProps {
  sessionId: string;
}

export const ComposerActivityLine = memo(function ComposerActivityLine({
  sessionId,
}: ComposerActivityLineProps) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;

  const activity = useChatStore(
    useShallow((s) => {
      const resolved = resolveComposerActivity(
        s.bySession[sessionId],
        language,
      );
      return resolved ? { key: resolved.key, label: resolved.label } : null;
    }),
  );

  if (!activity) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="mb-1 flex items-center gap-2 px-1 text-xs text-muted">
      <span
        aria-hidden="true"
        className="inline-block size-1.5 shrink-0 rounded-full bg-current motion-safe:animate-pulse"
      />
      <span className="truncate">{activity.label}</span>
    </div>
  );
});
