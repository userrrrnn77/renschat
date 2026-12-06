// src/lib/skyvern.ts
//
// Phase 18B — types, status helpers, period/error presentation, dan API
// client untuk Skyvern workflow dari backend Phase 18A
// (backend/src/routes/skyvern.ts). Tidak ada side-effect di level modul
// selain `defaultSkyvernApi` yang membaca `fetchApi`.
import { fetchApi } from "./api";

export type SkyvernJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type SkyvernAvailabilityReason =
  | "DISABLED"
  | "MISSING_API_KEY"
  | "MISSING_WORKFLOW_ID"
  | "OK";

export interface SkyvernAvailability {
  available: boolean;
  reason: SkyvernAvailabilityReason;
  workflowId: string | null;
  baseUrl: string;
}

export interface SkyvernJobView {
  id: string;
  userId: string;
  workflowId: string;
  period: string;
  requestId: string;
  status: SkyvernJobStatus;
  refresh: boolean;
  runId: string | null;
  finalUrl: string | null;
  passages: string[];
  sources: string[];
  output: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  attempts: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface StartSkyvernInput {
  period: string;
  requestId?: string;
  refresh?: boolean;
  sessionId?: string;
}

export function isTerminalSkyvernStatus(status: SkyvernJobStatus): boolean {
  return (
    status === "succeeded" || status === "failed" || status === "cancelled"
  );
}

/** Sama dengan regex backend (`isValidPeriod` di skyvernConfig.ts). */
export function isValidSkyvernPeriod(period: string): boolean {
  return (
    /^\d{4}-(?:0[1-9]|1[0-2])$/.test(period) ||
    /^\d{4}-Q[1-4]$/.test(period) ||
    /^\d{4}$/.test(period)
  );
}

const MONTHS_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** `2025-04` → "April 2025"; `2025-Q1` → "Q1 2025"; `2025` → "Tahun 2025". */
export function skyvernPeriodLabel(
  period: string,
  locale: "id" | "en",
): string {
  const monthly = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  if (monthly) {
    const names = locale === "en" ? MONTHS_EN : MONTHS_ID;
    return `${names[Number(monthly[2]) - 1]} ${monthly[1]}`;
  }
  const quarterly = /^(\d{4})-Q([1-4])$/.exec(period);
  if (quarterly) return `Q${quarterly[2]} ${quarterly[1]}`;
  const yearly = /^(\d{4})$/.exec(period);
  if (yearly) {
    return locale === "en" ? `Year ${yearly[1]}` : `Tahun ${yearly[1]}`;
  }
  return period;
}

/**
 * Petakan `errorCode` backend ke judul+detail yang bisa dibaca pengguna.
 * Kode yang tidak dikenal tetap tampil dengan bentuk yang jelas dan tidak
 * menyembunyikan pesan asli.
 */
export function skyvernErrorMessage(
  code: string | null,
  message: string | null,
  locale: "id" | "en",
): { title: string; detail: string } {
  const en = locale === "en";
  switch (code) {
    case "SKYVERN_EMPTY_PERIOD":
      return {
        title: en ? "No report for this period" : "Laporan periode ini kosong",
        detail: en
          ? "The portal returned no data for the requested period. Try another period."
          : "Portal tidak mengembalikan data untuk periode yang diminta. Coba periode lain.",
      };
    case "SKYVERN_JOB_TIMEOUT":
      return {
        title: en ? "Workflow timed out" : "Workflow melewati batas waktu",
        detail: en
          ? "The workflow did not finish in time. You can retry."
          : "Workflow tidak selesai dalam batas waktu. Bisa dicoba lagi.",
      };
    case "SKYVERN_POLL_EXHAUSTED":
      return {
        title: en ? "Status check exhausted" : "Pemeriksaan status habis",
        detail: en
          ? "Completion could not be confirmed. Check the portal or retry."
          : "Kami tidak bisa memastikan selesai. Cek portal langsung atau coba lagi.",
      };
    case "SKYVERN_NO_FINAL_URL":
      return {
        title: en ? "Report URL missing" : "URL laporan tidak tersedia",
        detail: en
          ? "The workflow completed but returned no report URL."
          : "Workflow selesai tetapi tidak mengembalikan URL laporan.",
      };
    case "SKYVERN_CLIENT_ERROR":
      return {
        title: en ? "Skyvern connection error" : "Gagal terhubung ke Skyvern",
        detail: en
          ? "Could not reach Skyvern. Check server config or retry."
          : "Tidak dapat terhubung ke Skyvern. Periksa konfigurasi server atau coba lagi.",
      };
    case "CANCELLED_BY_USER":
      return {
        title: en ? "Cancelled" : "Dibatalkan",
        detail: en
          ? "You cancelled this research. You can start it again."
          : "Kamu membatalkan riset ini. Bisa dimulai lagi.",
      };
    case "WORKER_RESTART":
      return {
        title: en ? "Worker restarted" : "Worker di-restart",
        detail: en
          ? "The worker stopped before completion. Not retried automatically."
          : "Worker berhenti sebelum selesai. Tidak diulang otomatis.",
      };
    case "SKYVERN_UNAVAILABLE":
      return {
        title: en ? "Skyvern disabled" : "Skyvern tidak aktif",
        detail: en
          ? "Ask the server admin to enable Skyvern."
          : "Minta admin server mengaktifkan Skyvern.",
      };
    case "SKYVERN_INVALID_PERIOD":
      return {
        title: en ? "Invalid period" : "Periode tidak valid",
        detail: en
          ? "Use formats like 2025-04, 2025-Q1, or 2025."
          : "Gunakan format seperti 2025-04, 2025-Q1, atau 2025.",
      };
    default:
      if (code && code.startsWith("SKYVERN_")) {
        return {
          title: en ? `Skyvern error (${code})` : `Error Skyvern (${code})`,
          detail: message ?? "",
        };
      }
      return {
        title: en ? "Research failed" : "Riset gagal",
        detail: message ?? (en ? "Unknown error" : "Error tidak diketahui"),
      };
  }
}

export interface SkyvernApi {
  getAvailability(): Promise<SkyvernAvailability>;
  startJob(input: StartSkyvernInput): Promise<SkyvernJobView>;
  getJob(id: string): Promise<SkyvernJobView>;
  stopJob(id: string): Promise<SkyvernJobView>;
}

export type SkyvernFetcher = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

/** Factory; `fetcher` di-inject agar store bisa diuji tanpa `fetch`. */
export function createSkyvernApi(
  fetcher: SkyvernFetcher = fetchApi as unknown as SkyvernFetcher,
  base = "/jobs/skyvern",
): SkyvernApi {
  return {
    async getAvailability() {
      return fetcher<SkyvernAvailability>(`${base}/availability`);
    },
    async startJob(input) {
      return fetcher<SkyvernJobView>(`${base}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
    },
    async getJob(id) {
      return fetcher<SkyvernJobView>(`${base}/jobs/${encodeURIComponent(id)}`);
    },
    async stopJob(id) {
      return fetcher<SkyvernJobView>(
        `${base}/jobs/${encodeURIComponent(id)}/stop`,
        { method: "POST" },
      );
    },
  };
}

export const defaultSkyvernApi: SkyvernApi = createSkyvernApi();
