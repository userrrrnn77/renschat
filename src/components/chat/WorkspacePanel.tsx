// src/components/chat/WorkspacePanel.tsx
//
// Panel workspace v2: resizable, collapsible, 3 zona (header+toolbar,
// daftar file, console). Wrapper (lebar, border, hidden di <lg) dimiliki
// komponen ini, jadi ChatPage cukup: {id && <WorkspacePanel sessionId={id} />}
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  RefreshCw,
  Square,
  Trash2,
  XCircle,
  Download,
  Archive,
  X,
} from "lucide-react";
import { useWorkspacePanel } from "../../hooks/useWorkspacePanel";
import type { WorkspaceJobState } from "../../hooks/useWorkspacePanel";
import { completedWorkspaceOps } from "../../lib/workspaceJobReconcile";
import type { JobSyncIssue } from "../../lib/workspaceJobPolling";
import { useUIStore } from "../../store/uiStore";
import { usePreviewStore } from "../../store/usePreviewStore";
import { useChatStore } from "../../store/chatStore";
import { formatBytes } from "../../lib/files";
import { isJobResultStale, pruneByPaths } from "../../lib/workspacePrune";
import { cn } from "../../lib/cn";

const WIDTH_KEY = "renschat.workspace.width";
const MIN_W = 320;
const MAX_W = 560;
const DEFAULT_W = 380;

const clampW = (w: number) =>
  Math.min(MAX_W, Math.max(MIN_W, Math.min(w, window.innerWidth * 0.45)));

function readWidth(): number {
  try {
    const v = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(v) && v > 0 ? clampW(v) : DEFAULT_W;
  } catch {
    return DEFAULT_W;
  }
}

function statusLabelKey(status: string, reason: string | null): string {
  if (status === "none") return "workspace.status.none";
  if (status === "active") return "workspace.status.active";
  if (status === "closing") return "workspace.status.closing";
  if (status === "closed") return "workspace.status.closed";
  if (status === "expired") {
    return reason === "hard_ttl"
      ? "workspace.status.expiredHard"
      : "workspace.status.expiredIdle";
  }
  if (status === "failed") return "workspace.status.failed";
  return "workspace.status.unknown";
}

function statusDot(status: string): string {
  if (status === "active") return "bg-success";
  if (status === "closing") return "bg-warning";
  if (status === "failed") return "bg-danger";
  return "bg-muted/50";
}

function formatExpiry(iso: string | null): string {
  if (!iso) return "—";
  const ms = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  return `${Math.floor(min / 60)}h${min % 60}m`;
}

function jobStatusLabelKey(js: WorkspaceJobState): string {
  const { job } = js;
  if (js.cancelRequested) return "workspace.job.cancelling";
  if (job.status === "queued") return "workspace.job.queued";
  if (job.status === "running") return "workspace.job.running";
  if (job.status === "cancelling") return "workspace.job.cancelling";
  if (job.status === "cancelled") return "workspace.job.cancelled";
  if (job.status === "expired") return "workspace.job.expired";
  if (job.status === "failed") {
    if (job.timedOut) return "workspace.job.timeout";
    if (job.error?.code === "WORKSPACE_RUN_UNAVAILABLE")
      return "workspace.job.dockerUnavailable";
    if (job.error?.code === "WORKSPACE_SCRATCH_QUOTA")
      return "workspace.job.quota";
    return "workspace.job.failed";
  }
  return "workspace.job.succeeded";
}

function jobTone(js: WorkspaceJobState): "ok" | "bad" | "warn" | "run" {
  const s = js.job.status;
  if (s === "succeeded") return "ok";
  if (s === "failed" || s === "expired") return "bad";
  if (s === "cancelling" || s === "cancelled") return "warn";
  // Sinkronisasi terhenti: jangan spinner selamanya, jangan juga "gagal".
  if (js.sync) return "warn";
  return "run";
}

function syncKey(kind: JobSyncIssue["kind"]): string {
  return `workspace.jobSync.${kind === "not_found" ? "notFound" : kind}`;
}

function guessMime(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "ts" || ext === "tsx") return "text/typescript";
  if (ext === "js" || ext === "jsx") return "text/javascript";
  if (ext === "json") return "application/json";
  if (ext === "md") return "text/markdown";
  return "text/plain";
}

function FileIcon({ path }: { path: string }) {
  const code = /\.(tsx?|jsx?|py|go|rs|json)$/i.test(path);
  const Icon = code ? FileCode2 : FileText;
  return <Icon className="size-4 shrink-0 text-muted" aria-hidden="true" />;
}

export function WorkspacePanel({
  sessionId,
  projectId,
}: {
  sessionId: string;
  projectId?: string | null;
}) {
  const { t } = useTranslation();
  const panel = useWorkspacePanel(sessionId);
  const openPreview = useUIStore((s) => s.openPreview);
  const closePreview = useUIStore((s) => s.closePreview);
  const activeFile = usePreviewStore((s) => s.activeFile);
  const streaming = useChatStore((s) => s.bySession[sessionId]?.streaming);

  const [width, setWidth] = useState<number>(readWidth);
  const widthRef = useRef(width);
  const [dragging, setDragging] = useState(false);
  // null = otomatis (terbuka jika ada file), true/false = pilihan user.
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dismissedJobId, setDismissedJobId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const consoleRef = useRef<HTMLPreElement>(null);

  // File dibuat oleh tool saat chat berjalan: sinkronkan begitu stream selesai.
  const wasStreaming = useRef(false);
  const { refresh } = panel;
  useEffect(() => {
    if (wasStreaming.current && !streaming) void refresh();
    wasStreaming.current = Boolean(streaming);
  }, [streaming, refresh]);

  const completedOps = useChatStore((s) =>
    completedWorkspaceOps(s.bySession[sessionId]?.messages),
  );
  const seenOps = useRef(0);
  useEffect(() => {
    if (completedOps > seenOps.current) void refresh();
    seenOps.current = completedOps;
  }, [completedOps, refresh]);

  const status = panel.status;
  const jobList = useMemo(
    () =>
      Object.values(panel.jobs).sort((a, b) =>
        b.job.queuedAt.localeCompare(a.job.queuedAt),
      ),
    [panel.jobs],
  );
  const latest = jobList[0];
  const runningCount = jobList.filter((j) => !j.done).length;
  const selectedPaths = useMemo(
    () => Object.keys(selected).filter((k) => selected[k]),
    [selected],
  );

  // Pilihan checkbox untuk file yang sudah hilang tidak menumpuk.
  const filePathsKey = panel.files.map((f) => f.path).join("\n");
  useEffect(() => {
    setSelected((prev) => {
      const next = pruneByPaths(prev, filePathsKey ? filePathsKey.split("\n") : []);
      return Object.keys(next).length === Object.keys(prev).length
        ? prev
        : next;
    });
  }, [filePathsKey]);

  const outputText =
    latest?.events.map((e) => e.text).join("") || latest?.finalOutput || "";
  useEffect(() => {
    const el = consoleRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [outputText.length]);

  // Reset konfirmasi discard otomatis.
  useEffect(() => {
    if (!confirmDiscard) return;
    const id = setTimeout(() => setConfirmDiscard(false), 4000);
    return () => clearTimeout(id);
  }, [confirmDiscard]);

  if (status?.enabled === false) return null;

  const previewOpen = activeFile !== null;
  const collapsed =
    previewOpen ||
    (userCollapsed ??
      (panel.files.length === 0 &&
        !latest &&
        !panel.error &&
        !panel.filesError));

  const expand = () => {
    if (previewOpen) closePreview();
    setUserCollapsed(false);
  };

  /* ───────── actions ───────── */
  const guard = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const onOpenFile = (path: string, size: number) =>
    guard(`open-${path}`, async () => {
      const r = await panel.present(path);
      if (!r) return;
      // Sesuaikan field dengan tipe FileBlock di src/types.ts bila perlu.
      openPreview({
        type: "file",
        fileId: r.fileId,
        name: r.name,
        version: 1,
        mime: guessMime(r.name),
        size,
        preview: "text",
      });
    });

  const onExport = async () => {
    setExportError(null);
    // File terpilih yang belum pernah di-publish tidak punya id:
    // publish dulu, jangan diam-diam tidak melakukan apa-apa.
    const ids: string[] = [];
    for (const path of selectedPaths) {
      const known = panel.fileIdsByPath[path];
      if (known) {
        ids.push(known);
        continue;
      }
      const published = await panel.present(path);
      if (published) ids.push(published.fileId);
    }
    if (ids.length === 0) {
      setExportError(t("workspace.exportFailed"));
      return;
    }
    window.open(
      `${import.meta.env.VITE_API_BASE_URL || ""}/api/workspaces/${sessionId}/export.zip?ids=${ids.join(",")}`,
      "_blank",
    );
  };

  /* ───────── resize ───────── */
  const onDragStart = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = widthRef.current;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const w = clampW(startW + (startX - ev.clientX));
      widthRef.current = w;
      setWidth(w);
    };
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      try {
        localStorage.setItem(WIDTH_KEY, String(widthRef.current));
      } catch {
        /* storage penuh/diblokir: abaikan */
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onHandleKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const w = clampW(width + (e.key === "ArrowLeft" ? 16 : -16));
    widthRef.current = w;
    setWidth(w);
  };

  /* ───────── collapsed rail ───────── */
  if (collapsed) {
    return (
      <aside className="hidden w-11 shrink-0 flex-col items-center gap-3 border-l border-line bg-surface py-3 lg:flex">
        <button
          type="button"
          onClick={expand}
          title={t("workspace.expand", { defaultValue: "Buka workspace" })}
          aria-label={t("workspace.expand", { defaultValue: "Buka workspace" })}
          className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink">
          <PanelRightOpen className="size-4" />
        </button>
        <div className="relative text-muted" aria-hidden="true">
          {runningCount > 0 ? (
            <Loader2 className="size-4 animate-spin text-accent" />
          ) : (
            <FolderOpen className="size-4" />
          )}
          {panel.files.length > 0 && (
            <span className="absolute -right-2.5 -top-2 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] leading-4 text-accent-fg">
              {panel.files.length}
            </span>
          )}
        </div>
      </aside>
    );
  }

  /* ───────── loading ───────── */
  if (panel.loading && !status) {
    return (
      <aside
        style={{ width }}
        className="hidden shrink-0 items-center justify-center border-l border-line bg-surface text-sm text-muted lg:flex">
        <Loader2 className="mr-2 size-4 animate-spin" />
        {t("workspace.loading")}
      </aside>
    );
  }

  const isActive = status?.status === "active";

  return (
    <aside
      style={{ width }}
      className={cn(
        "relative hidden min-h-0 shrink-0 flex-col border-l border-line bg-surface lg:flex",
        !dragging && "transition-[width] duration-150",
      )}>
      {/* drag handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("workspace.resize", { defaultValue: "Ubah lebar panel" })}
        tabIndex={0}
        onPointerDown={onDragStart}
        onKeyDown={onHandleKey}
        className={cn(
          "absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none",
          "after:absolute after:inset-y-0 after:left-0.75 after:w-0.5 after:bg-accent after:opacity-0 after:transition-opacity",
          "hover:after:opacity-60 focus-visible:after:opacity-60",
          dragging && "after:opacity-100",
        )}
      />

      {/* header */}
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">
            {t("workspace.title")}
          </h2>
          <span
            className={cn(
              "size-2 rounded-full",
              statusDot(status?.status ?? "none"),
            )}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate text-xs text-muted">
            {t(
              statusLabelKey(status?.status ?? "none", status?.reason ?? null),
            )}
            {isActive &&
              status?.idleExpiresAt &&
              ` · ${t("workspace.expiresIn", { time: formatExpiry(status.idleExpiresAt) })}`}
          </span>
          <button
            type="button"
            onClick={() => void panel.refresh()}
            title={t("workspace.refresh", { defaultValue: "Muat ulang" })}
            aria-label={t("workspace.refresh", { defaultValue: "Muat ulang" })}
            className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink">
            <RefreshCw className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setUserCollapsed(true)}
            title={t("workspace.collapse", { defaultValue: "Ciutkan" })}
            aria-label={t("workspace.collapse", { defaultValue: "Ciutkan" })}
            className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink">
            <PanelRightClose className="size-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void guard("run-test", () => panel.run("test"))}
            disabled={panel.enqueuing.test || !isActive}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-50">
            <Play className="size-3" fill="currentColor" />
            {t("workspace.runTest")}
          </button>
          <button
            type="button"
            onClick={() =>
              void guard("run-typecheck", () => panel.run("typecheck"))
            }
            disabled={panel.enqueuing.typecheck || !isActive}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface2 disabled:opacity-50">
            <Play className="size-3" />
            {t("workspace.runTypecheck")}
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => {
              if (!confirmDiscard) return setConfirmDiscard(true);
              setConfirmDiscard(false);
              void guard("discard", () => panel.discard());
            }}
            disabled={busy !== null || !isActive}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50",
              confirmDiscard
                ? "bg-danger text-white"
                : "text-danger hover:bg-danger/10",
            )}>
            <Trash2 className="size-3.5" />
            {confirmDiscard
              ? t("workspace.discardConfirm", { defaultValue: "Yakin hapus?" })
              : t("workspace.discard")}
          </button>
        </div>
      </header>

      {panel.error && (
        <p
          role="alert"
          className="border-b border-line bg-danger/10 px-4 py-2 text-xs text-danger">
          {panel.error}
        </p>
      )}

      {(panel.filesError || panel.statusIssue) && (
        <div
          role="alert"
          className="border-b border-line bg-warning/10 px-4 py-2 text-xs text-warning">
          {panel.filesError && (
            <p>
              {t("workspace.filesLoadError")}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void panel.refresh()}>
                {t("workspace.retry")}
              </button>
            </p>
          )}
          {panel.statusIssue && (
            <p>
              {t("workspace.statusSync")}{" "}
              <button
                type="button"
                className="underline"
                onClick={panel.retryStatus}>
                {t("workspace.retry")}
              </button>
            </p>
          )}
        </div>
      )}

      {/* files */}
      <section className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h3 className="text-xs font-medium text-muted">
            {t("workspace.files", { defaultValue: "File" })}
            {panel.files.length > 0 && ` (${panel.files.length})`}
          </h3>
        </div>

        {panel.files.length === 0 && panel.filesError ? (
          <div className="flex-1" />
        ) : panel.files.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-8 pb-8 text-center">
            <FolderOpen className="size-8 text-muted/60" aria-hidden="true" />
            <p className="text-sm font-medium text-ink">
              {t("workspace.emptyTitle", { defaultValue: "Belum ada file" })}
            </p>
            <p className="text-xs leading-relaxed text-muted">
              {t("workspace.empty")}
            </p>
          </div>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {panel.files.map((f) => {
              const slash = f.path.lastIndexOf("/");
              const dir = slash >= 0 ? f.path.slice(0, slash + 1) : "";
              const base = slash >= 0 ? f.path.slice(slash + 1) : f.path;
              const fid = panel.fileIdsByPath[f.path];
              const activeFileId = (
                activeFile as { fileId?: string } | null | undefined
              )?.fileId;
              const active = fid !== undefined && activeFileId === fid;
              return (
                <li
                  key={f.path}
                  className={cn(
                    "group flex items-center gap-2 rounded-lg px-2 py-1.5",
                    active ? "bg-accent/10" : "hover:bg-surface2",
                  )}>
                  <input
                    type="checkbox"
                    checked={Boolean(selected[f.path])}
                    onChange={(e) =>
                      setSelected((s) => ({ ...s, [f.path]: e.target.checked }))
                    }
                    aria-label={t("workspace.selectFile", { name: f.path })}
                    className="size-3.5 shrink-0 accent-accent"
                  />
                  <button
                    type="button"
                    onClick={() => void onOpenFile(f.path, f.size)}
                    disabled={busy !== null}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-60">
                    <FileIcon path={f.path} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-ink">
                        {dir && <span className="text-muted">{dir}</span>}
                        {base}
                      </span>
                      <span className="block text-xs text-muted">
                        {formatBytes(f.size)}
                        <span className="ml-2 font-mono text-[10px]">
                          {f.revision.slice(0, 7)}
                        </span>
                      </span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => void onOpenFile(f.path, f.size)}
                      disabled={busy !== null}
                      title={t("workspace.present")}
                      aria-label={t("workspace.present")}
                      className="rounded-md p-1.5 text-muted hover:bg-line hover:text-ink disabled:opacity-50">
                      <ExternalLink className="size-3.5" />
                    </button>
                    {projectId && fid && (
                      <button
                        type="button"
                        onClick={() =>
                          void guard(`save-${f.path}`, () =>
                            panel.saveToProject(fid, projectId),
                          )
                        }
                        disabled={busy !== null}
                        title={t("workspace.saveToProject")}
                        aria-label={t("workspace.saveToProject")}
                        className="rounded-md p-1.5 text-muted hover:bg-line hover:text-ink disabled:opacity-50">
                        <Download className="size-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {selectedPaths.length > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2 text-xs">
            <span className="text-muted">
              {t("workspace.selected", { count: selectedPaths.length })}
            </span>
            <button
              type="button"
              onClick={() => void guard("export", onExport)}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1 font-medium hover:bg-surface2">
              <Archive className="size-3.5" />
              {t("workspace.exportZip")}
            </button>
          </div>
        )}
        {exportError && (
          <p
            role="alert"
            className="border-t border-line bg-danger/10 px-4 py-2 text-xs text-danger">
            {exportError}
          </p>
        )}
      </section>

      {/* console: hasil job terakhir, tetap tampil setelah selesai */}
      {latest && dismissedJobId !== latest.job.id && (
        <section className="flex max-h-[42%] min-h-0 shrink-0 flex-col border-t border-line bg-codebg">
          <div className="flex items-center gap-2 border-b border-line bg-codehead px-4 py-2 text-xs">
            {(() => {
              const tone = jobTone(latest);
              return tone === "ok" ? (
                <CheckCircle2 className="size-4 text-success" />
              ) : tone === "bad" ? (
                <XCircle className="size-4 text-danger" />
              ) : tone === "warn" ? (
                <Square className="size-4 text-warning" />
              ) : (
                <Loader2 className="size-4 animate-spin text-accent" />
              );
            })()}
            <span className="font-mono font-medium text-ink">
              {latest.job.profile}
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 truncate",
                jobTone(latest) === "bad" ? "text-danger" : "text-muted",
              )}>
              {t(jobStatusLabelKey(latest))}
              {latest.job.exitCode !== null && ` · exit ${latest.job.exitCode}`}
            </span>
            {latest.done &&
              isJobResultStale(latest.job.finishedAt, panel.files) && (
                <span className="shrink-0 rounded bg-warning/10 px-1.5 py-px text-[10px] font-medium text-warning">
                  {t("workspace.jobStale")}
                </span>
              )}
            {latest.done && (
              <button
                type="button"
                onClick={() => setDismissedJobId(latest.job.id)}
                title={t("workspace.closeConsole")}
                aria-label={t("workspace.closeConsole")}
                className="shrink-0 rounded-md p-1 text-muted hover:bg-surface2 hover:text-ink">
                <X className="size-3.5" />
              </button>
            )}
            {!latest.done && latest.sync?.kind !== "not_found" && (
              <button
                type="button"
                onClick={() => void panel.cancel(latest.job.id)}
                disabled={
                  latest.cancelRequested || latest.job.status === "cancelling"
                }
                className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-danger hover:bg-surface2 disabled:opacity-50">
                <Square className="size-3" fill="currentColor" />
                {t("workspace.stop")}
              </button>
            )}
          </div>
          {(latest.job.status === "cancelling" || latest.cancelRequested) && (
            <p className="px-4 pt-2 text-xs text-muted">
              {t("workspace.cancellingHint")}
            </p>
          )}
          <pre
            ref={consoleRef}
            className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap wrap-break-word px-4 py-3 font-mono text-[11px] leading-relaxed text-ink">
            {outputText ||
              (latest.done
                ? t("workspace.noOutput", { defaultValue: "(tanpa output)" })
                : t("workspace.waitingOutput", {
                    defaultValue: "Menunggu output…",
                  }))}
          </pre>
          {latest.retrying > 0 && (
            <p
              role="status"
              className="border-t border-line px-4 py-2 text-xs text-muted">
              {t("workspace.jobSync.retrying", { count: latest.retrying })}
            </p>
          )}
          {latest.sync && (
            <p
              role="alert"
              className="border-t border-line px-4 py-2 text-xs text-warning">
              {t(syncKey(latest.sync.kind))}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => void panel.retryJob(latest.job.id)}>
                {t("workspace.retry")}
              </button>
            </p>
          )}
        </section>
      )}
    </aside>
  );
}
