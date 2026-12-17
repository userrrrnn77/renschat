// src/lib/workspaceJobReconcile.ts
//
// Phase 5 — rekonsiliasi activity `workspace_check` yang masih pending.
// Activity yang sudah ada DIPATCH di tempat (tanpa pesan/step baru).
// Kepemilikan: sessionId wajib cocok; turnId (bila ada) harus salah satu
// dari id pesan assistant, id pesan user sebelumnya, atau requestId turn.
import type { WorkspaceJobReconcile } from "../types";
import {
  getActivityDetail,
  type ActivityState,
  type TurnActivity,
} from "./turnActivity";
import {
  classifyPollError,
  isMonitorSettled,
  isTerminalStatus,
  realScheduler,
  type JobMonitorRegistry,
  type JobMonitorSnapshot,
  type Scheduler,
} from "./workspaceJobPolling";

const PENDING_JOB_STATUSES: ReadonlySet<string> = new Set([
  "pending",
  "queued",
  "running",
  "cancelling",
]);

export function isPendingWorkspaceJobActivity(activity: TurnActivity): boolean {
  if (activity.kind !== "tool" || activity.toolName !== "workspace_check") {
    return false;
  }
  const detail = getActivityDetail(activity);
  if (!detail?.jobId) return false;
  if (detail.jobStatus !== undefined) {
    return PENDING_JOB_STATUSES.has(detail.jobStatus);
  }
  return activity.state === "running";
}

export interface OwnerContext {
  sessionId: string;
  messageId: string;
  userMessageId?: string;
  requestId?: string;
}

export function matchesJobOwner(
  rec: Pick<WorkspaceJobReconcile, "sessionId" | "turnId">,
  ctx: OwnerContext,
): boolean {
  if (rec.sessionId !== ctx.sessionId) return false;
  if (rec.turnId === null || rec.turnId === undefined) return true;
  return (
    rec.turnId === ctx.messageId ||
    rec.turnId === ctx.userMessageId ||
    rec.turnId === ctx.requestId
  );
}

function stateForRecord(rec: WorkspaceJobReconcile): ActivityState {
  if (rec.status === "succeeded") return rec.ok === false ? "failed" : "done";
  if (rec.status === "cancelled") return "stopped";
  return "failed";
}

/** Patch murni: field flat ditulis penuh, `detail` legacy dibuang. */
export function applyJobReconcile(
  activity: TurnActivity,
  rec: WorkspaceJobReconcile,
): TurnActivity {
  const base = getActivityDetail(activity) ?? {};
  const { detail: _legacy, ...rest } = activity;
  return {
    ...rest,
    ...base,
    jobId: rec.jobId,
    jobStatus: rec.status,
    ...(typeof rec.exitCode === "number" ? { exitCode: rec.exitCode } : {}),
    ...(rec.output ? { output: rec.output } : {}),
    state: stateForRecord(rec),
    revision: (activity.revision ?? 0) + 1,
  };
}

const READ_ONLY_WORKSPACE_TOOLS: ReadonlySet<string> = new Set([
  "workspace_list",
  "workspace_read",
  "workspace_check",
]);

/** Jumlah operasi workspace (non read-only) yang selesai pada turn terakhir. */
export function completedWorkspaceOps(
  messages:
    | readonly { role: string; activity?: readonly TurnActivity[] }[]
    | undefined,
): number {
  if (!messages) return 0;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!;
    if (message.role !== "assistant") continue;
    let count = 0;
    for (const a of message.activity ?? []) {
      if (
        a.kind === "tool" &&
        a.state === "done" &&
        a.toolName?.startsWith("workspace_") &&
        !READ_ONLY_WORKSPACE_TOOLS.has(a.toolName)
      ) {
        count += 1;
      }
    }
    return count;
  }
  return 0;
}

export interface ReconcileMessage {
  id: string;
  role: "user" | "assistant";
  activity?: readonly TurnActivity[];
}

export interface ReconcileHost {
  getMessages(sessionId: string): readonly ReconcileMessage[] | undefined;
  getRequestId(sessionId: string): string | undefined;
  patchActivity(
    sessionId: string,
    messageId: string,
    activityId: string,
    update: (activity: TurnActivity) => TurnActivity,
  ): void;
  fetchReconcile(
    jobId: string,
    signal: AbortSignal,
  ): Promise<WorkspaceJobReconcile>;
}

export interface ActivityReconciler {
  scan(sessionId: string): void;
  stopSession(sessionId: string): void;
  stopAll(): void;
}

interface Watch {
  sessionId: string;
  jobId: string;
  key: string;
  ctrl: AbortController;
  release: (() => void) | null;
  timer: unknown;
  attempts: number;
  rounds: number;
  finished: boolean;
}

export function createActivityReconciler(deps: {
  registry: JobMonitorRegistry;
  host: ReconcileHost;
  scheduler?: Scheduler;
  retryDelaysMs?: readonly number[];
  maxTerminalRounds?: number;
}): ActivityReconciler {
  const scheduler = deps.scheduler ?? realScheduler;
  const delays = deps.retryDelaysMs ?? [1_000, 3_000, 8_000];
  const maxRounds = deps.maxTerminalRounds ?? 2;
  const watches = new Map<string, Watch>();
  const gaveUp = new Set<string>();
  const keyOf = (sessionId: string, jobId: string): string =>
    `${sessionId}\u0000${jobId}`;

  function finish(w: Watch, giveUp: boolean): void {
    if (w.finished) return;
    w.finished = true;
    w.ctrl.abort();
    if (w.timer !== null) {
      scheduler.clearTimeout(w.timer);
      w.timer = null;
    }
    w.release?.();
    w.release = null;
    if (watches.get(w.key) === w) watches.delete(w.key);
    if (giveUp) gaveUp.add(w.key);
  }

  function applyRecord(w: Watch, rec: WorkspaceJobReconcile): number {
    const messages = deps.host.getMessages(w.sessionId);
    if (!messages) return 0;
    const requestId = deps.host.getRequestId(w.sessionId);
    const targets: Array<{ messageId: string; activityId: string }> = [];
    let lastUserId: string | undefined;
    for (const message of messages) {
      if (message.role === "user") {
        lastUserId = message.id;
        continue;
      }
      for (const a of message.activity ?? []) {
        if (!isPendingWorkspaceJobActivity(a)) continue;
        if (getActivityDetail(a)?.jobId !== w.jobId) continue;
        const ctx: OwnerContext = {
          sessionId: w.sessionId,
          messageId: message.id,
          ...(lastUserId ? { userMessageId: lastUserId } : {}),
          ...(requestId ? { requestId } : {}),
        };
        if (!matchesJobOwner(rec, ctx)) continue;
        targets.push({ messageId: message.id, activityId: a.id });
      }
    }
    for (const target of targets) {
      deps.host.patchActivity(
        w.sessionId,
        target.messageId,
        target.activityId,
        (cur) =>
          isPendingWorkspaceJobActivity(cur) &&
          getActivityDetail(cur)?.jobId === w.jobId
            ? applyJobReconcile(cur, rec)
            : cur,
      );
    }
    return targets.length;
  }

  function waitForTerminal(w: Watch, rec: WorkspaceJobReconcile): void {
    if (w.release) return;
    if (w.rounds >= maxRounds) {
      finish(w, true);
      return;
    }
    const handle = deps.registry.acquire({
      jobId: w.jobId,
      sessionId: w.sessionId,
      status: rec.status,
    });
    let unsubscribe: () => void = () => {};
    const unwait = (): void => {
      unsubscribe();
      handle.release();
      if (w.release === unwait) w.release = null;
    };
    const check = (snap: JobMonitorSnapshot): void => {
      if (w.finished || !isMonitorSettled(snap)) return;
      if (!isTerminalStatus(snap.status)) {
        finish(w, true);
        return;
      }
      w.rounds += 1;
      w.attempts = 0;
      unwait();
      void attempt(w);
    };
    w.release = unwait;
    unsubscribe = handle.monitor.subscribe(check);
    check(handle.monitor.getSnapshot());
  }

  async function attempt(w: Watch): Promise<void> {
    if (w.finished) return;
    let rec: WorkspaceJobReconcile;
    try {
      rec = await deps.host.fetchReconcile(w.jobId, w.ctrl.signal);
    } catch (err) {
      if (w.finished || w.ctrl.signal.aborted) return;
      if (
        classifyPollError(err) === "transient" &&
        w.attempts < delays.length
      ) {
        const delay = delays[w.attempts]!;
        w.attempts += 1;
        w.timer = scheduler.setTimeout(() => {
          w.timer = null;
          void attempt(w);
        }, delay);
        return;
      }
      finish(w, true);
      return;
    }
    if (w.finished || w.ctrl.signal.aborted) return;
    if (rec.jobId !== w.jobId) {
      finish(w, true);
      return;
    }
    if (isTerminalStatus(rec.status)) {
      const patched = applyRecord(w, rec);
      finish(w, patched === 0);
      return;
    }
    waitForTerminal(w, rec);
  }

  function begin(sessionId: string, jobId: string, key: string): void {
    const w: Watch = {
      sessionId,
      jobId,
      key,
      ctrl: new AbortController(),
      release: null,
      timer: null,
      attempts: 0,
      rounds: 0,
      finished: false,
    };
    watches.set(key, w);
    void attempt(w);
  }

  function stopSession(sessionId: string): void {
    for (const w of [...watches.values()]) {
      if (w.sessionId === sessionId) finish(w, false);
    }
    for (const key of [...gaveUp]) {
      if (key.startsWith(`${sessionId}\u0000`)) gaveUp.delete(key);
    }
  }

  return {
    scan(sessionId) {
      const messages = deps.host.getMessages(sessionId);
      if (!messages) {
        stopSession(sessionId);
        return;
      }
      for (const message of messages) {
        if (message.role !== "assistant") continue;
        for (const a of message.activity ?? []) {
          if (!isPendingWorkspaceJobActivity(a)) continue;
          const jobId = getActivityDetail(a)?.jobId;
          if (!jobId) continue;
          const key = keyOf(sessionId, jobId);
          if (watches.has(key) || gaveUp.has(key)) continue;
          begin(sessionId, jobId, key);
        }
      }
    },
    stopSession,
    stopAll() {
      for (const w of [...watches.values()]) finish(w, false);
      gaveUp.clear();
    },
  };
}
