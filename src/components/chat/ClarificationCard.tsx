// src/components/chat/ClarificationCard.tsx
import { useEffect, useState } from "react";
import { cn } from "../../lib/cn";
import { useChatStore } from "../../store/chatStore";
import type { PendingClarification } from "../../types";
import { useTranslation } from "react-i18next";
import { Spinner } from "../ui/Spinner";

function RatioPreview({ ratio }: { ratio: string }) {
  const width = ratio === "16:9" ? 112 : ratio === "9:16" ? 45 : 76;
  const height = ratio === "16:9" ? 63 : ratio === "9:16" ? 80 : 76;

  return (
    <span
      aria-hidden="true"
      className="mb-2 flex h-20 items-center justify-center">
      <svg
        width={width}
        height={height}
        viewBox="0 0 160 100"
        preserveAspectRatio="xMidYMid slice"
        className="rounded-md border border-line"
        focusable="false">
        <rect width="160" height="100" fill="#afd6e3" />
        <circle cx="91" cy="25" r="10" fill="#ffda87" />
        <path
          d="M0 62 32 34 58 56 86 31 121 57 145 40 160 53V80H0Z"
          fill="#759795"
        />
        <path
          d="M0 70 36 49 62 65 83 47 113 67 140 55 160 66V81H0Z"
          fill="#416e70"
        />
        <rect y="73" width="160" height="27" fill="#669da5" />
        <path d="M68 78H91L87 82H73Z" fill="#68473e" />
        <path d="M80 56V76H69Z" fill="#fff2d8" />
        <path d="M82 61 90 76H82Z" fill="#d68161" />
      </svg>
    </span>
  );
}

export function ClarificationCard({
  sessionId,
  clarification,
}: {
  sessionId: string;
  clarification: PendingClarification;
}) {
  return (
    <Question
      key={clarification.questionId}
      sessionId={sessionId}
      clarification={clarification}
    />
  );
}

function Question({
  sessionId,
  clarification,
}: {
  sessionId: string;
  clarification: PendingClarification;
}) {
  const { t } = useTranslation();
  const respond = useChatStore((s) => s.respond);

  const isRatioPicker =
    !clarification.multi &&
    clarification.options.length >= 2 &&
    clarification.options.every((option) =>
      /^(1:1|16:9|9:16)$/.test(option.value ?? ""),
    );

  const [selected, setSelected] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [customText, setCustomText] = useState("");
  const [remainingMs, setRemainingMs] = useState(clarification.timeoutMs);

  useEffect(() => {
    const start = clarification.receivedAt;
    const total = clarification.timeoutMs;
    const tick = (): void => {
      const left = Math.max(0, total - (Date.now() - start));
      setRemainingMs(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [clarification.receivedAt, clarification.timeoutMs]);

  const expired = remainingMs <= 0;

  // Phase 6 — saat timer lokal habis, proaktif minta store membuang
  // klarifikasi ini agar composer bisa dipakai begitu message.end
  // datang. Backend juga kini mengirim clarification.resolved dengan
  // reason "timeout"; ini hanya mempercepat hilangnya kartu.
  useEffect(() => {
    if (!expired) return;
    useChatStore.getState().expireClarification(sessionId);
  }, [expired, sessionId]);

  const handleSubmit = async (answer: string[]): Promise<void> => {
    if (submitting || expired || answer.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await respond(sessionId, clarification.questionId, answer);
      // Store akan clear pendingClarification saat SSE clarification.resolved
      // masuk. Kartu ini akan unmount otomatis.
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? `${t("clarification.error", { message: err.message })}`
          : `${t("clarification.error", { message: "" })}`,
      );
      setSubmitting(false);
    }
  };

  const handleOptionClick = (val: string): void => {
    if (submitting || expired) return;

    if (isRatioPicker) {
      void handleSubmit([val]);
      return;
    }

    setShowCustom(false);

    if (!clarification.multi) {
      setSelected([val]);
      return;
    }

    setSelected((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val],
    );
  };
  const handleCustomSubmit = (): void => {
    const val = customText.trim();
    if (!val) return;
    void handleSubmit([val]);
  };

  const disabled = submitting || expired;

  return (
    <div className="my-4 p-5 border border-line rounded-xl bg-surface">
      <div className="flex items-start justify-between gap-3 mb-3">
        <p className="font-semibold">{clarification.question}</p>
        <span className="text-[11px] text-muted shrink-0">
          {t("clarification.seconds", { count: Math.ceil(remainingMs / 1000) })}
        </span>
      </div>

      <div
        className={cn(
          "gap-2",
          isRatioPicker
            ? "grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]"
            : "flex flex-col",
        )}>
        {clarification.options.map((opt, i) => {
          const val = opt.value ?? opt.label;
          const isSelected = selected.includes(val);
          return (
            <button
              key={i}
              disabled={disabled}
              onClick={() => handleOptionClick(val)}
              className={cn(
                "text-left px-4 py-3 border rounded-lg text-sm transition-colors",
                isSelected
                  ? "border-accent bg-accent/10"
                  : "border-line hover:bg-surface2",
                disabled && "opacity-60 cursor-not-allowed",
              )}>
              {isRatioPicker && <RatioPreview ratio={val} />}
              {opt.label}
            </button>
          );
        })}
      </div>

      {!showCustom ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setShowCustom(true)}
          className="mt-3 text-xs text-muted hover:text-ink underline underline-offset-2 disabled:opacity-50">
          {t("clarification.others")}
        </button>
      ) : (
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={customText}
            onChange={(e) => setCustomText(e.target.value)}
            disabled={disabled}
            placeholder={t("clarification.customPlaceholder")}
            className="flex-1 bg-bg border border-line rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-accent disabled:opacity-60"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleCustomSubmit();
              }
            }}
          />
          <button
            type="button"
            disabled={disabled || customText.trim().length === 0}
            onClick={handleCustomSubmit}
            className="px-3 py-2 bg-accent text-accent-fg rounded-lg text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors">
            {t("clarification.send")}
          </button>
        </div>
      )}

      {!isRatioPicker && !showCustom && (
        <button
          type="button"
          disabled={disabled || selected.length === 0}
          onClick={() => void handleSubmit(selected)}
          className="mt-3 w-full py-2 bg-accent text-accent-fg rounded-lg text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors">
          {t("blocks.sendChoices")}
        </button>
      )}

      {submitting && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted">
          <Spinner className="w-3.5 h-3.5" />
          <span>{t("clarification.sending")}</span>
        </div>
      )}

      {submitError && (
        <div className="mt-3 text-xs text-danger bg-danger/10 border border-danger/20 rounded-lg p-2">
          {submitError}
        </div>
      )}

      {expired && !submitting && (
        <div className="mt-3 text-xs text-warning">
          {t("clarification.timeout")}
        </div>
      )}
    </div>
  );
}
