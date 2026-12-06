import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText, Loader2, Trash2, Upload } from "lucide-react";
import { api, type ProjectFileMeta } from "../../lib/api";
import {
  resolveMime,
  uploadProjectFile,
  type UploadState,
} from "../../lib/upload";
import { formatBytes } from "../../lib/files";
import { cn } from "../../lib/cn";

type LocalUploadState = UploadState | "rejected";

interface LocalUpload {
  localId: string;
  name: string;
  size: number;
  progress: number;
  state: LocalUploadState;
  error?: string;
}

export function ProjectFilesPanel({
  projectId,
  onStatusChange,
}: {
  projectId: string;
  onStatusChange?: (status: { busy: boolean; failed: boolean }) => void;
}) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<ProjectFileMeta[]>([]);
  const [uploads, setUploads] = useState<LocalUpload[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<Record<string, boolean>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const projectRef = useRef(projectId);

  const loadFiles = useCallback(
    async (signal?: AbortSignal) => {
      const data = await api.projects.files.list(projectId, signal);
      if (projectRef.current !== projectId) return;
      setFiles(data.items);
    },
    [projectId],
  );

  useEffect(() => {
    projectRef.current = projectId;
    const ctrl = new AbortController();
    setFiles([]);
    setUploads([]);
    setError("");
    setLoading(true);
    loadFiles(ctrl.signal)
      .catch(() => {
        if (!ctrl.signal.aborted) setError("projects.files.loadError");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [projectId, loadFiles]);

  useEffect(() => {
    const needsPoll = files.some(
      (file) => file.status === "pending" || file.status === "processing",
    );
    if (!needsPoll) return;
    const timer = setTimeout(() => {
      void loadFiles().catch(() => {});
    }, 2000);
    return () => clearTimeout(timer);
  }, [files, loadFiles]);

  useEffect(() => {
    const busy =
      uploads.some(
        (upload) =>
          upload.state !== "ready" &&
          upload.state !== "failed" &&
          upload.state !== "rejected",
      ) ||
      files.some(
        (file) => file.status === "pending" || file.status === "processing",
      );
    const failed =
      uploads.some((upload) => upload.state === "failed") ||
      files.some((file) => file.status === "failed");
    onStatusChange?.({ busy, failed });
  }, [files, uploads, onStatusChange]);

  async function startUpload(
    targetProjectId: string,
    file: File,
    localId: string,
  ) {
    try {
      await uploadProjectFile(targetProjectId, file, (state, progress, err) => {
        if (projectRef.current !== targetProjectId) return;
        setUploads((prev) =>
          prev.map((upload) =>
            upload.localId === localId
              ? { ...upload, state, progress, error: err }
              : upload,
          ),
        );
      });
      if (projectRef.current !== targetProjectId) return;
      try {
        await loadFiles();
      } catch {
        return;
      }
      if (projectRef.current !== targetProjectId) return;
      setUploads((prev) => prev.filter((upload) => upload.localId !== localId));
    } catch {
      // uploadProjectFile already reports the per-file failure.
    }
  }

  function processFiles(picked: File[]) {
    if (picked.length === 0) return;
    setError("");
    for (const file of picked) {
      const mime = resolveMime(file);
      const localId = crypto.randomUUID();
      if (mime.startsWith("image/") || mime.startsWith("video/")) {
        setUploads((prev) => [
          ...prev,
          {
            localId,
            name: file.name,
            size: file.size,
            progress: 0,
            state: "rejected",
            error: t(
              mime.startsWith("image/")
                ? "projects.files.rejectImage"
                : "projects.files.rejectVideo",
            ),
          },
        ]);
        continue;
      }
      setUploads((prev) => [
        ...prev,
        {
          localId,
          name: file.name,
          size: file.size,
          progress: 0,
          state: "queued",
        },
      ]);
      void startUpload(projectId, file, localId);
    }
  }

  async function handleDelete(fileId: string) {
    setDeleting((prev) => ({ ...prev, [fileId]: true }));
    setError("");
    try {
      await api.files.delete(fileId);
      if (projectRef.current === projectId) {
        setFiles((prev) => prev.filter((file) => file.id !== fileId));
      }
    } catch {
      if (projectRef.current === projectId) {
        setError("projects.files.deleteError");
      }
    } finally {
      if (projectRef.current === projectId) {
        setDeleting((prev) => {
          const next = { ...prev };
          delete next[fileId];
          return next;
        });
      }
    }
  }

  function removeLocal(localId: string) {
    setUploads((prev) => prev.filter((upload) => upload.localId !== localId));
  }

  function fileStatus(file: ProjectFileMeta) {
    if (file.status === "ready") {
      return file.contextReadable === false
        ? t("projects.files.savedOnly")
        : t("projects.files.status.ready");
    }
    if (file.status === "processing") {
      return t("projects.files.status.processing");
    }
    if (file.status === "pending") {
      return t("projects.files.status.pending");
    }
    return t("projects.files.status.failed");
  }

  function localStatus(upload: LocalUpload) {
    if (upload.state === "rejected") return upload.error;
    if (upload.state === "failed") {
      return upload.error || t("projects.files.uploadError");
    }
    if (upload.state === "ready") return t("projects.files.status.ready");
    if (upload.state === "processing") {
      return t("projects.files.status.processing");
    }
    if (upload.state === "queued" || upload.state === "presigning") {
      return t("projects.files.status.pending");
    }
    return `${upload.progress}%`;
  }

  const transferStates: LocalUploadState[] = [
    "queued",
    "presigning",
    "uploading",
    "completing",
  ];

  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-medium text-ink">
          {t("projects.files.title")}
        </h3>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-sm text-ink hover:bg-surface">
          <Upload className="size-4" aria-hidden="true" />
          {t("projects.files.picker")}
        </button>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files) processFiles(Array.from(event.target.files));
          event.target.value = "";
        }}
      />
      <div
        onDragEnter={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onDragLeave={(event) => {
          event.stopPropagation();
          setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragging(false);
          processFiles(Array.from(event.dataTransfer.files));
        }}
        className={cn(
          "rounded-lg border border-dashed p-3 text-sm",
          dragging
            ? "border-accent bg-accent/10 text-ink"
            : "border-line text-muted",
        )}>
        <p>{t("projects.files.drop")}</p>
        <p className="text-xs">{t("projects.files.dropHint")}</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
      {loading && files.length === 0 ? (
        <p className="text-sm text-muted">{t("common.loading")}</p>
      ) : files.length === 0 && uploads.length === 0 ? (
        <p className="text-sm text-muted">{t("projects.files.empty")}</p>
      ) : (
        <ul className="space-y-1">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2">
              <FileText
                className="size-4 shrink-0 text-muted"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{file.name}</p>
                <p className="text-xs text-muted">
                  {formatBytes(file.size)} · {fileStatus(file)}
                </p>
                {file.status === "failed" && file.error && (
                  <p className="text-xs text-danger">{file.error}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleDelete(file.id)}
                disabled={deleting[file.id]}
                aria-label={t("projects.files.delete")}
                className="rounded p-1 text-muted hover:bg-surface2 hover:text-danger disabled:opacity-50">
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
          {uploads.map((upload) => (
            <li
              key={upload.localId}
              className="flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2">
              {upload.state === "processing" ? (
                <Loader2
                  className="size-4 shrink-0 animate-spin text-muted"
                  aria-hidden="true"
                />
              ) : (
                <FileText
                  className="size-4 shrink-0 text-muted"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{upload.name}</p>
                <p
                  className={cn(
                    "text-xs",
                    upload.state === "failed" || upload.state === "rejected"
                      ? "text-danger"
                      : "text-muted",
                  )}>
                  {formatBytes(upload.size)} · {localStatus(upload)}
                </p>
                {transferStates.includes(upload.state) && (
                  <div className="mt-1 h-1 rounded bg-line">
                    <div
                      className="h-1 rounded bg-accent"
                      style={{ width: `${upload.progress}%` }}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => removeLocal(upload.localId)}
                aria-label={t("common.cancel")}
                className="rounded p-1 text-muted hover:bg-surface2 hover:text-danger">
                <Trash2 className="size-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
