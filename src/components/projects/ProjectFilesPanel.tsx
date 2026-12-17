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

/**
 * Ambang "stuck": file yang tetap `pending`/`processing` lebih lama dari
 * ini (per file, dari pertama teramati di state itu) dianggap macet.
 * UI berhenti polling file tersebut dan menampilkan pesan error yang
 * jelas. Backend tetap bisa selesai kapan saja; user yang memilih tetap
 * menunggu bisa hapus lalu upload ulang.
 */
const STUCK_TIMEOUT_MS = 90_000;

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
  // Timestamp pertama kali tiap file terlihat di state pending/processing.
  // Dihapus saat file keluar dari state tersebut.
  const [firstSeen, setFirstSeen] = useState<Record<string, number>>({});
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

  // Catat kapan tiap file pertama masuk pending/processing. Reset saat
  // keluar dari state tersebut (ready/failed). Idempoten: hanya update
  // jika ada perubahan, agar tidak memicu loop render.
  useEffect(() => {
    const now = Date.now();
    setFirstSeen((prev) => {
      const next: Record<string, number> = {};
      let changed = false;
      for (const file of files) {
        if (file.status === "pending" || file.status === "processing") {
          const seen = prev[file.id];
          next[file.id] = seen ?? now;
          if (seen === undefined) changed = true;
        }
      }
      if (!changed && Object.keys(prev).length !== Object.keys(next).length) {
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [files]);

  // Polling berhenti ketika semua file busy sudah melewati ambang stuck,
  // supaya tidak ada loop 2 detik selamanya saat backend benar-benar
  // macet (worker mati, dsb.). File yang masih dalam batas waktu tetap
  // dipoll.
  useEffect(() => {
    const now = Date.now();
    const stillUseful = files.some((file) => {
      if (file.status !== "pending" && file.status !== "processing") {
        return false;
      }
      const seen = firstSeen[file.id];
      if (seen === undefined) return true; // baru muncul, belum dinilai
      return now - seen < STUCK_TIMEOUT_MS;
    });
    if (!stillUseful) return;
    const timer = setTimeout(() => {
      void loadFiles().catch(() => {});
    }, 2000);
    return () => clearTimeout(timer);
  }, [files, firstSeen, loadFiles]);

  // Status "failed" untuk orkestrasi parent (mis. tombol simpan nonaktif)
  // mencakup file macet — user harus tahu ada yang salah, bukan spinner
  // tanpa akhir. "busy" padam ketika semua file busy sudah macet.
  useEffect(() => {
    const now = Date.now();
    const isStuck = (file: ProjectFileMeta): boolean => {
      if (file.status !== "pending" && file.status !== "processing") {
        return false;
      }
      const seen = firstSeen[file.id];
      return seen !== undefined && now - seen >= STUCK_TIMEOUT_MS;
    };
    const busy =
      uploads.some(
        (upload) =>
          upload.state !== "ready" &&
          upload.state !== "failed" &&
          upload.state !== "rejected",
      ) ||
      files.some(
        (file) =>
          (file.status === "pending" || file.status === "processing") &&
          !isStuck(file),
      );
    const failed =
      uploads.some((upload) => upload.state === "failed") ||
      files.some((file) => file.status === "failed" || isStuck(file));
    onStatusChange?.({ busy, failed });
  }, [files, uploads, firstSeen, onStatusChange]);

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

  function isFileStuck(file: ProjectFileMeta): boolean {
    if (file.status !== "pending" && file.status !== "processing") {
      return false;
    }
    const seen = firstSeen[file.id];
    return seen !== undefined && Date.now() - seen > STUCK_TIMEOUT_MS;
  }

  function fileStatus(file: ProjectFileMeta) {
    if (file.status === "ready") {
      return file.contextReadable === false
        ? t("projects.files.savedOnly")
        : t("projects.files.status.ready");
    }
    if (file.status === "processing" || file.status === "pending") {
      if (isFileStuck(file)) {
        return t("projects.files.status.stuck", {
          defaultValue: "Macet (>90s)",
        });
      }
      return file.status === "processing"
        ? t("projects.files.status.processing")
        : t("projects.files.status.pending");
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
                {isFileStuck(file) && (
                  <p className="text-xs text-danger">
                    {t("projects.files.stuckHint", {
                      defaultValue:
                        "The file has been stuck for more than 90 seconds. Try deleting it and then re-uploading.",
                    })}
                  </p>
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
