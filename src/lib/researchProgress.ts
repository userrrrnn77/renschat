export type ResearchLocale = "id" | "en";

export type ResearchStepState =
  | "pending"
  | "running"
  | "done"
  | "failed"
  | "skipped";

export type ResearchRunState =
  | "running"
  | "done"
  | "failed"
  | "skipped"
  | "cancelled";

export interface ResearchStepProgress {
  stepId: string;
  revision: number;
  index: number;
  label: string;
  state: ResearchStepState;
  parentStepId?: string;
}

export interface ResearchProgressEvent {
  type: "research.progress";
  runId: string;
  sessionId: string;
  taskTitle: string;
  locale: ResearchLocale;
  revision: number;
  sequence: number;
  state: ResearchRunState;
  currentLabel: string | null;
  steps: ResearchStepProgress[];
  timestamp: string;
}

export interface ResearchProgressState extends ResearchProgressEvent {
  updatedAt: number;
}

export function isResearchProgress(value: unknown, sessionId: string, runId: string): value is ResearchProgressEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Partial<ResearchProgressEvent>;
  return event.type === "research.progress" && event.sessionId === sessionId && event.runId === runId &&
    (event.locale === "id" || event.locale === "en") && typeof event.taskTitle === "string" &&
    (event.currentLabel === null || typeof event.currentLabel === "string") &&
    Number.isInteger(event.sequence) && Number.isInteger(event.revision) &&
    ["running", "done", "failed", "skipped", "cancelled"].includes(String(event.state)) &&
    Array.isArray(event.steps) && event.steps.every(step =>
      step && typeof step.stepId === "string" && typeof step.label === "string" &&
      Number.isInteger(step.index) && Number.isInteger(step.revision) &&
      ["pending", "running", "done", "failed", "skipped"].includes(step.state));
}

const MAX_LABEL_LENGTH = 120;

export function researchLocaleFromNavigator(): ResearchLocale {
  if (
    typeof navigator !== "undefined" &&
    navigator.language.toLowerCase().startsWith("en")
  ) {
    return "en";
  }
  return "id";
}

export function fallbackResearchLabel(
  state: ResearchStepState | ResearchRunState,
  locale: ResearchLocale,
): string {
  if (locale === "en") {
    switch (state) {
      case "pending":
        return "Waiting";
      case "running":
        return "In progress";
      case "done":
        return "Done";
      case "failed":
        return "Failed";
      case "skipped":
        return "Skipped";
      case "cancelled":
        return "Stopped";
    }
  }

  switch (state) {
    case "pending":
      return "Menunggu";
    case "running":
      return "Sedang berjalan";
    case "done":
      return "Selesai";
    case "failed":
      return "Gagal";
    case "skipped":
      return "Dilewati";
    case "cancelled":
      return "Dihentikan";
  }
}

export function normalizeResearchLabel(
  label: string | null | undefined,
  state: ResearchStepState | ResearchRunState,
  locale: ResearchLocale,
): string {
  const text = (label ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LABEL_LENGTH);
  return text || fallbackResearchLabel(state, locale);
}

export function shouldAcceptResearchProgress(
  current:
    | Pick<ResearchProgressState, "revision" | "sequence">
    | null
    | undefined,
  incoming: Pick<ResearchProgressEvent, "revision" | "sequence">,
): boolean {
  if (!current) return true;
  if (incoming.revision < current.revision) return false;
  if (
    incoming.revision === current.revision &&
    incoming.sequence <= current.sequence
  ) {
    return false;
  }
  return true;
}

export function mergeResearchProgress(
  current: ResearchProgressState | null,
  incoming: ResearchProgressEvent,
): ResearchProgressState | null {
  if (!shouldAcceptResearchProgress(current, incoming)) return null;

  const locale = incoming.locale ?? current?.locale ?? "id";
  const byId = new Map<string, ResearchStepProgress>(
    current?.steps.map((step) => [step.stepId, step]) ?? [],
  );

  for (const step of incoming.steps) {
    const previous = byId.get(step.stepId);
    if (previous && step.revision < previous.revision) continue;

    byId.set(step.stepId, {
      ...previous,
      ...step,
      label: normalizeResearchLabel(step.label, step.state, locale),
    });
  }

  const steps = [...byId.values()].sort(
    (left, right) => left.index - right.index,
  );
  const labelState = incoming.state === "cancelled" ? "cancelled" : "running";

  return {
    ...incoming,
    locale,
    steps,
    currentLabel:
      incoming.currentLabel === null
        ? null
        : normalizeResearchLabel(incoming.currentLabel, labelState, locale),
    updatedAt: Date.now(),
  };
}

export function cancelResearchProgress(
  current: ResearchProgressState,
): ResearchProgressState {
  return {
    ...current,
    state: "cancelled",
    currentLabel: fallbackResearchLabel("cancelled", current.locale),
    steps: current.steps.map((step) =>
      step.state === "running" || step.state === "pending"
        ? { ...step, state: "skipped" }
        : step,
    ),
    updatedAt: Date.now(),
  };
}

/**
 * State run yang jujur untuk ditampilkan. Backend menutup run saat
 * riset gagal, tapi bila event penutup hilang (koneksi putus, replay
 * parsial), langkah yang semuanya terminal tidak boleh tampil
 * sebagai "sedang berjalan" selamanya.
 */
export function deriveResearchRunState(
  progress: Pick<ResearchProgressState, "state" | "steps">,
): ResearchRunState {
  if (progress.state !== "running") return progress.state;
  if (progress.steps.length === 0) return "running";
  const hasActive = progress.steps.some(
    (step) => step.state === "running" || step.state === "pending",
  );
  if (hasActive) return "running";
  if (progress.steps.some((step) => step.state === "failed"))
    return "failed";
  if (progress.steps.every((step) => step.state === "skipped"))
    return "skipped";
  return "done";
}
