import type { NormalizedWebSource } from "./lib/webSources";
import type { ResearchProgressEvent } from "./lib/researchProgress";
import type { TurnActivity } from "./lib/turnActivity";
// src/types.ts
export type Cell = string | number | boolean | null;

export interface TextBlock {
  type: "text";
  markdown: string;
}

export interface CodeBlock {
  type: "code";
  language: string;
  filename?: string;
  content: string;
}

export interface FileBlock {
  type: "file";
  fileId: string;
  localFile?: File;
  name: string;
  mime: string;
  size: number;
  version: number;
  preview: "code" | "text" | "image" | "pdf" | "none";
  note?: string;
  appearance?: {
    icon?: string;
    accent?: string;
  };
}

export interface ImageBlock {
  type: "image";
  fileId: string;
  alt?: string;
  /** Field media generated (§14.2); kosong untuk upload. */
  expiresAt?: string;
  width?: number;
  height?: number;
}

export interface EntitlementsImageModel {
  id: "flux2-klein" | "flux3-klein";
  label: string;
  locked: boolean;
  badge: string;
  /** "DONATION_REQUIRED" | "MEDIA_DISABLED" — hanya ada bila locked. */
  reason?: string;
}

export interface EntitlementsVideoEngine {
  id: "auto" | "python" | "cosmos";
  label: string;
  locked: boolean;
}

export interface Entitlements {
  mediaEnabled: boolean;
  isDonor: boolean;
  credits: { imageFlux3: number; videoCosmos: number };
  donationCode: string | null;
  koFiUrl: string | null;
  image: { models: EntitlementsImageModel[] };
  video: {
    // Backend contract saat ini: `video.engines` hanya berisi `auto` dan
    // mode video ditolak (`MEDIA_DISABLED`). Tipe engine diperlebar agar
    // komponen legacy tidak memaksa narrow-cast, tetapi buildGeneration
    // tidak pernah mengirim mode video.
    engine: "auto" | "cosmos" | "python";
    engines: EntitlementsVideoEngine[];
    aspects: Array<"16:9" | "9:16">;
  };
  dailyRemaining: { imageFlux2: number; videoPython: number };
}

export interface GenerationInput {
  mode?: "auto" | "image" | "video";
  imageModel?: "flux2-klein" | "flux3-klein";
  video?: {
    aspect?: "16:9" | "9:16";
    engine?: "auto" | "cosmos" | "python";
  };
}

export type JobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface JobInfo {
  id: string;
  status: JobStatus;
  engine: "flux2" | "flux3" | "cosmos" | "python";
  kind: "image" | "video";
  fileId: string | null;
  error: { code: string; message: string } | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface MediaUrlResponse {
  url: string;
  mime: string;
  expiresAt: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
}

export interface ClaimDonationResponse {
  status: "credited";
  creditsGranted: { imageFlux3: number; videoCosmos: number };
}

export interface VideoBlock {
  type: "video";
  fileId: string;
  engine: "cosmos" | "python";
  aspect: "16:9" | "9:16";
  durationSec?: number;
  /** ISO timestamp kedaluwarsa media generated (24 jam). */
  expiresAt?: string;
  width?: number;
  height?: number;
}

export interface TableBlock {
  type: "table";
  title?: string;
  columns: {
    key: string;
    label: string;
    align?: "left" | "right" | "center";
  }[];
  rows: Record<string, Cell>[];
}

export interface ChartBlock {
  type: "chart";
  kind: "bar" | "line" | "area" | "pie" | "scatter";
  title?: string;
  xKey: string;
  series: { key: string; label?: string }[];
  data: Record<string, Cell>[];
}

export interface CardBlock {
  type: "card";
  title: string;
  subtitle?: string;
  markdown?: string;
  tone: "neutral" | "info" | "success" | "warning" | "danger";
  actions?: { label: string; prompt: string }[];
}

export interface ChoicesBlock {
  type: "choices";
  question: string;
  multi: boolean;
  options: { label: string; value?: string }[];
  questionId?: string;
  answer?: string[];
  /** true bila answer adalah asumsi timeout, bukan pilihan user. */
  assumed?: boolean;
  assumption?: string;
}

export interface PlanBlock {
  type: "plan";
  planId: string;
  steps: {
    title: string;
    status: "pending" | "in_progress" | "done" | "failed";
  }[];
}

export type Block =
  | TextBlock
  | CodeBlock
  | FileBlock
  | ImageBlock
  | VideoBlock
  | TableBlock
  | ChartBlock
  | CardBlock
  | ChoicesBlock
  | PlanBlock;

export type StreamPhase =
  | "clarifying"
  | "retrieving"
  | "generating"
  | "checking_safety"
  | "verifying"
  | "revising"
  | "retrying"
  | null;

/**
 * Phase 3 — penyebab `truncated` spesifik dari backend. Absen pada
 * pesan lama (truncated=true tanpa sebab) diperlakukan sebagai netral.
 */
export type LimitReason = "tool_calls" | "output_tokens";

export interface PendingClarification {
  questionId: string;
  question: string;
  multi: boolean;
  options: { label: string; value?: string }[];
  timeoutMs: number;
  receivedAt: number;
}

export interface MediaProgress {
  jobId: string;
  engine: string;
  kind: "image" | "video";
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  message?: string;
}

export type IndexStatus =
  | "disabled"
  | "pending"
  | "indexing"
  | "ready"
  | "failed";

export interface Personality {
  mode: "auto" | "serious" | "casual" | "playful";
  note?: string;
}

export interface PersistedStyleProfile {
  tone: "serious" | "casual" | "playful";
  formality: "formal" | "neutral" | "informal";
  pronouns: "gw-lu" | "aku-kamu" | "saya-anda" | "none";
  slangRate: number;
  emojiRate: number;
  length: "short" | "medium" | "long";
  language: "id" | "en" | "mixed";
  confidence: number;
  sampleCount: number;
  lastUpdated?: string;
}

export interface Preferences {
  personality: Personality;
  styleProfile?: PersistedStyleProfile | null;
}

/**
 * Saved note on the legacy `/api/me/memory` routes. Backend may return
 * extra fields on GET; preserve them when PUTting the full array back.
 * Do NOT read this from `/api/memory` (newer router is not wired yet).
 */
export interface SavedNote {
  topic: string;
  text: string;
  expiresAt?: string | null;
  [key: string]: unknown;
}

export interface User {
  id: string;
  email: string;
  name: string;
  timezone: string;
  avatarUrl?: string;
  authProviders?: string[];
}

export interface SessionItem {
  projectId?: string | null;
  id: string;
  title: string;
  titleAuto: boolean;
  pinned: boolean;
  archived: boolean;
  lastMessageAt: string | null;
  createdAt: string;
}

export type MessageStatus = "streaming" | "done" | "aborted" | "error";

export interface ServerMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  blocks: Block[];
  status: MessageStatus;
  truncated?: boolean;
  errorCode?: string;
  /** Phase 3 — penyebab truncated spesifik bila diketahui. */
  limitReason?: LimitReason;
  createdAt: string;
  attachmentIds?: string[];
  attachments?: AttachmentRef[];
  sources?: SourceRef[];
  webSources?: NormalizedWebSource[];
  /** Phase 3 — opsional pada history/pair/snapshot. */
  activity?: TurnActivity[];
}

export interface FileMeta {
  id: string;
  name: string;
  mime: string;
  size: number;
  version: number;
  origin: "upload" | "generated";
  status: "pending" | "processing" | "ready" | "failed";
  indexStatus: IndexStatus | null;
  error: string | null;
  summaryLine: string | null;
  createdAt: string;
}

export interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface SourceRef {
  n: number;
  fileId: string;
  name: string;
  idx: number;
  snippet: string;
}

export type StreamEvent =
  | {
      event: "message.start";
      data: {
        messageId: string;
        userMessageId: string;
        sessionId: string;
      };
    }
  | {
      event: "status";
      data: {
        phase?:
          | "clarifying"
          | "retrieving"
          | "generating"
          | "checking_safety"
          | "verifying"
          | "revising"
          | "retrying";
        /** Varian defensif: backend dapat mengirim fase di field status. */
        status?: string;
      };
    }
  | {
      event: "clarification.needed";
      data: {
        questionId: string;
        question: string;
        multi: boolean;
        options: { label: string; value?: string }[];
        timeoutMs: number;
      };
    }
  | {
      event: "clarification.resolved";
      data: {
        questionId: string;
        answer: string[];
        reason?: "timeout" | "aborted";
        assumption?: string;
      };
    }
  | { event: "webSources"; data: { webSources: NormalizedWebSource[] } }
  | { event: "research.progress"; data: ResearchProgressEvent }
  | { event: "sources"; data: { sources: SourceRef[] } }
  | { event: "thinking.delta"; data: { delta: string } }
  | { event: "thinking.end"; data: { durationMs: number } }
  | { event: "activity.upsert"; data: TurnActivity }
  | { event: "block.start"; data: { index: number; block: Block } }
  | { event: "block.delta"; data: { index: number; delta: string } }
  | { event: "block.end"; data: { index: number; block: Block } }
  | { event: "tool.start"; data: { callId: string; name: string } }
  | {
      event: "tool.end";
      data: { callId: string; ok: boolean; summary: string };
    }
  | {
      event: "media.progress";
      data: MediaProgress;
    }
  | { event: "title"; data: { sessionId: string; title: string } }
  | { event: "error"; data: { code: string; message: string } }
  | {
      event: "message.end";
      data: {
        messageId: string;
        status: "done" | "aborted" | "error";
        usage: Usage | null;
        webSources?: NormalizedWebSource[];
        /** Phase 3 — penyebab truncated spesifik bila diketahui. */
        limitReason?: LimitReason;
      };
    };

export interface ToolRun {
  callId: string;
  name: string;
  status: "running" | "ok" | "error";
  summary?: string;
  beforeIndex: number;
}

export interface AttachmentRef {
  id: string;
  name: string;
  mime: string;
  size: number;
  localUrl?: string;
}

// ── Phase 6 — workspace panel ────────────────────────────────────────────

export type WorkspaceStatusKind =
  | "none"
  | "active"
  | "closing"
  | "closed"
  | "expired"
  | "failed";

export interface WorkspaceStatusPayload {
  enabled: boolean;
  status: WorkspaceStatusKind;
  reason:
    | "idle_ttl"
    | "hard_ttl"
    | "user_close"
    | "user_discard"
    | "session_deleted"
    | "logout"
    | "reaper_orphan"
    | null;
  idleExpiresAt: string | null;
  hardExpiresAt: string | null;
  closingAt: string | null;
  closedAt: string | null;
}

export interface WorkspaceFileEntry {
  path: string;
  size: number;
  revision: string;
  mtime: string;
}

export type WorkspaceJobStatus =
  | "queued"
  | "running"
  | "cancelling"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";

export interface WorkspaceJobView {
  id: string;
  status: WorkspaceJobStatus;
  profile: "test" | "typecheck";
  sessionId: string;
  workspaceId: string;
  turnId: string | null;
  runId: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  exitCode: number | null;
  ok: boolean | null;
  timedOut: boolean;
  aborted: boolean;
  truncated: boolean;
  error: { code: string; message: string } | null;
}

export interface WorkspaceJobOutputEvent {
  seq: number;
  stream: "stdout" | "stderr";
  text: string;
  at: string;
}

export interface WorkspaceJobOutput {
  status: WorkspaceJobStatus;
  nextCursor: number;
  done: boolean;
  events: WorkspaceJobOutputEvent[];
}

/** GET /jobs/workspace/:id/reconcile — snapshot final untuk rekonsiliasi activity. */
export interface WorkspaceJobReconcile {
  jobId: string;
  sessionId: string;
  turnId: string | null;
  profile: "test" | "typecheck";
  status: WorkspaceJobStatus;
  exitCode: number | null;
  ok: boolean | null;
  output: string;
  truncated: boolean;
  finishedAt: string | null;
}

export interface ChatMessage {
  receiptOnly?: boolean;
  truncated?: boolean;
  /** Phase 3 — penyebab truncated spesifik bila diketahui. */
  limitReason?: LimitReason;
  id: string;
  role: "user" | "assistant";
  blocks: Block[];
  status: MessageStatus;
  createdAt: string;
  attachments?: AttachmentRef[];
  tools?: ToolRun[];
  /** Progres media generate terakhir pada pesan ini (event media.progress). */
  mediaProgress?: MediaProgress;
  error?: { code: string; message: string };
  /** Phase 2 — structured error code retained for dedicated UI (SAFETY_TIMEOUT, …). */
  errorCode?: string;
  usage?: Usage | null;
  sources?: SourceRef[];
  webSources?: NormalizedWebSource[];
  thinking?: { done: boolean; durationMs?: number };
  /** Watchdog: tidak ada event semantik >20 dtk saat streaming. */
  streamStalled?: boolean;
  /** Phase 3 — urutan publik aktivitas; server atau fallback legacy. */
  activity?: TurnActivity[];
  activitySource?: "server" | "legacy";
}

export interface DailyUsage {
  day: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  images: number;
  videos: number;
  requests: number;
}

export interface UsageReport {
  timezone: string;
  month: string;
  windowDays: number;
  total: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    images: number;
    videos: number;
    requests: number;
  };
  daily: DailyUsage[];
}
