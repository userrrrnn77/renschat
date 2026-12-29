// src/hooks/useWorkspacePanel.ts
//
// Phase 6 — state + polling untuk panel workspace.
//
// Kontrak:
//   - Pada sessionId berubah: abort semua request & poller lama.
//   - Fetch awal: status + files + active jobs.
//   - Untuk tiap job aktif: poll /output dengan cursor (dedupe by seq),
//     berhenti saat terminal atau unmount.
//   - Poll status workspace tiap N detik selama status === "active"
//     agar expiry (idle/hard) terlihat tanpa refresh.
//   - Semua request memakai AbortController; cleanup pada dependency
//     change / unmount.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../lib/api";
import {
  applyReconcileToJob,
  applySnapshotToJob,
  createStatusPoller,
  errorText,
  isTerminalStatus,
  makeJobState,
  mergeJobView,
  type JobMonitor,
  type JobMonitorSnapshot,
  type JobSyncIssue,
  type StatusPoller,
  type WorkspaceJobState,
} from "../lib/workspaceJobPolling";
import { workspaceJobMonitors } from "../lib/workspaceJobMonitors";
import { pruneByPaths, pruneJobs } from "../lib/workspacePrune";
import type {
  WorkspaceFileEntry,
  WorkspaceJobView,
  WorkspaceStatusPayload,
} from "../types";

const STATUS_POLL_MS = 10_000;

export type { WorkspaceJobState };

export interface WorkspacePanelState {
  loading: boolean;
  /** Error umum (enqueue/cancel/publish/jobs list). */
  error: string | null;
  /** Error daftar file: ditampilkan sebagai error + retry, bukan "kosong sehat". */
  filesError: string | null;
  /** Masalah poll status workspace (bukan status backend). */
  statusIssue: JobSyncIssue | null;
  status: WorkspaceStatusPayload | null;
  files: WorkspaceFileEntry[];
  jobs: Record<string, WorkspaceJobState>;
  fileIdsByPath: Record<string, string>; // path -> FileDoc id (via publish)
  enqueuing: Record<"test" | "typecheck", boolean>;
}

/** Satu sessionId + satu AbortController; semua async terikat ke scope ini. */
interface Scope {
  sessionId: string;
  ctrl: AbortController;
}

interface MonitorBinding {
  monitor: JobMonitor;
  dispose(): void;
}

interface RefreshSlot {
  scope: Scope;
  dirty: boolean;
  promise: Promise<void>;
}

const DISABLED_STATUS: WorkspaceStatusPayload = {
  enabled: false,
  status: "none",
  reason: null,
  idleExpiresAt: null,
  hardExpiresAt: null,
  closingAt: null,
  closedAt: null,
};

function emptyState(): WorkspacePanelState {
  return {
    loading: true,
    error: null,
    filesError: null,
    statusIssue: null,
    status: null,
    files: [],
    jobs: {},
    fileIdsByPath: {},
    enqueuing: { test: false, typecheck: false },
  };
}

function patchJob(
  prev: WorkspacePanelState,
  jobId: string,
  fn: (cur: WorkspaceJobState) => WorkspaceJobState,
): WorkspacePanelState {
  const cur = prev.jobs[jobId];
  if (!cur) return prev;
  return { ...prev, jobs: { ...prev.jobs, [jobId]: fn(cur) } };
}

function isDisabledRejection(result: PromiseSettledResult<unknown>): boolean {
  return (
    result.status === "rejected" &&
    result.reason instanceof ApiError &&
    result.reason.code === "WORKSPACE_DISABLED"
  );
}

export function useWorkspacePanel(sessionId: string | null) {
  const [state, setState] = useState<WorkspacePanelState>(emptyState);

  // Semua async terikat ke Scope (sessionId + AbortController). Callback yang
  // membaca ref selalu memeriksa isCurrent(scope), bukan hanya signal.
  const scopeRef = useRef<Scope | null>(null);
  const monitorsRef = useRef<Map<string, MonitorBinding>>(new Map());
  const refreshSlotRef = useRef<RefreshSlot | null>(null);
  const statusPollerRef = useRef<StatusPoller | null>(null);
  const enqueueRef = useRef<Record<"test" | "typecheck", boolean>>({
    test: false,
    typecheck: false,
  });
  const terminalLoadRef = useRef<Set<string>>(new Set());

  const isCurrent = useCallback(
    (scope: Scope): boolean =>
      scopeRef.current === scope && !scope.ctrl.signal.aborted,
    [],
  );

  const teardownJobs = useCallback((): void => {
    for (const binding of monitorsRef.current.values()) binding.dispose();
    monitorsRef.current.clear();
    terminalLoadRef.current.clear();
  }, []);

  // Satu monitor per job (registry bersama dengan rekonsiliasi activity).
  // State React hanya menerima snapshot lewat updater murni.
  const attachMonitor = useCallback(
    (scope: Scope, job: WorkspaceJobView): void => {
      if (!isCurrent(scope) || monitorsRef.current.has(job.id)) return;
      const handle = workspaceJobMonitors.acquire({
        jobId: job.id,
        sessionId: scope.sessionId,
        status: job.status,
      });
      const apply = (snap: JobMonitorSnapshot): void => {
        if (!isCurrent(scope)) return;
        setState((prev) =>
          patchJob(prev, snap.jobId, (cur) => applySnapshotToJob(cur, snap)),
        );
      };
      const unsubscribe = handle.monitor.subscribe(apply);
      monitorsRef.current.set(job.id, {
        monitor: handle.monitor,
        dispose: () => {
          unsubscribe();
          handle.release();
        },
      });
      apply(handle.monitor.getSnapshot());
    },
    [isCurrent],
  );

  // Job terminal hasil refresh/reload (tanpa monitor live): ambil output
  // akhir lewat /reconcile, sekali per job kecuali retry manual (force).
  const loadTerminalOutput = useCallback(
    async (scope: Scope, jobId: string, force = false): Promise<void> => {
      if (!isCurrent(scope) || monitorsRef.current.has(jobId)) return;
      if (!force && terminalLoadRef.current.has(jobId)) return;
      terminalLoadRef.current.add(jobId);
      try {
        const rec = await api.jobs.workspace.reconcile(
          jobId,
          scope.ctrl.signal,
        );
        if (!isCurrent(scope)) return;
        if (rec.jobId !== jobId || rec.sessionId !== scope.sessionId) {
          throw new Error("Respons rekonsiliasi bukan milik sesi ini.");
        }
        setState((prev) =>
          patchJob(prev, jobId, (cur) => applyReconcileToJob(cur, rec)),
        );
      } catch (err) {
        if (!isCurrent(scope)) return;
        setState((prev) =>
          patchJob(prev, jobId, (cur) => ({
            ...cur,
            sync: { kind: "output", message: errorText(err), attempts: 1 },
          })),
        );
      }
    },
    [isCurrent],
  );

  const refreshAll = useCallback(
    async (scope: Scope): Promise<void> => {
      const signal = scope.ctrl.signal;
      const [filesRes, jobsRes] = await Promise.allSettled([
        api.workspaces.files(scope.sessionId, signal),
        api.workspaces.jobs(scope.sessionId, signal),
      ]);
      if (!isCurrent(scope)) return;

      if ([filesRes, jobsRes].some(isDisabledRejection)) {
        teardownJobs();
        statusPollerRef.current?.stop();
        statusPollerRef.current = null;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          filesError: null,
          statusIssue: null,
          status: DISABLED_STATUS,
        }));
        return;
      }

      setState((prev) => {
        const next: WorkspacePanelState = { ...prev, loading: false };
        if (filesRes.status === "fulfilled") {
          next.files = filesRes.value.items;
          next.status = filesRes.value.workspaceStatus;
          next.filesError = null;
          // File yang hilang: id publish lamanya tidak dipertahankan.
          next.fileIdsByPath = pruneByPaths(
            prev.fileIdsByPath,
            filesRes.value.items.map((f) => f.path),
          );
        } else {
          // Daftar file lama dipertahankan; yang tampil error + retry,
          // bukan "kosong sehat".
          next.filesError = errorText(filesRes.reason);
        }
        if (jobsRes.status === "fulfilled") {
          const jobs = { ...prev.jobs };
          for (const job of jobsRes.value.items) {
            jobs[job.id] = makeJobState(job, prev.jobs[job.id]);
          }
          // Prune: terminal lama di luar daftar server / melebihi batas
          // dibuang; job belum terminal (termasuk enqueue lokal yang
          // belum terdaftar) tetap dipertahankan.
          next.jobs = pruneJobs(
            jobs,
            new Set(jobsRes.value.items.map((j) => j.id)),
          );
          next.error = null;
        } else {
          next.error = errorText(jobsRes.reason);
        }
        return next;
      });

      // Efek samping di luar updater.
      if (jobsRes.status === "fulfilled") {
        const items = jobsRes.value.items;
        for (const job of items) {
          if (!isTerminalStatus(job.status)) attachMonitor(scope, job);
        }
        const latest = [...items].sort((a, b) =>
          b.queuedAt.localeCompare(a.queuedAt),
        )[0];
        if (latest && isTerminalStatus(latest.status)) {
          void loadTerminalOutput(scope, latest.id);
        }
      }
    },
    [isCurrent, teardownJobs, attachMonitor, loadTerminalOutput],
  );

  // Refresh di-coalesce: rentetan panggilan (tool write/publish, akhir turn)
  // memakai satu request yang sedang jalan; panggilan baru selama request
  // berjalan memicu tepat satu putaran tambahan. Request berurutan (tanpa
  // overlap), jadi respons lama tidak bisa menimpa yang lebih baru.
  const refresh = useCallback((): Promise<void> => {
    const scope = scopeRef.current;
    if (!sessionId || !scope || scope.sessionId !== sessionId) {
      return Promise.resolve();
    }
    if (!isCurrent(scope)) return Promise.resolve();
    const existing = refreshSlotRef.current;
    if (existing && existing.scope === scope) {
      existing.dirty = true;
      return existing.promise;
    }
    const slot: RefreshSlot = {
      scope,
      dirty: false,
      promise: Promise.resolve(),
    };
    slot.promise = (async () => {
      try {
        do {
          slot.dirty = false;
          await refreshAll(scope);
        } while (slot.dirty && isCurrent(scope));
      } finally {
        if (refreshSlotRef.current === slot) refreshSlotRef.current = null;
      }
    })();
    refreshSlotRef.current = slot;
    return slot.promise;
  }, [sessionId, isCurrent, refreshAll]);

  // Scope per sessionId. Sesi berganti / unmount / panel dinonaktifkan:
  // request, monitor, poller status, dan refresh dilepas, dan respons lama
  // tidak bisa masuk ke sesi baru (lihat isCurrent).
  useEffect(() => {
    setState(emptyState());
    if (!sessionId) {
      scopeRef.current = null;
      return;
    }
    const scope: Scope = { sessionId, ctrl: new AbortController() };
    scopeRef.current = scope;
    void refresh();

    return () => {
      scope.ctrl.abort();
      if (scopeRef.current === scope) scopeRef.current = null;
      teardownJobs();
      statusPollerRef.current?.stop();
      statusPollerRef.current = null;
      refreshSlotRef.current = null;
      enqueueRef.current = { test: false, typecheck: false };
    };
  }, [sessionId, refresh, teardownJobs]);

  // Poll status workspace selama active/closing dengan backoff terukur,
  // berhenti pada status akhir. Tidak ada auto-restart; retry lewat
  // retryStatus().
  const statusKind =
    state.status?.enabled === true ? state.status.status : null;
  useEffect(() => {
    const scope = scopeRef.current;
    if (!sessionId || !scope || scope.sessionId !== sessionId) return;
    if (statusKind !== "active" && statusKind !== "closing") return;
    const poller = createStatusPoller({
      fetchStatus: async (signal) => {
        try {
          return await api.workspaces.status(sessionId, signal);
        } catch (err) {
          if (err instanceof ApiError && err.code === "WORKSPACE_DISABLED") {
            return DISABLED_STATUS;
          }
          throw err;
        }
      },
      onStatus: (status) => {
        if (isCurrent(scope)) setState((prev) => ({ ...prev, status }));
      },
      onIssue: (issue) => {
        if (isCurrent(scope)) {
          setState((prev) => ({ ...prev, statusIssue: issue }));
        }
      },
      shouldContinue: (s) =>
        s.enabled && (s.status === "active" || s.status === "closing"),
      timing: { intervalMs: STATUS_POLL_MS },
    });
    statusPollerRef.current = poller;
    poller.start();
    return () => {
      poller.stop();
      if (statusPollerRef.current === poller) statusPollerRef.current = null;
    };
  }, [sessionId, statusKind, isCurrent]);

  // Retry manual: monitor yang berhenti karena masalah dilanjutkan lewat
  // monitor-nya; job terminal tanpa monitor memuat ulang output akhirnya.
  const retryJob = useCallback(
    async (jobId: string): Promise<void> => {
      const scope = scopeRef.current;
      if (!sessionId || !scope || scope.sessionId !== sessionId) return;
      if (!isCurrent(scope)) return;
      const binding = monitorsRef.current.get(jobId);
      if (binding) {
        binding.monitor.retry();
        return;
      }
      await loadTerminalOutput(scope, jobId, true);
    },
    [sessionId, isCurrent, loadTerminalOutput],
  );

  const retryStatus = useCallback((): void => {
    statusPollerRef.current?.retry();
  }, []);

  const run = useCallback(
    async (profile: "test" | "typecheck"): Promise<WorkspaceJobView | null> => {
      const scope = scopeRef.current;
      if (!sessionId || !scope || scope.sessionId !== sessionId) return null;
      if (!isCurrent(scope) || enqueueRef.current[profile]) return null;
      enqueueRef.current[profile] = true;
      setState((prev) => ({
        ...prev,
        enqueuing: { ...prev.enqueuing, [profile]: true },
      }));
      try {
        const job = await api.jobs.workspace.enqueue(
          sessionId,
          profile,
          scope.ctrl.signal,
        );
        if (!isCurrent(scope) || job.sessionId !== scope.sessionId) return null;
        // Server pemegang idempotensi: job aktif yang sama bisa kembali lagi.
        setState((prev) => ({
          ...prev,
          error: null,
          jobs: pruneJobs({
            ...prev.jobs,
            [job.id]: makeJobState(job, prev.jobs[job.id]),
          }),
        }));
        if (isTerminalStatus(job.status)) {
          void loadTerminalOutput(scope, job.id);
        } else {
          attachMonitor(scope, job);
        }
        return job;
      } catch (err) {
        if (!isCurrent(scope)) return null;
        setState((prev) => ({ ...prev, error: errorText(err) }));
        return null;
      } finally {
        if (isCurrent(scope)) {
          enqueueRef.current[profile] = false;
          setState((prev) => ({
            ...prev,
            enqueuing: { ...prev.enqueuing, [profile]: false },
          }));
        }
      }
    },
    [sessionId, isCurrent, attachMonitor, loadTerminalOutput],
  );

  // Stop memakai jobId eksplisit. "Cancelling" tetap tampil sampai backend
  // mengonfirmasi status terminal, bukan sampai request cancel selesai.
  const cancel = useCallback(
    async (jobId: string): Promise<void> => {
      const scope = scopeRef.current;
      if (!sessionId || !scope || scope.sessionId !== sessionId) return;
      if (!isCurrent(scope)) return;
      setState((prev) =>
        patchJob(prev, jobId, (cur) => ({ ...cur, cancelRequested: true })),
      );
      try {
        const job = await api.jobs.workspace.cancel(jobId, scope.ctrl.signal);
        if (!isCurrent(scope)) return;
        setState((prev) =>
          patchJob(prev, jobId, (cur) => {
            const merged = mergeJobView(cur.job, job);
            const terminal = isTerminalStatus(merged.status);
            return {
              ...cur,
              job: merged,
              done: terminal,
              cancelRequested: !terminal,
            };
          }),
        );
      } catch (err) {
        if (!isCurrent(scope)) return;
        setState((prev) => ({
          ...patchJob(prev, jobId, (cur) => ({
            ...cur,
            cancelRequested: false,
          })),
          error: errorText(err),
        }));
      }
    },
    [sessionId, isCurrent],
  );

  const present = useCallback(
    async (path: string): Promise<{ fileId: string; name: string } | null> => {
      const scope = scopeRef.current;
      if (!sessionId || !scope || scope.sessionId !== sessionId) return null;
      if (!isCurrent(scope)) return null;
      try {
        const resp = await api.workspaces.publish(
          sessionId,
          [{ path }],
          scope.ctrl.signal,
        );
        if (!isCurrent(scope)) return null;
        const first = resp.results[0];
        if (!first) {
          setState((prev) => ({
            ...prev,
            error: resp.errors[0]?.message ?? "Publish gagal.",
          }));
          return null;
        }
        setState((prev) => ({
          ...prev,
          fileIdsByPath: { ...prev.fileIdsByPath, [path]: first.fileId },
        }));
        return { fileId: first.fileId, name: first.name };
      } catch (err) {
        if (!isCurrent(scope)) return null;
        setState((prev) => ({ ...prev, error: errorText(err) }));
        return null;
      }
    },
    [sessionId, isCurrent],
  );

  const saveToProject = useCallback(
    async (
      fileId: string,
      projectId: string,
    ): Promise<{ ok: boolean; message?: string }> => {
      const scope = scopeRef.current;
      if (!sessionId || !scope || scope.sessionId !== sessionId) {
        return { ok: false };
      }
      if (!isCurrent(scope)) return { ok: false };
      try {
        await api.workspaces.saveToProject(
          sessionId,
          { fileId, projectId },
          scope.ctrl.signal,
        );
        return { ok: true };
      } catch (err) {
        if (!isCurrent(scope)) return { ok: false };
        const message = errorText(err);
        setState((prev) => ({ ...prev, error: message }));
        return { ok: false, message };
      }
    },
    [sessionId, isCurrent],
  );

  const discard = useCallback(async (): Promise<void> => {
    const scope = scopeRef.current;
    if (!sessionId || !scope || scope.sessionId !== sessionId) return;
    if (!isCurrent(scope)) return;
    try {
      await api.workspaces.discard(sessionId, scope.ctrl.signal);
      if (!isCurrent(scope)) return;
      await refresh();
    } catch (err) {
      if (!isCurrent(scope)) return;
      setState((prev) => ({ ...prev, error: errorText(err) }));
    }
  }, [sessionId, isCurrent, refresh]);

  return {
    ...state,
    refresh,
    retryJob,
    retryStatus,
    run,
    cancel,
    present,
    saveToProject,
    discard,
  };
}
