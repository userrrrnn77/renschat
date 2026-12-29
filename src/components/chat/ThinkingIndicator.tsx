// src/components/chat/ThinkingIndicator.tsx
import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { SparkleLogo } from "../ui/Icons";
import type { StreamPhase } from "../../types";
import { useTranslation } from "react-i18next";
import { formatDuration } from "../../lib/time";

export function ThinkingIndicator({
  phase,
  waitKey,
  attempt,
}: {
  phase: StreamPhase;
  /** Berubah saat attempt/fase berganti: timer elapsed mulai dari awal. */
  waitKey?: string | null;
  /** Attempt fallback 1-based (retrying), bila dikirim BE. */
  attempt?: number | null;
}) {
  const { t } = useTranslation();

  const iconRef = useRef<HTMLSpanElement>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = Date.now();
    setElapsed(0);
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, waitKey]);

  useEffect(() => {
    const el = iconRef.current;
    if (!el) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let ctx: gsap.Context | null = null;
    let timeline: gsap.core.Timeline | null = null;

    const stop = (): void => {
      timeline?.kill();
      timeline = null;
      ctx?.revert();
      ctx = null;
      gsap.set(el, { clearProps: "opacity,transform" });
    };

    const start = (): void => {
      stop();
      if (motionQuery.matches || document.hidden) return;

      ctx = gsap.context(() => {
        timeline = gsap
          .timeline({
            repeat: -1,
            yoyo: true,
            defaults: { ease: "sine.inOut" },
          })
          .fromTo(
            el,
            { opacity: 0.55, scale: 0.92, rotate: -4 },
            { opacity: 1, scale: 1.08, rotate: 4, duration: 0.85 },
          );
      }, el);
    };

    const onVisibilityChange = (): void => {
      if (document.hidden) stop();
      else start();
    };

    const onMotionChange = (): void => {
      start();
    };

    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionChange);
      stop();
    };
  }, []);

  const label =
    phase === "verifying"
      ? t("chat.wait.verifying")
      : phase === "revising"
        ? t("chat.wait.revising")
        : phase === "retrying"
          ? t("chat.wait.retrying")
          : phase === "clarifying"
            ? t("chat.thinking.waiting")
            : phase === "retrieving"
              ? t("chat.thinking.searching")
              : t("chat.thinking.thinking");

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="flex items-center gap-2 text-muted py-2">
      <span ref={iconRef} className="inline-flex">
        <SparkleLogo className="w-4 h-4 text-accent" animate={false} />
      </span>
      <span className="text-sm font-medium">
        {label}
        {phase === "retrying" && attempt != null && attempt >= 2 && (
          <span className="tabular-nums text-muted/80">
            {` ${t("chat.wait.attempt", { attempt })}`}
          </span>
        )}
        {elapsed > 0 && (
          <span className="tabular-nums text-muted/80">
            {` · ${formatDuration(elapsed, t)}`}
          </span>
        )}
        {!label.endsWith("…") && "…"}
      </span>
    </div>
  );
}
