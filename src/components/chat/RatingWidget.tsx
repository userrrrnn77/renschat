// src/components/chat/RatingWidget.tsx
//
// Phase 4 — rating 👍/👎 per assistant message. Kontrak backend:
//   GET    /api/sessions/:id/messages/:msgId/feedback -> { feedback | null }
//   PUT    /api/sessions/:id/messages/:msgId/feedback -> { feedback }
//   DELETE /api/sessions/:id/messages/:msgId/feedback -> 204
//
// Perilaku:
//   - Klik 👍 saat belum rated -> PUT {rating:"up"}.
//   - Klik 👍 saat sudah up    -> DELETE (undo).
//   - Klik 👎 saat belum rated -> buka picker alasan (reason wajib).
//   - Klik 👎 saat sudah down  -> DELETE (undo).
//   - Rollback UI: `current` hanya di-set setelah respons 2xx; error
//     tidak pernah menampilkan "tersimpan".
//   - Idempoten: backend menimpa baris (userId, messageId). Klik ganda
//     aman.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ThumbsUp, ThumbsDown } from "lucide-react";
import {
  api,
  FEEDBACK_REASONS,
  type FeedbackReason,
  type FeedbackRow,
} from "../../lib/api";
import { Spinner } from "../ui/Spinner";

type Phase = "loading" | "idle" | "picking" | "saving";

export function RatingWidget({
  sessionId,
  messageId,
}: {
  sessionId: string;
  messageId: string;
}) {
  const { t } = useTranslation();

  const [current, setCurrent] = useState<FeedbackRow | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [pendingReason, setPendingReason] = useState<FeedbackReason | null>(
    null,
  );
  const [pendingNote, setPendingNote] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [transientError, setTransientError] = useState<string | null>(null);

  // Hindari setState setelah unmount (mis. user pindah sesi saat PUT jalan).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Muat status feedback awal. Error di sini tidak ditampilkan ke user
  // — widget tetap usable (anggap belum rated). Interaksi eksplisit
  // berikutnya akan menampilkan error bila PUT/DELETE gagal.
  useEffect(() => {
    let cancelled = false;
    setPhase("loading");
    void api.feedback
      .get(sessionId, messageId)
      .then((res) => {
        if (cancelled || !mounted.current) return;
        setCurrent(res.feedback ?? null);
        setPhase("idle");
      })
      .catch(() => {
        if (cancelled || !mounted.current) return;
        setCurrent(null);
        setPhase("idle");
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, messageId]);

  const busy = phase === "saving";

  const handleUp = () => {
    if (busy || phase === "loading") return;
    setTransientError(null);
    if (current?.rating === "up") {
      setPhase("saving");
      void api.feedback
        .withdraw(sessionId, messageId)
        .then(() => {
          if (!mounted.current) return;
          setCurrent(null);
          setPhase("idle");
        })
        .catch(() => {
          if (!mounted.current) return;
          setPhase("idle");
          setTransientError(t("feedback.removeError"));
        });
      return;
    }
    setPhase("saving");
    void api.feedback
      .upsert(sessionId, messageId, { rating: "up" })
      .then((res) => {
        if (!mounted.current) return;
        setCurrent(res.feedback);
        setPhase("idle");
      })
      .catch(() => {
        if (!mounted.current) return;
        setPhase("idle");
        setTransientError(t("feedback.saveError"));
      });
  };

  const handleDown = () => {
    if (busy || phase === "loading") return;
    setTransientError(null);
    if (current?.rating === "down") {
      setPhase("saving");
      void api.feedback
        .withdraw(sessionId, messageId)
        .then(() => {
          if (!mounted.current) return;
          setCurrent(null);
          setPhase("idle");
        })
        .catch(() => {
          if (!mounted.current) return;
          setPhase("idle");
          setTransientError(t("feedback.removeError"));
        });
      return;
    }
    setPhase("picking");
    setPendingReason(null);
    setPendingNote("");
    setReasonError(null);
  };

  const submitDown = () => {
    if (!pendingReason) {
      setReasonError(t("feedback.reasonRequired"));
      return;
    }
    setPhase("saving");
    setReasonError(null);
    void api.feedback
      .upsert(sessionId, messageId, {
        rating: "down",
        reason: pendingReason,
        ...(pendingNote.trim()
          ? { note: pendingNote.trim().slice(0, 2000) }
          : {}),
      })
      .then((res) => {
        if (!mounted.current) return;
        setCurrent(res.feedback);
        setPhase("idle");
        setPendingReason(null);
        setPendingNote("");
      })
      .catch(() => {
        if (!mounted.current) return;
        setPhase("picking");
        setTransientError(t("feedback.saveError"));
      });
  };

  const cancelDown = () => {
    if (busy) return;
    setPhase("idle");
    setPendingReason(null);
    setPendingNote("");
    setReasonError(null);
  };

  if (phase === "loading") return null;

  const isUp = current?.rating === "up";
  const isDown = current?.rating === "down";
  const showSaved = !busy && phase !== "picking" && (isUp || isDown);

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleUp}
          disabled={busy}
          aria-pressed={isUp}
          aria-label={t("feedback.ariaUp")}
          className={`flex items-center gap-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            isUp ? "text-success" : "hover:text-ink"
          }`}>
          <ThumbsUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleDown}
          disabled={busy}
          aria-pressed={isDown}
          aria-label={t("feedback.ariaDown")}
          className={`flex items-center gap-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
            isDown ? "text-danger" : "hover:text-ink"
          }`}>
          <ThumbsDown className="w-4 h-4" />
        </button>
        {busy && <Spinner className="w-3 h-3" />}
        {showSaved && (
          <span className="text-muted">
            {isUp ? t("feedback.savedUp") : t("feedback.savedDown")}
          </span>
        )}
      </div>

      {current?.regeneratedOriginal && (
        <p className="text-warning">{t("feedback.regenerated")}</p>
      )}

      {phase === "picking" && (
        <div
          className="rounded-lg border border-line bg-surface p-3 flex flex-col gap-2 w-72 max-w-full"
          role="dialog"
          aria-label={t("feedback.reasonTitle")}>
          <p className="text-xs font-medium text-ink">
            {t("feedback.reasonTitle")}
          </p>
          <div className="flex flex-wrap gap-2">
            {FEEDBACK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setPendingReason(r);
                  setReasonError(null);
                }}
                className={`px-2 py-1 rounded text-xs border transition-colors ${
                  pendingReason === r
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-line bg-surface2 text-muted hover:text-ink"
                }`}>
                {t(`feedback.reasons.${r}`)}
              </button>
            ))}
          </div>
          <textarea
            value={pendingNote}
            onChange={(e) => setPendingNote(e.target.value.slice(0, 2000))}
            placeholder={t("feedback.notePlaceholder")}
            rows={2}
            maxLength={2000}
            className="w-full text-xs rounded border border-line bg-surface2 text-ink p-2 resize-none"
          />
          {reasonError && <p className="text-xs text-danger">{reasonError}</p>}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelDown}
              className="px-2 py-1 rounded text-xs border border-line bg-surface2 text-muted hover:text-ink transition-colors">
              {t("feedback.cancel")}
            </button>
            <button
              type="button"
              onClick={submitDown}
              className="px-2 py-1 rounded text-xs border border-accent bg-accent text-accent-fg hover:bg-accent-hover transition-colors">
              {t("feedback.submit")}
            </button>
          </div>
        </div>
      )}

      {transientError && (
        <p className="text-danger" role="alert">
          {transientError}
        </p>
      )}
    </div>
  );
}
