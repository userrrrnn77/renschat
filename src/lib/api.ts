import type {
  ClaimDonationResponse,
  Entitlements,
  FileMeta,
  IndexStatus,
  JobInfo,
  MediaUrlResponse,
  User,
  Preferences,
  Personality,
  SavedNote,
  ServerMessage,
  SessionItem,
  UsageReport,
  WorkspaceFileEntry,
  WorkspaceJobOutput,
  WorkspaceJobReconcile,
  WorkspaceJobView,
  WorkspaceStatusPayload,
} from "../types";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;
  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const AUTH_NO_REFRESH_PATHS = new Set<string>([
  "/auth/login",
  "/auth/register",
  "/auth/logout",
  "/auth/logout-all",
  "/auth/refresh",
]);

let refreshPromise: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  const run = (async (): Promise<boolean> => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
      });
      return res.ok;
    } catch {
      return false;
    }
  })();
  refreshPromise = run;
  void run.then(
    () => {
      if (refreshPromise === run) refreshPromise = null;
    },
    () => {
      if (refreshPromise === run) refreshPromise = null;
    },
  );
  return run;
}

function isBodyReusable(body: BodyInit | null | undefined): boolean {
  if (body == null) return true;
  if (typeof body === "string") return true;
  if (typeof Blob !== "undefined" && body instanceof Blob) return true;
  if (typeof FormData !== "undefined" && body instanceof FormData) return true;
  if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams)
    return true;
  if (typeof ArrayBuffer !== "undefined" && body instanceof ArrayBuffer)
    return true;
  if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(body))
    return true;
  return false;
}

function buildInit(init?: RequestInit): RequestInit {
  const headers: Record<string, string> = {};
  if (init?.headers) {
    const src = init.headers;
    if (typeof Headers !== "undefined" && src instanceof Headers) {
      src.forEach((value, key) => {
        headers[key] = value;
      });
    } else if (Array.isArray(src)) {
      for (const [key, value] of src) headers[key] = String(value);
    } else {
      for (const [key, value] of Object.entries(src)) {
        if (typeof value === "string") headers[key] = value;
      }
    }
  }
  const hasContentType = Object.keys(headers).some(
    (key) => key.toLowerCase() === "content-type",
  );
  if (init?.body != null && !hasContentType && typeof init.body === "string") {
    headers["Content-Type"] = "application/json";
  }
  return {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers,
  };
}

async function parseApiError(res: Response): Promise<ApiError> {
  let errorData: unknown;
  try {
    errorData = await res.json();
  } catch {
    errorData = { error: { code: "UNKNOWN", message: res.statusText } };
  }
  const payload = errorData as {
    error?: { code?: unknown; message?: unknown; details?: unknown };
  } | null;
  const error = payload?.error;
  return new ApiError(
    res.status,
    typeof error?.code === "string" && error.code ? error.code : "UNKNOWN",
    typeof error?.message === "string" && error.message
      ? error.message
      : "Terjadi kesalahan",
    error?.details,
  );
}

async function drainBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    // ignore — body may already be locked/consumed
  }
}

/**
 * Fetch ke API origin yang sama dengan single-flight auth refresh.
 * 401 → POST /api/auth/refresh sekali → retry sekali.
 * Refresh gagal atau retry tetap 401 → dispatch `unauthorized`.
 * Body non-reusable (ReadableStream) tidak di-retry.
 * Request yang di-abort tidak dikonversi menjadi error auth.
 * Tidak untuk presigned R2 PUT — helper ini selalu credentials: "include".
 */
export async function fetchApiResponse(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const url = `${API_BASE}/api${path}`;
  const canRefresh = !AUTH_NO_REFRESH_PATHS.has(path);
  const reusable = isBodyReusable(init?.body);

  const doFetch = (): Promise<Response> => fetch(url, buildInit(init));

  let res = await doFetch();

  if (res.status === 401 && canRefresh && reusable) {
    const refreshed = await refreshSession();
    if (init?.signal?.aborted) {
      await drainBody(res);
      throw new DOMException("Aborted", "AbortError");
    }
    if (refreshed) {
      await drainBody(res);
      res = await doFetch();
    }
  }

  if (res.status === 401 && canRefresh) {
    window.dispatchEvent(new Event("unauthorized"));
  }

  return res;
}

export async function fetchApi<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetchApiResponse(path, init);
  if (!res.ok) throw await parseApiError(res);
  if (res.status === 204) return {} as T;
  return res.json();
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface RegisterBody {
  email: string;
  password: string;
  name: string;
  timezone: string;
}

export interface SessionsListResponse {
  items: SessionItem[];
  nextCursor: string | null;
}

export interface SessionDetailResponse {
  messages: ServerMessage[];
  nextCursor: string | null;
  session?: Pick<SessionItem, "id" | "title" | "titleAuto">;
}

export interface PresignRequest {
  sessionId?: string;
  projectId?: string;
  name: string;
  mime: string;
  size: number;
  sha256?: string;
}

export interface PresignResponse {
  fileId: string;
  key: string;
  uploadUrl: string;
  expiresAt: string;
  requiredHeaders: Record<string, string>;
}

export interface ProjectFileMeta extends FileMeta {
  contextReadable?: boolean;
}

export interface ProjectFilesResponse {
  items: ProjectFileMeta[];
}

export type FileCompleteResponse = Pick<
  FileMeta,
  "mime" | "status" | "indexStatus"
>;

export interface UpdatePreferencesBody {
  personality: Personality;
}

// ── Phase 9 — export & deletion types ────────────────────────────

export type ExportJobKind = "account" | "conversation";
export type ExportJobStatus =
  | "queued"
  | "running"
  | "ready"
  | "failed"
  | "expired";

export interface ExportJobView {
  id: string;
  kind: ExportJobKind;
  conversationId: string | null;
  status: ExportJobStatus;
  attempts: number;
  artifactSize: number | null;
  artifactMime: string;
  error: { code: string; message: string } | null;
  report: Record<string, unknown> | null;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  lastSignedAt: string | null;
  downloadCount: number;
  expiresAt: string;
}

export interface ExportArtifactView {
  url: string;
  expiresAt: string;
  size: number;
  mime: string;
}

export interface RequestExportBody {
  kind: ExportJobKind;
  conversationId?: string;
  idempotencyKey: string;
}

export type DeletionJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed";
export type DeletionJobPhase =
  | "revoking_tokens"
  | "purging"
  | "reporting"
  | "done";

export interface DeletionEntityReport {
  name: string;
  count: number;
  action: "deleted" | "deferred" | "review";
}

export interface DeletionJobView {
  id: string;
  status: DeletionJobStatus;
  phase: DeletionJobPhase;
  attempts: number;
  report: {
    entities: DeletionEntityReport[];
    backupRetentionDays: number;
    userId: string;
  } | null;
  error: { code: string; message: string } | null;
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface RequestDeletionBody {
  confirm: "DELETE";
  password: string;
  idempotencyKey: string;
}

// ── Feedback (Phase 4) ──────────────────────────────────────────
// Kontrak mengikuti backend Phase 4. `reason` hanya divalidasi di sisi
// server (wajib saat rating="down"); FE memvalidasi lebih awal agar UX
// jelas. Snapshot `promptVersion`/`taskCategory` diisi backend, jangan
// dikirim dari FE.

export const FEEDBACK_RATINGS = ["up", "down"] as const;
export type FeedbackRating = (typeof FEEDBACK_RATINGS)[number];

export const FEEDBACK_REASONS = [
  "wrong_context",
  "code_broke",
  "factual_error",
  "format_mismatch",
  "other",
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number];

export interface FeedbackRow {
  messageId: string;
  sessionId: string;
  rating: FeedbackRating;
  reason: FeedbackReason | null;
  note: string | null;
  promptVersion: string | null;
  taskCategory: string | null;
  regeneratedOriginal: boolean;
  supersededBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertFeedbackBody {
  rating: FeedbackRating;
  reason?: FeedbackReason;
  note?: string;
}

export interface FeedbackAggregateBucket {
  promptVersion: string;
  taskCategory: string;
  up: number;
  down: number;
  totalRated: number;
  regeneratedFromDown: number;
  totalAssistantMessages: number;
}

export interface FeedbackAggregateResult {
  buckets: FeedbackAggregateBucket[];
  totals: {
    up: number;
    down: number;
    totalRated: number;
    regeneratedFromDown: number;
    totalAssistantMessages: number;
  };
  window: { from: string; to: string };
}

export interface SanitizedFeedbackCase {
  messageId: string;
  sessionId: string;
  runId: string;
  rating: FeedbackRating;
  reason: FeedbackReason | null;
  note: string | null;
  promptVersion: string | null;
  taskCategory: string | null;
  regeneratedOriginal: boolean;
  supersededBy: string | null;
  createdAt: string;
  traceRef: string;
}

export interface FeedbackCasesResult {
  cases: SanitizedFeedbackCase[];
  sanitized: true;
  note: string;
}

export interface ChatProject {
  id: string;
  name: string;
  instructions: string[];
  createdAt?: string;
}

export const api = {
  projects: {
    list: (signal: AbortSignal) =>
      fetchApi<{ items: ChatProject[] }>("/projects?archived=false", { signal }),
    get: (id: string, signal: AbortSignal) =>
      fetchApi<ChatProject>(`/projects/${id}`, { signal }),
    create: (name: string, instructions: string[]) =>
      fetchApi<ChatProject>("/projects", {
        method: "POST",
        body: JSON.stringify({ name, instructions }),
      }),
    update: (id: string, body: { name?: string; instructions?: string[] }) =>
      fetchApi<ChatProject>(`/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    delete: (id: string) =>
      fetchApi<void>(`/projects/${id}`, { method: "DELETE" }),
    sessions: (
      id: string,
      opts?: { cursor?: string; limit?: number },
      signal?: AbortSignal,
    ) => {
      const params = new URLSearchParams();
      params.set("projectId", id);
      params.set("limit", String(opts?.limit ?? 20));
      if (opts?.cursor) params.set("cursor", opts.cursor);
      return fetchApi<SessionsListResponse>(
        `/sessions?${params.toString()}`,
        signal ? { signal } : undefined,
      );
    },
    files: {
      list: (id: string, signal?: AbortSignal) =>
        fetchApi<ProjectFilesResponse>(
          `/projects/${id}/files`,
          signal ? { signal } : undefined,
        ),
    },
  },
  auth: {
    me: () => fetchApi<User>("/auth/me"),
    login: (body: LoginBody) =>
      fetchApi<User>("/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    register: (body: RegisterBody) =>
      fetchApi<User>("/auth/register", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    logout: () => fetchApi<void>("/auth/logout", { method: "POST" }),
    logoutAll: () => fetchApi<void>("/auth/logout-all", { method: "POST" }),
  },
  sessions: {
    list: (query = "") => fetchApi<SessionsListResponse>(`/sessions${query}`),
    create: (title?: string, projectId?: string, firstRequestId?: string) =>
      fetchApi<SessionItem>("/sessions", {
        method: "POST",
        body: JSON.stringify({
          ...(title !== undefined ? { title } : {}),
          ...(projectId !== undefined ? { projectId } : {}),
          ...(firstRequestId !== undefined ? { firstRequestId } : {}),
        }),
      }),
    get: (id: string, query = "") =>
      fetchApi<SessionDetailResponse>(`/sessions/${id}${query}`),
    patch: (id: string, body: Partial<SessionItem>) =>
      fetchApi<SessionItem>(`/sessions/${id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    delete: (id: string) =>
      fetchApi<void>(`/sessions/${id}`, { method: "DELETE" }),
  },
  files: {
    presign: (body: PresignRequest, signal?: AbortSignal) =>
      fetchApi<PresignResponse>("/files/presign", {
        method: "POST",
        body: JSON.stringify(body),
        ...(signal !== undefined ? { signal } : {}),
      }),
    complete: (id: string, signal?: AbortSignal) =>
      fetchApi<FileCompleteResponse>(`/files/${id}/complete`, {
        method: "POST",
        ...(signal !== undefined ? { signal } : {}),
      }),
    get: (id: string, signal?: AbortSignal) =>
      fetchApi<FileMeta>(`/files/${id}`, signal ? { signal } : undefined),
    delete: (id: string) =>
      fetchApi<void>(`/files/${id}`, { method: "DELETE" }),
    /** Presigned GET URL untuk <img>/<video>. Key R2 tidak pernah ke FE. */
    url: (id: string) => fetchApi<MediaUrlResponse>(`/files/${id}/url`),
  },
  me: {
    entitlements: () => fetchApi<Entitlements>("/me/entitlements"),
    /**
     * NOT present in the current backend contract dump. Kept only for
     * type compatibility with the dormant DonateCard/ClaimDonationDialog
     * components. Do not build new UI that relies on this endpoint until
     * the backend exposes it in the documented routes.
     */
    claimDonation: (body: { email: string; kofiTransactionId: string }) =>
      fetchApi<ClaimDonationResponse>("/me/donations/claim", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    getPreferences: () => fetchApi<Preferences>("/me/preferences"),
    updatePreferences: (body: UpdatePreferencesBody) =>
      fetchApi<Preferences>("/me/preferences", {
        method: "PUT",
        body: JSON.stringify(body),
      }),
    usage: () => fetchApi<UsageReport>("/me/usage"),
    /**
     * Legacy saved-notes routes only. The newer `/api/memory` router is
     * NOT wired in the backend route index, so it must not be called
     * from the frontend. Each PUT replaces the whole array.
     */
    memory: {
      get: () => fetchApi<{ notes: SavedNote[] }>("/me/memory"),
      save: (notes: SavedNote[]) =>
        fetchApi<void>("/me/memory", {
          method: "PUT",
          body: JSON.stringify({ notes }),
        }),
      clear: () => fetchApi<void>("/me/memory", { method: "DELETE" }),
    },
    // Phase 9 — ekspor data & penghapusan akun.
    exportData: {
      request: (body: RequestExportBody) =>
        fetchApi<ExportJobView>("/me/export", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      status: (id: string) => fetchApi<ExportJobView>(`/me/export/${id}`),
      artifact: (id: string) =>
        fetchApi<ExportArtifactView>(`/me/export/${id}/artifact`, {
          method: "POST",
        }),
    },
    deleteAccount: {
      request: (body: RequestDeletionBody) =>
        fetchApi<DeletionJobView>("/me/delete", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      status: (id: string) =>
        fetchApi<DeletionJobView>(`/me/delete/${id}`),
    },
  },
  jobs: {
    get: (id: string) => fetchApi<JobInfo>(`/jobs/${id}`),
    workspace: {
      enqueue: (
        sessionId: string,
        profile: "test" | "typecheck",
        signal?: AbortSignal,
      ) =>
        fetchApi<WorkspaceJobView>("/jobs/workspace", {
          method: "POST",
          body: JSON.stringify({ sessionId, profile }),
          ...(signal !== undefined ? { signal } : {}),
        }),
      get: (jobId: string, signal?: AbortSignal) =>
        fetchApi<WorkspaceJobView>(
          `/jobs/workspace/${jobId}`,
          signal ? { signal } : undefined,
        ),
      cancel: (jobId: string, signal?: AbortSignal) =>
        fetchApi<WorkspaceJobView>(`/jobs/workspace/${jobId}/cancel`, {
          method: "POST",
          ...(signal !== undefined ? { signal } : {}),
        }),
      reconcile: (jobId: string, signal?: AbortSignal) =>
        fetchApi<WorkspaceJobReconcile>(
          `/jobs/workspace/${jobId}/reconcile`,
          signal ? { signal } : undefined,
        ),
      output: (jobId: string, cursor: number, signal?: AbortSignal) =>
        fetchApi<WorkspaceJobOutput>(
          `/jobs/workspace/${jobId}/output?cursor=${cursor}`,
          signal ? { signal } : undefined,
        ),
    },
  },
  workspaces: {
    status: (sessionId: string, signal?: AbortSignal) =>
      fetchApi<WorkspaceStatusPayload>(
        `/workspaces/${sessionId}/status`,
        signal ? { signal } : undefined,
      ),
    files: (sessionId: string, signal?: AbortSignal) =>
      fetchApi<{
        items: WorkspaceFileEntry[];
        workspaceStatus: WorkspaceStatusPayload;
      }>(`/workspaces/${sessionId}/files`, signal ? { signal } : undefined),
    jobs: (sessionId: string, signal?: AbortSignal) =>
      fetchApi<{ items: WorkspaceJobView[] }>(
        `/workspaces/${sessionId}/jobs`,
        signal ? { signal } : undefined,
      ),
    publish: (
      sessionId: string,
      paths: Array<{ path: string; name?: string; expectedRevision?: string }>,
      signal?: AbortSignal,
    ) =>
      fetchApi<{
        results: Array<{
          fileId: string;
          name: string;
          version: number;
          size: number;
          reused: boolean;
          sourcePath: string;
        }>;
        errors: Array<{ path: string; code: string; message: string }>;
      }>(`/workspaces/${sessionId}/publish`, {
        method: "POST",
        body: JSON.stringify({ paths }),
        ...(signal !== undefined ? { signal } : {}),
      }),
    saveToProject: (
      sessionId: string,
      body: { fileId: string; projectId: string; name?: string },
      signal?: AbortSignal,
    ) =>
      fetchApi<{
        fileId: string;
        projectId: string;
        name: string;
        version: number;
        size: number;
        reused: boolean;
      }>(`/workspaces/${sessionId}/save-to-project`, {
        method: "POST",
        body: JSON.stringify(body),
        ...(signal !== undefined ? { signal } : {}),
      }),
    discard: (sessionId: string, signal?: AbortSignal) =>
      fetchApi<void>(`/workspaces/${sessionId}/discard`, {
        method: "POST",
        ...(signal !== undefined ? { signal } : {}),
      }),
    exportZipUrl: (sessionId: string, fileIds: string[]) => {
      const ids = fileIds.map(encodeURIComponent).join(",");
      return `${API_BASE}/api/workspaces/${sessionId}/export.zip?ids=${ids}`;
    },
  },
  feedback: {
    /** GET per message. Auth-scoped; user lain 404. */
    get: (sessionId: string, messageId: string) =>
      fetchApi<{ feedback: FeedbackRow | null }>(
        `/sessions/${sessionId}/messages/${messageId}/feedback`,
      ),
    /**
     * PUT idempoten. Klik berulang / retry / ganti rating menimpa baris
     * (userId, messageId) yang sama. Untuk rating="down", `reason` wajib
     * (backend 400 tanpa reason).
     */
    upsert: (
      sessionId: string,
      messageId: string,
      body: UpsertFeedbackBody,
    ) =>
      fetchApi<{ feedback: FeedbackRow }>(
        `/sessions/${sessionId}/messages/${messageId}/feedback`,
        { method: "PUT", body: JSON.stringify(body) },
      ),
    /** DELETE idempoten → 204, aman dari race. */
    withdraw: (sessionId: string, messageId: string) =>
      fetchApi<void>(
        `/sessions/${sessionId}/messages/${messageId}/feedback`,
        { method: "DELETE" },
      ),
    /**
     * Agregat per (promptVersion, taskCategory). Saat ini user-scoped;
     * dasbor tim butuh admin middleware di backend (lihat pending).
     */
    aggregate: (query?: { from?: string; to?: string }) => {
      const params = new URLSearchParams();
      if (query?.from) params.set("from", query.from);
      if (query?.to) params.set("to", query.to);
      const qs = params.toString();
      return fetchApi<FeedbackAggregateResult>(
        `/feedback/aggregate${qs ? `?${qs}` : ""}`,
      );
    },
    /** Ekspor kasus tersanitasi (tanpa blok chat). */
    cases: (query?: { rating?: FeedbackRating; limit?: number }) => {
      const params = new URLSearchParams();
      if (query?.rating) params.set("rating", query.rating);
      if (query?.limit !== undefined) {
        params.set("limit", String(query.limit));
      }
      const qs = params.toString();
      return fetchApi<FeedbackCasesResult>(
        `/feedback/cases${qs ? `?${qs}` : ""}`,
      );
    },
  },
};
