// src/components/chat/AssistantMessage.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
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
import {
  errorI18nKey,
  errorKind,
  isDuplicateErrorText,
  isRetryable,
  isUnmappedErrorCode,
} from "../../lib/errorMessages";
import { WebSourcesList } from "./WebSourcesList";
import { SourcesList } from "./SourcesList";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { activeWaitPhase, waitPhaseKey } from "../../lib/streamPhase";
import { RatingWidget } from "./RatingWidget";
import { SkyvernJobCard } from "./SkyvernJobCard";
import { useSkyvernStore } from "../../store/skyvernStore";
import { ActivityGroup, TurnDoneSummary } from "./ActivityGroup";
import { buildTurnRenderItems } from "../../lib/turnActivity";
import {
  extractFileCards,
  findUnifiedFileActivity,
  groupRenderItems,
  isSilentThinkingGroup,
} from "../../lib/turnActivityView";
import { resolveLimitReasonDisplay } from "../../lib/limitReasonLabel";

const skyvernEnabled = import.meta.env.VITE_SKYVERN_ENABLED === "true";

class ActivityGroupErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    // eslint-disable-next-line no-console
    console.error("[ActivityGroup] render error", err);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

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
  // Fase pemeriksaan yang pernah terjadi turn ini, untuk ringkasan
  // selesai mandiri; activity terminal bisa kehilangan waitStatus.
  const seenWaitPhases = useRef<Set<string>>(new Set());
  for (const entry of message.activity ?? []) {
    if (entry.waitStatus) seenWaitPhases.current.add(entry.waitStatus);
  }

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
  const globalResearchMode = useComposerStore((s) => s.globalResearchMode);
  const globalDeepThink = useComposerStore((s) => s.globalDeepThink);

  // Phase 18B — Skyvern workflow tracking. Selectors dibaca per-field
  // untuk menghindari re-render boros. `hydrate` idempoten dan hanya
  // memanggil backend saat cache lokal kosong.
  const skyvernJobId = useSkyvernStore(
    (s) => s.jobIdBySession[sessionId] ?? null,
  );
  const skyvernJob = useSkyvernStore((s) =>
    skyvernJobId ? (s.jobs[skyvernJobId] ?? null) : null,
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

    if (message.error.code === "FILE_ACTION_INCOMPLETE") {
      return t("chat.fileActionIncomplete");
    }
    // Kode tak dikenal: pesan spesifik backend menang atas banner generik.
    if (
      isUnmappedErrorCode(message.error.code) &&
      fallback &&
      fallback !== message.error.code
    ) {
      return fallback;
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
      globalResearchMode === "search",
      globalDeepThink,
      globalResearchMode === "dive",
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

  // Phase 7 — semua kegagalan verifikasi safety (SAFETY_TIMEOUT,
  // SAFETY_AMBIGUOUS, SAFETY_ERROR) dipetakan ke outcome
  // `verification_unavailable` oleh backend dan berbagi pesan
  // "Verifikasi keamanan sementara tidak dapat diselesaikan…". Tangani
  // sebagai satu blok terpisah: pesan spesifik dari backend + aksi
  // "Coba lagi". Blok teks dari backend di-suppress di
  // `buildTurnRenderItems` di bawah, dan banner generik di-skip agar
  // tidak muncul dua kali untuk error yang sama.
  const safetyVerificationCode =
    message.status === "error"
      ? (message.error?.code ?? message.errorCode)
      : undefined;
  const isSafetyVerificationFailure =
    safetyVerificationCode === "SAFETY_TIMEOUT" ||
    safetyVerificationCode === "SAFETY_AMBIGUOUS" ||
    safetyVerificationCode === "SAFETY_ERROR";

  const canRetryFromError =
    message.status === "error" &&
    !message.id.startsWith("tmp-") &&
    isRetryable(message.error?.code) &&
    isLast &&
    !globalStreaming;

  // Phase 6 — izinkan regenerate untuk turn berstatus error walau tanpa
  // blok yang terlihat: kegagalan bisa terjadi sebelum blok pertama,
  // tetapi user tetap butuh jalan keluar dari pesan yang sama. Turn
  // non-error masih mewajibkan minimal satu blok agar tidak me-regenerate
  // pesan kosong.
  const canRegenerate =
    !message.id.startsWith("tmp-") &&
    isLast &&
    !globalStreaming &&
    !isStreaming &&
    (message.status === "error" || message.blocks.length > 0);

  const attachmentNames = (() => {
    const msgs = session?.messages ?? [];
    const idx = msgs.findIndex((m) => m.id === message.id);
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (msgs[i]?.role === "user") {
        return (msgs[i]?.attachments ?? []).map((a) => a.name);
      }
    }
    return [];
  })();
  const sourceCount =
    (message.sources?.length ?? 0) + (message.webSources?.length ?? 0);
  const totalDurationMs = (message.activity ?? []).reduce<number | undefined>(
    (max, a) =>
      a.totalDurationMs === undefined
        ? max
        : max === undefined
          ? a.totalDurationMs
          : Math.max(max, a.totalDurationMs),
    undefined,
  );

  return (
    <div className="flex flex-col gap-4 py-4 group">
      {isLast &&
        !pendingClarification &&
        session?.researchProgress?.runId === message.id && (
          <UnifiedProgressPanel
            researchProgress={session.researchProgress}
            thinking={null}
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

      {isStreaming &&
        !pendingClarification &&
        session?.phase === "checking_safety" &&
        message.blocks.length === 0 && (
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="flex items-center gap-2 text-sm text-muted">
            <Spinner className="w-4 h-4" />
            <span>{t("chat.checkingSafety")}</span>
          </div>
        )}

      {isStreaming &&
        !pendingClarification &&
        (() => {
          const wait = activeWaitPhase(message.activity, session?.phase);
          if (!wait) return null;
          // Label retrying hanya selama belum ada output terlihat;
          // sesudahnya spinner activity yang mengambil alih.
          if (wait === "retrying" && hasVisibleOutput) return null;
          return (
            <ThinkingIndicator
              phase={wait}
              waitKey={`${waitPhaseKey(message.activity, session?.phase) ?? wait}:${session?.phaseAttempt ?? ""}`}
              attempt={session?.phaseAttempt}
            />
          );
        })()}

      {isStreaming &&
        message.streamStalled &&
        !activeWaitPhase(message.activity, session?.phase) && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-sm text-amber-600 dark:text-amber-400">
          <Spinner className="w-4 h-4" />
          <span>
            {i18n.language.startsWith("en")
              ? "No response from the server for a while — still waiting, your message is not lost."
              : "Server belum merespons cukup lama — masih menunggu, pesanmu tidak hilang."}
          </span>
        </div>
      )}

      <div
        data-reply-source={message.id}
        className="flex min-w-0 flex-col gap-4">
        {(() => {
          const renderItems = buildTurnRenderItems({
            blocks: isSafetyVerificationFailure ? [] : message.blocks,
            activity: message.activity,
          });
          const fileCards = extractFileCards(message.blocks);
          const unified = findUnifiedFileActivity(renderItems, fileCards);
          const viewItems = groupRenderItems(renderItems, message.id);
          const seenFiles = new Set<string>();
          const lastPlanKey = [...viewItems]
            .reverse()
            .find((item) => item.kind === "block" && item.block.type === "plan")
            ?.key;
          // Turn selesai tanpa grup aktivitas yang terlihat (grup
          // thinking murni silent, atau tidak ada activity sama
          // sekali) tetap menampilkan ringkasan hasil bila ada
          // konteks lampiran/sumber/fase pemeriksaan. Bila grup
          // terlihat, header-nya yang membawa ringkasan (tanpa dobel).
          const hasVisibleGroup = viewItems.some(
            (item) =>
              item.kind === "activity-group" &&
              !isSilentThinkingGroup(item.activities) &&
              item.activities.some((a) => !unified.has(a.id)),
          );
          const showStandaloneSummary =
            !isStreaming &&
            message.status === "done" &&
            !hasVisibleGroup &&
            (attachmentNames.length > 0 ||
              sourceCount > 0 ||
              seenWaitPhases.current.size > 0);
          return (
            <>
              {showStandaloneSummary && (
                <TurnDoneSummary
                  context={{ attachmentNames, sourceCount }}
                  waitPhases={seenWaitPhases.current}
                  totalMs={totalDurationMs}
                />
              )}
              {viewItems.map((item) => {
            if (item.kind === "activity-group") {
              return (
                // Phase 3 — ActivityGroup adalah komponen yang dikembangkan
                // terpisah; error hook di dalamnya (mis. early return sebelum
                // hook terakhir saat `visible.length` berubah) tidak boleh
                // menjatuhkan seluruh pesan. Boundary ini menangkapnya dan
                // merender null alih-alih crash. Hapus setelah ActivityGroup
                // diperbaiki (hook-order stabil).
                <ActivityGroupErrorBoundary key={item.key}>
                  <ActivityGroup
                    groupKey={item.key}
                    activities={item.activities}
                    trustedIdentity={message.activitySource !== "legacy"}
                    hiddenActivityIds={unified}
                    context={{
                      attachmentNames,
                      // Toggle global hanya jujur untuk turn yang sedang
                      // berjalan; turn lama tidak mengklaim keadaan kini.
                      searchOn: isStreaming && globalResearchMode === "search",
                      deepThinkOn: isStreaming && globalDeepThink,
                      sourceCount,
                    }}
                  />
                </ActivityGroupErrorBoundary>
              );
            }
            if (item.kind === "recovery") {
              return (
                <p key={item.key} role="status" className="text-xs text-muted">
                  {item.message}
                </p>
              );
            }
            if (item.block.type === "file") {
              const fileKey = `${item.block.fileId}:${item.block.version}`;
              if (seenFiles.has(fileKey)) return null;
              seenFiles.add(fileKey);
            }
            if (item.block.type === "plan" && item.key !== lastPlanKey) {
              return null;
            }
            // Banner error sudah menampilkan pesan ini; blok teks yang
            // persis sama tidak tampil dobel.
            if (
              item.block.type === "text" &&
              localizedError &&
              isDuplicateErrorText(
                sanitizeAssistantText(item.block.markdown),
                localizedError,
              )
            ) {
              return null;
            }
            return (
              <div key={item.key}>
                <BlockRenderer
                  webSources={message.webSources}
                  block={item.block}
                  sessionId={sessionId}
                  isLast={isLast}
                  isStreaming={isStreaming}
                />
              </div>
            );
              })}
            </>
          );
        })()}
      </div>

      {!!message.sources?.length && (
        <SourcesList sources={message.sources} />
      )}

      {!!message.webSources?.length && (
        <WebSourcesList
          key={message.id}
          sources={message.webSources}
          citedIds={message.blocks.flatMap((b) =>
            b.type === "text"
              ? [...b.markdown.matchAll(/\[(w\d+)\]/g)].map((m) => m[1])
              : [],
          )}
        />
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

      {localizedError &&
        message.error?.code !== "OUTPUT_TRUNCATED" &&
        !isSafetyVerificationFailure && (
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

      {isSafetyVerificationFailure && (
        <div className="text-sm text-danger bg-danger/10 border border-danger/20 p-3 rounded-lg">
          <p className="whitespace-pre-wrap wrap-break-word">
            {/* Phase 7 — pakai pesan spesifik dari backend
                (VERIFICATION_UNAVAILABLE_MARKDOWN); fallback ke i18n
                hanya bila backend tidak menyertakan pesan. */}
            {redactForUser(message.error?.message ?? "").trim() ||
              t("errors.safetyTimeout")}
          </p>
          {canRetryFromError && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRegenerate}
                className="px-3 py-1.5 rounded-md bg-surface border border-line text-ink text-xs font-medium hover:bg-surface2 transition-colors flex items-center gap-1">
                <RotateCcw className="w-3.5 h-3.5" />
                {t("chat.retry")}
              </button>
            </div>
          )}
        </div>
      )}

      {(() => {
        const limitDisplay = resolveLimitReasonDisplay(
          message,
          i18n.resolvedLanguage ?? i18n.language,
        );
        if (!limitDisplay) return null;
        const toneClass =
          limitDisplay.tone === "warning"
            ? "text-warning bg-warning/10 border border-warning/20"
            : "text-muted bg-surface2 border border-line";
        return (
          <p
            role="status"
            className={`text-xs px-2 py-1 rounded-md self-start ${toneClass}`}>
            {limitDisplay.label}
          </p>
        );
      })()}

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
