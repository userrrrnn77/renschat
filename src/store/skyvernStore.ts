// src/store/skyvernStore.ts
//
// Phase 18B — track Skyvern workflow jobs per session. Polling berhenti
// saat status terminal. Job ID per sesi dipersist di localStorage agar
// UI bisa memulihkan kartu setelah reload (kriteria "reload").
import { create } from "zustand";
import {
  defaultSkyvernApi,
  isTerminalSkyvernStatus,
  type SkyvernApi,
  type SkyvernAvailability,
  type SkyvernJobView,
} from "../lib/skyvern";

const STORAGE_PREFIX = "renschat.skyvern.job.";

function jobStorageKey(sessionId: string): string {
  return `${STORAGE_PREFIX}${sessionId}`;
}

function readStoredJobId(sessionId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(jobStorageKey(sessionId));
  } catch {
    return null;
  }
}

function writeStoredJobId(sessionId: string, jobId: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (jobId) window.localStorage.setItem(jobStorageKey(sessionId), jobId);
    else window.localStorage.removeItem(jobStorageKey(sessionId));
  } catch {
    /* private browsing */
  }
}

interface SkyvernState {
  api: SkyvernApi;
  availability: SkyvernAvailability | null;
  jobs: Record<string, SkyvernJobView>;
  jobIdBySession: Record<string, string | null>;
  pollTimers: Record<string, ReturnType<typeof setTimeout> | null>;

  setApi: (api: SkyvernApi) => void;
  loadAvailability: () => Promise<SkyvernAvailability | null>;
  start: (input: {
    sessionId: string;
    period: string;
    requestId?: string;
    refresh?: boolean;
  }) => Promise<SkyvernJobView | null>;
  reload: (jobId: string) => Promise<void>;
  stop: (jobId: string) => Promise<void>;
  hydrate: (sessionId: string) => Promise<void>;
  jobForSession: (sessionId: string) => SkyvernJobView | null;
  reset: () => void;
}

const POLL_INTERVAL_MS = 3000;

export const useSkyvernStore = create<SkyvernState>((set, get) => {
  function schedulePoll(jobId: string): void {
    if (get().pollTimers[jobId]) return;
    const timer = setTimeout(async () => {
      const current = get().jobs[jobId];
      if (!current || isTerminalSkyvernStatus(current.status)) {
        set((s) => ({
          pollTimers: { ...s.pollTimers, [jobId]: null },
        }));
        return;
      }
      try {
        const job = await get().api.getJob(jobId);
        set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
        if (isTerminalSkyvernStatus(job.status)) {
          set((s) => ({
            pollTimers: { ...s.pollTimers, [jobId]: null },
          }));
          return;
        }
      } catch {
        /* jangan berhenti karena hiccup jaringan */
      }
      schedulePoll(jobId);
    }, POLL_INTERVAL_MS);
    set((s) => ({
      pollTimers: { ...s.pollTimers, [jobId]: timer },
    }));
  }

  return {
    api: defaultSkyvernApi,
    availability: null,
    jobs: {},
    jobIdBySession: {},
    pollTimers: {},

    setApi: (api) => set({ api }),

    loadAvailability: async () => {
      try {
        const availability = await get().api.getAvailability();
        set({ availability });
        return availability;
      } catch {
        return null;
      }
    },

    start: async ({ sessionId, period, requestId, refresh }) => {
      try {
        const job = await get().api.startJob({
          period,
          ...(requestId ? { requestId } : {}),
          ...(refresh ? { refresh: true } : {}),
          sessionId,
        });
        set((s) => ({
          jobs: { ...s.jobs, [job.id]: job },
          jobIdBySession: { ...s.jobIdBySession, [sessionId]: job.id },
        }));
        writeStoredJobId(sessionId, job.id);
        if (!isTerminalSkyvernStatus(job.status)) schedulePoll(job.id);
        return job;
      } catch {
        return null;
      }
    },

    reload: async (jobId) => {
      try {
        const job = await get().api.getJob(jobId);
        set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
        if (!isTerminalSkyvernStatus(job.status)) schedulePoll(job.id);
      } catch {
        /* biarkan state lama */
      }
    },

    stop: async (jobId) => {
      try {
        const job = await get().api.stopJob(jobId);
        set((s) => ({ jobs: { ...s.jobs, [job.id]: job } }));
      } catch {
        /* no-op */
      }
    },

    hydrate: async (sessionId) => {
      const stored = readStoredJobId(sessionId);
      if (!stored) return;
      if (get().jobs[stored]) {
        set((s) => ({
          jobIdBySession: { ...s.jobIdBySession, [sessionId]: stored },
        }));
        return;
      }
      try {
        const job = await get().api.getJob(stored);
        set((s) => ({
          jobs: { ...s.jobs, [job.id]: job },
          jobIdBySession: { ...s.jobIdBySession, [sessionId]: job.id },
        }));
        if (!isTerminalSkyvernStatus(job.status)) schedulePoll(job.id);
      } catch {
        // Job tidak lagi ada di backend; buang referensi lokal.
        writeStoredJobId(sessionId, null);
      }
    },

    jobForSession: (sessionId) => {
      const id = get().jobIdBySession[sessionId];
      if (!id) return null;
      return get().jobs[id] ?? null;
    },

    reset: () => {
      for (const t of Object.values(get().pollTimers)) {
        if (t) clearTimeout(t);
      }
      set({
        availability: null,
        jobs: {},
        jobIdBySession: {},
        pollTimers: {},
      });
    },
  };
});
