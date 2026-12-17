// src/lib/workspaceJobPolling.ts
//
// Phase 5 — controller polling workspace. Tanpa React dan tanpa fetch
// langsung: API dan scheduler diinjeksi supaya bisa diuji dengan fake.
//
// - satu monitor per (sessionId, jobId), tidak pernah ada dua request overlap
// - cursor monoton, event di-dedupe per seq
// - saat terminal: GET detail job SEKALI, lalu berhenti
// - transient error: backoff terukur dan berbatas; 404/401/403/4xx lain
//   berhenti tanpa loop; retry hanya manual
// - kegagalan sinkronisasi tidak pernah mengarang status gagal backend
import type {
  WorkspaceJobOutput,
  WorkspaceJobOutputEvent,
  WorkspaceJobReconcile,
  WorkspaceJobStatus,
  WorkspaceJobView,
  WorkspaceStatusPayload,
} from "../types";

/* ───────────── status job ───────────── */

const TERMINAL_STATUSES: ReadonlySet<WorkspaceJobStatus> =
  new Set<WorkspaceJobStatus>(["succeeded", "failed", "cancelled", "expired"]);

export function isTerminalStatus(status: WorkspaceJobStatus): boolean {
  return TERMINAL_STATUSES.has(status);
}

/** queued < running < cancelling < terminal. Status tidak pernah mundur. */
export function jobRank(status: WorkspaceJobStatus): number {
  if (status === "queued") return 0;
  if (status === "running") return 1;
  if (status === "cancelling") return 2;
  return 3;
}

export function mergeJobView(
  current: WorkspaceJobView,
  incoming: WorkspaceJobView,
): WorkspaceJobView {
  if (jobRank(incoming.status) < jobRank(current.status)) return current;
  return { ...current, ...incoming };
}

/* ───────────── scheduler & timing ───────────── */

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const realScheduler: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface PollTiming {
  intervalMs?: number;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
  maxTransientRetries?: number;
  /** Poll tambahan setelah status terminal tetapi output belum `done`. */
  maxDrainPolls?: number;
  scheduler?: Scheduler;
}

interface ResolvedTiming {
  intervalMs: number;
  backoffBaseMs: number;
  backoffMaxMs: number;
  maxTransientRetries: number;
  maxDrainPolls: number;
  scheduler: Scheduler;
}

function resolveTiming(timing?: PollTiming): ResolvedTiming {
  return {
    intervalMs: timing?.intervalMs ?? 2_000,
    backoffBaseMs: timing?.backoffBaseMs ?? 2_000,
    backoffMaxMs: timing?.backoffMaxMs ?? 15_000,
    maxTransientRetries: timing?.maxTransientRetries ?? 5,
    maxDrainPolls: timing?.maxDrainPolls ?? 5,
    scheduler: timing?.scheduler ?? realScheduler,
  };
}

export function backoffDelayMs(
  attempt: number,
  baseMs: number,
  maxMs: number,
): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt - 1));
}

/* ───────────── klasifikasi error ───────────── */

export type PollErrorKind = "transient" | "not_found" | "auth" | "request";

export function errorStatus(err: unknown): number | null {
  if (err && typeof err === "object" && "status" in err) {
    const status = (err as { status: unknown }).status;
    if (typeof status === "number") return status;
  }
  return null;
}

export function classifyPollError(err: unknown): PollErrorKind {
  const status = errorStatus(err);
  if (status === null) return "transient";
  if (status === 404) return "not_found";
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 429 || status >= 500) return "transient";
  return "request";
}

export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export interface JobSyncIssue {
  kind: PollErrorKind | "hydrate" | "output";
  message: string;
  attempts: number;
}

/* ───────────── monitor job ───────────── */

export interface JobMonitorApi {
  output(
    jobId: string,
    cursor: number,
    signal: AbortSignal,
  ): Promise<WorkspaceJobOutput>;
  get(jobId: string, signal: AbortSignal): Promise<WorkspaceJobView>;
}

export type JobMonitorPhase =
  | "idle"
  | "polling"
  | "retrying"
  | "hydrating"
  | "closed"
  | "stopped";

export interface JobMonitorSnapshot {
  jobId: string;
  sessionId: string;
  status: WorkspaceJobStatus;
  events: WorkspaceJobOutputEvent[];
  nextCursor: number;
  outputDone: boolean;
  /** Hasil GET /jobs/workspace/:id (sekali, saat terminal). */
  detail: WorkspaceJobView | null;
  phase: JobMonitorPhase;
  retryAttempt: number;
  issue: JobSyncIssue | null;
}

export type JobMonitorListener = (snapshot: JobMonitorSnapshot) => void;

export interface JobMonitor {
  readonly jobId: string;
  readonly sessionId: string;
  getSnapshot(): JobMonitorSnapshot;
  subscribe(listener: JobMonitorListener): () => void;
  start(): void;
  /** Retry manual: hanya berlaku saat phase "stopped". */
  retry(): void;
  dispose(): void;
}

/** closed = terminal + detail ter-hydrate; stopped = berhenti karena masalah. */
export function isMonitorSettled(snapshot: JobMonitorSnapshot): boolean {
  return snapshot.phase === "closed" || snapshot.phase === "stopped";
}

export function createJobMonitor(opts: {
  jobId: string;
  sessionId: string;
  status: WorkspaceJobStatus;
  api: JobMonitorApi;
  timing?: PollTiming;
}): JobMonitor {
  const t = resolveTiming(opts.timing);
  const listeners = new Set<JobMonitorListener>();
  const seen = new Set<number>();

  let snap: JobMonitorSnapshot = {
    jobId: opts.jobId,
    sessionId: opts.sessionId,
    status: opts.status,
    events: [],
    nextCursor: 0,
    outputDone: false,
    detail: null,
    phase: "idle",
    retryAttempt: 0,
    issue: null,
  };
  let timer: unknown = null;
  let ctrl: AbortController | null = null;
  let inFlight = false;
  let disposed = false;
  let started = false;
  let failures = 0;
  let drainPolls = 0;

  function emit(patch: Partial<JobMonitorSnapshot>): void {
    snap = { ...snap, ...patch };
    for (const listener of [...listeners]) {
      try {
        listener(snap);
      } catch {
        // listener tidak boleh memutus polling
      }
    }
  }

  function clearTimer(): void {
    if (timer !== null) {
      t.scheduler.clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(ms: number): void {
    clearTimer();
    if (disposed) return;
    timer = t.scheduler.setTimeout(() => {
      timer = null;
      void poll();
    }, ms);
  }

  function stop(issue: JobSyncIssue): void {
    clearTimer();
    emit({ phase: "stopped", issue, retryAttempt: failures });
  }

  function applyOutput(out: WorkspaceJobOutput): void {
    const fresh: WorkspaceJobOutputEvent[] = [];
    for (const event of out.events) {
      if (seen.has(event.seq)) continue;
      seen.add(event.seq);
      fresh.push(event);
    }
    let events = snap.events;
    if (fresh.length > 0) {
      events = [...snap.events, ...fresh].sort((a, b) => a.seq - b.seq);
    }
    emit({
      status:
        jobRank(out.status) >= jobRank(snap.status) ? out.status : snap.status,
      events,
      nextCursor: Math.max(snap.nextCursor, out.nextCursor),
      outputDone: out.done,
      phase: "polling",
      retryAttempt: 0,
      issue: null,
    });
  }

  function fail(err: unknown): void {
    const kind = classifyPollError(err);
    const message = errorText(err);
    if (kind === "transient") {
      failures += 1;
      if (failures > t.maxTransientRetries) {
        stop({ kind: "transient", message, attempts: failures });
        return;
      }
      emit({ phase: "retrying", retryAttempt: failures });
      schedule(backoffDelayMs(failures, t.backoffBaseMs, t.backoffMaxMs));
      return;
    }
    stop({ kind, message, attempts: failures + 1 });
  }

  async function hydrate(c: AbortController): Promise<void> {
    emit({ phase: "hydrating" });
    try {
      const detail = await opts.api.get(opts.jobId, c.signal);
      if (disposed || c.signal.aborted) return;
      emit({
        detail,
        status: isTerminalStatus(detail.status) ? detail.status : snap.status,
        phase: "closed",
        retryAttempt: 0,
        issue: null,
      });
    } catch (err) {
      if (disposed || c.signal.aborted) return;
      // Status terminal dari /output tetap dipakai; hanya detail yang gagal.
      emit({
        phase: "stopped",
        issue: { kind: "hydrate", message: errorText(err), attempts: 1 },
      });
    }
  }

  async function poll(): Promise<void> {
    if (disposed || inFlight || isMonitorSettled(snap)) return;
    inFlight = true;
    const c = new AbortController();
    ctrl = c;
    try {
      if (snap.phase === "idle") emit({ phase: "polling" });
      const out = await opts.api.output(opts.jobId, snap.nextCursor, c.signal);
      if (disposed || c.signal.aborted) return;
      failures = 0;
      applyOutput(out);
      if (
        isTerminalStatus(snap.status) &&
        (out.done || ++drainPolls > t.maxDrainPolls)
      ) {
        await hydrate(c);
        return;
      }
      schedule(t.intervalMs);
    } catch (err) {
      if (disposed || c.signal.aborted) return;
      fail(err);
    } finally {
      inFlight = false;
      if (ctrl === c) ctrl = null;
    }
  }

  return {
    jobId: opts.jobId,
    sessionId: opts.sessionId,
    getSnapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start() {
      if (started || disposed) return;
      started = true;
      schedule(0);
    },
    retry() {
      if (disposed || inFlight || snap.phase !== "stopped") return;
      const hydrateOnly = snap.issue?.kind === "hydrate";
      failures = 0;
      drainPolls = 0;
      if (hydrateOnly) {
        const c = new AbortController();
        ctrl = c;
        inFlight = true;
        emit({ issue: null, retryAttempt: 0 });
        void hydrate(c).finally(() => {
          inFlight = false;
          if (ctrl === c) ctrl = null;
        });
        return;
      }
      emit({ phase: "polling", issue: null, retryAttempt: 0 });
      schedule(0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimer();
      ctrl?.abort();
      listeners.clear();
    },
  };
}

/* ───────────── registry: satu monitor per job ───────────── */

export interface MonitorSeed {
  jobId: string;
  sessionId: string;
  status: WorkspaceJobStatus;
}

export interface JobMonitorHandle {
  monitor: JobMonitor;
  release(): void;
}

export interface JobMonitorRegistry {
  acquire(seed: MonitorSeed): JobMonitorHandle;
  has(sessionId: string, jobId: string): boolean;
  size(): number;
}

export function createJobMonitorRegistry(opts: {
  api: JobMonitorApi;
  timing?: PollTiming;
}): JobMonitorRegistry {
  const entries = new Map<string, { monitor: JobMonitor; refs: number }>();
  const keyOf = (sessionId: string, jobId: string): string =>
    `${sessionId}\u0000${jobId}`;

  return {
    acquire(seed) {
      const key = keyOf(seed.sessionId, seed.jobId);
      let found = entries.get(key);
      if (!found) {
        const monitor = createJobMonitor({
          jobId: seed.jobId,
          sessionId: seed.sessionId,
          status: seed.status,
          api: opts.api,
          ...(opts.timing ? { timing: opts.timing } : {}),
        });
        found = { monitor, refs: 0 };
        entries.set(key, found);
        monitor.start();
      }
      const entry = found;
      entry.refs += 1;
      let released = false;
      return {
        monitor: entry.monitor,
        release() {
          if (released) return;
          released = true;
          entry.refs -= 1;
          if (entry.refs <= 0) {
            entry.monitor.dispose();
            if (entries.get(key) === entry) entries.delete(key);
          }
        },
      };
    },
    has: (sessionId, jobId) => entries.has(keyOf(sessionId, jobId)),
    size: () => entries.size,
  };
}

/* ───────────── poller status workspace ───────────── */

export interface StatusPollerOptions {
  fetchStatus(signal: AbortSignal): Promise<WorkspaceStatusPayload>;
  onStatus(status: WorkspaceStatusPayload): void;
  onIssue(issue: JobSyncIssue | null): void;
  /** false → poller berhenti sendiri (mis. closed/expired). */
  shouldContinue?(status: WorkspaceStatusPayload): boolean;
  timing?: PollTiming;
}

export interface StatusPoller {
  start(): void;
  retry(): void;
  stop(): void;
}

export function createStatusPoller(opts: StatusPollerOptions): StatusPoller {
  const t = resolveTiming(opts.timing);
  const shouldContinue = opts.shouldContinue ?? (() => true);
  let timer: unknown = null;
  let ctrl: AbortController | null = null;
  let inFlight = false;
  let stopped = false;
  let halted = false;
  let hadIssue = false;
  let failures = 0;

  function clearTimer(): void {
    if (timer !== null) {
      t.scheduler.clearTimeout(timer);
      timer = null;
    }
  }

  function schedule(ms: number): void {
    clearTimer();
    if (stopped) return;
    timer = t.scheduler.setTimeout(() => {
      timer = null;
      void tick();
    }, ms);
  }

  function halt(issue: JobSyncIssue): void {
    halted = true;
    hadIssue = true;
    clearTimer();
    opts.onIssue(issue);
  }

  async function tick(): Promise<void> {
    if (stopped || halted || inFlight) return;
    inFlight = true;
    const c = new AbortController();
    ctrl = c;
    try {
      const status = await opts.fetchStatus(c.signal);
      if (stopped || c.signal.aborted) return;
      failures = 0;
      if (hadIssue) {
        hadIssue = false;
        opts.onIssue(null);
      }
      opts.onStatus(status);
      if (shouldContinue(status)) schedule(t.intervalMs);
    } catch (err) {
      if (stopped || c.signal.aborted) return;
      const kind = classifyPollError(err);
      const message = errorText(err);
      if (kind === "transient") {
        failures += 1;
        if (failures > t.maxTransientRetries) {
          halt({ kind: "transient", message, attempts: failures });
        } else {
          schedule(backoffDelayMs(failures, t.backoffBaseMs, t.backoffMaxMs));
        }
      } else {
        halt({ kind, message, attempts: failures + 1 });
      }
    } finally {
      inFlight = false;
      if (ctrl === c) ctrl = null;
    }
  }

  return {
    start() {
      if (stopped) return;
      schedule(t.intervalMs);
    },
    retry() {
      if (stopped || !halted) return;
      halted = false;
      failures = 0;
      schedule(0);
    },
    stop() {
      stopped = true;
      clearTimer();
      ctrl?.abort();
    },
  };
}

/* ───────────── state job (dipakai hook panel) ───────────── */

export interface WorkspaceJobState {
  job: WorkspaceJobView;
  events: WorkspaceJobOutputEvent[];
  nextCursor: number;
  done: boolean;
  /** Output akhir dari /reconcile untuk job terminal yang tidak dipantau live. */
  finalOutput: string | null;
  /** Masalah sinkronisasi poll. BUKAN status job dari backend. */
  sync: JobSyncIssue | null;
  /** Percobaan ulang transient yang sedang berjalan (0 = sehat). */
  retrying: number;
  cancelRequested: boolean;
}

export function makeJobState(
  job: WorkspaceJobView,
  prev?: WorkspaceJobState,
): WorkspaceJobState {
  const merged = prev ? mergeJobView(prev.job, job) : job;
  const terminal = isTerminalStatus(merged.status);
  return {
    job: merged,
    events: prev?.events ?? [],
    nextCursor: prev?.nextCursor ?? 0,
    done: terminal,
    finalOutput: prev?.finalOutput ?? null,
    sync: prev?.sync ?? null,
    retrying: prev?.retrying ?? 0,
    cancelRequested: (prev?.cancelRequested ?? false) && !terminal,
  };
}

export function applySnapshotToJob(
  cur: WorkspaceJobState,
  snap: JobMonitorSnapshot,
): WorkspaceJobState {
  const merged = snap.detail ? mergeJobView(cur.job, snap.detail) : cur.job;
  const job =
    jobRank(snap.status) > jobRank(merged.status)
      ? { ...merged, status: snap.status }
      : merged;
  const terminal = isTerminalStatus(job.status);
  return {
    ...cur,
    job,
    events: snap.events,
    nextCursor: snap.nextCursor,
    done: terminal,
    sync: snap.issue,
    retrying: snap.phase === "retrying" ? snap.retryAttempt : 0,
    cancelRequested: cur.cancelRequested && !terminal,
  };
}

export function applyReconcileToJob(
  cur: WorkspaceJobState,
  rec: WorkspaceJobReconcile,
): WorkspaceJobState {
  const incoming: WorkspaceJobView = {
    ...cur.job,
    status: rec.status,
    exitCode: rec.exitCode,
    ok: rec.ok,
    truncated: rec.truncated,
    finishedAt: rec.finishedAt,
  };
  const job = mergeJobView(cur.job, incoming);
  const terminal = isTerminalStatus(job.status);
  return {
    ...cur,
    job,
    done: terminal,
    finalOutput: isTerminalStatus(rec.status) ? rec.output : cur.finalOutput,
    sync: null,
    retrying: 0,
    cancelRequested: cur.cancelRequested && !terminal,
  };
}