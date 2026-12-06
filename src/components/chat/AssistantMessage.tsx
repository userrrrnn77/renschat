// src/components/chat/AssistantMessage.tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { useComposerStore } from "../../store/composerStore";
import { useChatStore } from "../../store/chatStore";
import { useMediaStore } from "../../store/mediaStore";
import { BlockRenderer } from "../blocks/BlockRenderer";
import { ClarificationCard } from "./ClarificationCard";
import { UnifiedProgressPanel } from "./UnifiedProgressPanel";
import { copyToClipboard } from "../../lib/copy";
import { Spinner } from "../ui/Spinner";
import { Copy, Check, RotateCcw } from "lucide-react";
import type { ChatMessage } from "../../types";
import { useTranslation } from "react-i18next";
import {
  redactForUser,
  sanitizeAssistantText,
} from "../../lib/sanitizeAssistantText";
import { errorI18nKey, errorKind, isRetryable } from "../../lib/errorMessages";
import { WebSourcesList } from "./WebSourcesList";
import { RatingWidget } from "./RatingWidget";
import { SkyvernJobCard } from "./SkyvernJobCard";
import { useSkyvernStore } from "../../store/skyvernStore";

const skyvernEnabled = import.meta.env.VITE_SKYVERN_ENABLED === "true";

export function AssistantMessage({
  message,
  sessionId,
  isLast,
}: {
  message: ChatMessage;
  sessionId: string;
  isLast: boolean;
}) {
  const { t, i18n } = useTranslation();

  const [copied, setCopied] = useState(false);

  const isStreaming = message.status === "streaming";
  const setDonateOpen = useMediaStore((s) => s.setDonateOpen);
  const regenerate = useChatStore((s) => s.regenerate);

  const session = useChatStore((s) => s.bySession[sessionId]);
  const pendingClarification = session?.pendingClarification ?? null;
  const globalStreaming = session?.streaming ?? false;
  // Phase 15B — regenerate/retry ikut mengirim toggle global composer
  // agar body memenuhi kontrak BE 15A (`deepThink: true|false|undefined`).
  // Tanpa ini BE menerima `deepThink: undefined` dan jatuh ke default,
  // padahal user kemungkinan masih mengaktifkan DeepThink.
  const globalDeepResearch = useComposerStore((s) => s.globalDeepResearch);
  const globalDeepThink = useComposerStore((s) => s.globalDeepThink);

  // Phase 18B — Skyvern workflow tracking. Selectors dibaca per-field
  // untuk menghindari re-render boros. `hydrate` idempoten dan hanya
  // memanggil backend saat cache lokal kosong.
  const skyvernJobId = useSkyvernStore(
    (s) => s.jobIdBySession[sessionId] ?? null,
  );
  const skyvernJob = useSkyvernStore((s) =>
    skyvernJobId ? s.jobs[skyvernJobId] ?? null : null,
  );
  const hydrateSkyvern = useSkyvernStore((s) => s.hydrate);
  const reloadSkyvern = useSkyvernStore((s) => s.reload);
  const stopSkyvern = useSkyvernStore((s) => s.stop);
  const replaySkyvern = useSkyvernStore((s) => s.start);

  useEffect(() => {
    if (!skyvernEnabled || !isLast) return;
    void hydrateSkyvern(sessionId);
  }, [isLast, sessionId, hydrateSkyvern]);

  const errKind = message.error ? errorKind(message.error.code) : null;
  const localizedError = useMemo(() => {
    if (!message.error) return null;
    const fallback = redactForUser(message.error.message);

    if (message.error.code === "COMMAND_NOT_EXECUTED") {
      return t("chat.commandNotExecuted");
    }

    if (message.error.code === "FILE_ACTION_INCOMPLETE") {
      return t("chat.fileActionIncomplete");
    }
    const key = errorI18nKey(message.error.code);
    const translated = t(key);
    return translated && translated !== key ? translated : fallback;
  }, [message.error, t]);

  const handleCopy = (): void => {
    const text = message.blocks
      .map((b) => {
        if (b.type === "text") return sanitizeAssistantText(b.markdown);
        if (b.type === "code")
          return `\`\`\`${b.language}\n${b.content}\n\`\`\``;
        return "";
      })
      .filter(Boolean)
      .join("\n\n");
    copyToClipboard(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleRegenerate = (): void => {
    if (globalStreaming) return;
    if (message.blocks.length === 0 && message.status !== "error") return;
    void regenerate(
      sessionId,
      message.id,
      globalDeepResearch,
      globalDeepThink,
    );
  };

  const mp = message.mediaProgress;
  const hasVisibleOutput = message.blocks.some(
    (b) =>
      (b.type === "text" && b.markdown.length > 0) ||
      (b.type === "code" && b.content.length > 0),
  );
  // Media pill only when the composer activity line is not already carrying
  // the same message: visible output hides the composer line, and a finished
  // stream leaves the composer idle while a background job keeps running.
  const showMediaProgress =
    mp !== undefined &&
    (mp.status === "queued" || mp.status === "running") &&
    (!isStreaming || hasVisibleOutput) &&
    !pendingClarification;

  const mediaProgressLabel =
    mp?.kind === "image" ? t("chat.makingImage") : t("chat.makingVideo");

  if (message.receiptOnly) {
    return (
      <p role="status" className="py-4 text-sm text-muted">
        {t("chat.turnReceived")}
      </p>
    );
  }

  const canRetryFromError =
    message.status === "error" &&
    !message.id.startsWith("tmp-") &&
    isRetryable(message.error?.code) &&
    isLast &&
    !globalStreaming;

  const canRegenerate =
    !message.id.startsWith("tmp-") &&
    isLast &&
    !globalStreaming &&
    !isStreaming &&
    (message.status !== "error" || message.truncated === true) &&
    message.blocks.length > 0;

  return (
    <div className="flex flex-col gap-4 py-4 group">
      {isLast &&
        !pendingClarification &&
        (session?.researchProgress?.runId === message.id ||
          message.thinking) && (
          <UnifiedProgressPanel
            researchProgress={
              session?.researchProgress?.runId === message.id
                ? session.researchProgress
                : null
            }
            thinking={message.thinking ?? null}
            isStreaming={isStreaming}
          />
        )}

      {skyvernEnabled && isLast && !pendingClarification && skyvernJob && (
        <SkyvernJobCard
          job={skyvernJob}
          locale={i18n.language.startsWith("en") ? "en" : "id"}
          onStop={() => void stopSkyvern(skyvernJob.id)}
          onReload={() => void reloadSkyvern(skyvernJob.id)}
          onReplay={() =>
            void replaySkyvern({
              sessionId,
              period: skyvernJob.period,
              refresh: true,
            })
          }
        />
      )}

      <div
        data-reply-source={message.id}
        className="flex min-w-0 flex-col gap-4">
        {message.blocks.map((block, i) => (
          <div key={i}>
            <BlockRenderer
              webSources={message.webSources}
              block={block}
              sessionId={sessionId}
              isLast={isLast}
              isStreaming={isStreaming}
            />
          </div>
        ))}
      </div>

      {!!message.webSources?.length && (
        <WebSourcesList key={message.id} sources={message.webSources} />
      )}

      {showMediaProgress && (
        <div
          aria-live="polite"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-surface2 border border-line self-start">
          <Spinner className="w-3 h-3" />
          <span>{mediaProgressLabel}</span>
        </div>
      )}

      {pendingClarification && isStreaming && (
        <ClarificationCard
          sessionId={sessionId}
          clarification={pendingClarification}
        />
      )}

      {localizedError && message.error?.code !== "OUTPUT_TRUNCATED" && (
        <div className="text-sm text-danger bg-danger/10 border border-danger/20 p-3 rounded-lg">
          <p className="whitespace-pre-wrap wrap-break-word">
            {localizedError}
          </p>
          {message.id.startsWith("tmp-") && errKind === "network" && (
            <p className="mt-1">{t("errors.checkHistory")}</p>
          )}
          {(errKind === "credits" || canRetryFromError) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {errKind === "credits" && (
                <button
                  type="button"
                  onClick={() => setDonateOpen(true)}
                  className="px-3 py-1.5 rounded-md bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors">
                  {t("chat.openDonation")}
                </button>
              )}
              {canRetryFromError && (
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="px-3 py-1.5 rounded-md bg-surface border border-line text-ink text-xs font-medium hover:bg-surface2 transition-colors flex items-center gap-1">
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t("chat.retry")}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {message.truncated === true && (
        <p
          role="status"
          className="text-xs text-warning bg-warning/10 border border-warning/20 px-2 py-1 rounded-md self-start">
          {t("chat.outputTruncated", {
            defaultValue: "Output terpotong karena batas token.",
          })}
        </p>
      )}

      {!isStreaming && message.blocks.length > 0 && (
        <div className="renschat-actions mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted transition-opacity">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 hover:text-ink transition-colors">
            {copied ? (
              <Check className="w-4 h-4 text-success" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            {t("common.copy")}
          </button>
          {message.status === "done" && !message.id.startsWith("tmp-") && (
            <RatingWidget sessionId={sessionId} messageId={message.id} />
          )}
          {canRegenerate && (
            <button
              type="button"
              onClick={handleRegenerate}
              className="flex items-center gap-1 hover:text-ink transition-colors"
              title={t("chat.regenerate")}>
              <RotateCcw className="w-4 h-4" />
              {t("chat.regenerate")}
            </button>
          )}
          {message.status === "aborted" && (
            <span className="text-warning font-medium">
              {t("chat.stopped")}
            </span>
          )}
          {message.status === "error" && (
            <span className="text-danger font-medium">
              {t("chat.errorOccurred")}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
