import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Pencil, Save, Trash2 } from "lucide-react";
import { api, type ChatProject } from "../../lib/api";
import { useSessionsStore } from "../../store/sessionsStore";
import type { SessionItem } from "../../types";
import { Skeleton } from "../ui/Skeleton";
import { cn } from "../../lib/cn";
import { ProjectFilesPanel } from "../projects/ProjectFilesPanel";
import { ProjectPromptComposer } from "../projects/ProjectPromptComposer";
import {
  ProjectFilesUploadProvider,
  useProjectFilesUpload,
} from "../projects/ProjectFilesUploadContext";
import { useDeleteProject } from "../../hooks/useDeleteProject";

type SessionProjectProps = {
  project: ChatProject;
  session?: SessionItem;
  onProjectUpdated: (project: ChatProject) => void;
  onSelectSession: (sessionId: string) => void;
  onProjectDeleted?: (projectId: string) => void;
};

export function SessionProject(props: SessionProjectProps) {
  return (
    <ProjectFilesUploadProvider>
      <SessionProjectInner {...props} />
    </ProjectFilesUploadProvider>
  );
}

function SessionProjectInner({
  project,
  session,
  onProjectUpdated,
  onSelectSession,
  onProjectDeleted,
}: SessionProjectProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === "id" ? "id-ID" : "en-US";
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    [locale],
  );

  const [name, setName] = useState(project.name);
  const [instructions, setInstructions] = useState(
    project.instructions.join("\n"),
  );
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedFlash, setSavedFlash] = useState(false);
  const saveFlashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState("");
  const [sessionsReloadKey, setSessionsReloadKey] = useState(0);

  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [filesBusy, setFilesBusy] = useState(false);
  const [filesFailed, setFilesFailed] = useState(false);

  const {
    request: requestDelete,
    retry: retryDelete,
    pending: deletePending,
    failedProject: deleteFailedProject,
  } = useDeleteProject((projectId) => {
    onProjectDeleted?.(projectId);
  });

  const { upload } = useProjectFilesUpload();
  const [dragActive, setDragActive] = useState(false);
  const dragCounter = useRef(0);

  useEffect(() => {
    setDragActive(false);
    dragCounter.current = 0;
  }, [project.id]);

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounter.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setDragActive(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    dragCounter.current = 0;
    setDragActive(false);

    // Tangkap projectId secara sinkron sebelum upload async.
    const targetProjectId = project.id;
    const files = Array.from(event.dataTransfer.files);
    if (files.length === 0) return;
    void upload(files, targetProjectId);
  };

  const handleFilesStatus = useCallback(
    (status: { busy: boolean; failed: boolean }) => {
      setFilesBusy(status.busy);
      setFilesFailed(status.failed);
    },
    [],
  );

  useEffect(() => {
    setName(project.name);
    setInstructions(project.instructions.join("\n"));
  }, [project.id, project.name, project.instructions]);

  useEffect(() => {
    return () => {
      if (saveFlashTimer.current) clearTimeout(saveFlashTimer.current);
    };
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    setSessionsLoading(true);
    setSessionsError("");
    setSessions([]);
    setNextCursor(null);
    api.projects
      .sessions(project.id, { limit: 20 }, ctrl.signal)
      .then((data) => {
        if (ctrl.signal.aborted) return;
        setSessions(data.items);
        setNextCursor(data.nextCursor);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setSessionsError("projects.sessionsError");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setSessionsLoading(false);
      });
    return () => ctrl.abort();
  }, [project.id, sessionsReloadKey]);

  async function loadMoreSessions() {
    if (!nextCursor || sessionsLoading) return;
    const ctrl = new AbortController();
    setSessionsLoading(true);
    try {
      const data = await api.projects.sessions(
        project.id,
        { limit: 20, cursor: nextCursor },
        ctrl.signal,
      );
      setSessions((prev) => [...prev, ...data.items]);
      setNextCursor(data.nextCursor);
    } catch {
      setSessionsError("projects.sessionsError");
    } finally {
      setSessionsLoading(false);
    }
  }

  async function saveSettings(): Promise<ChatProject | null> {
    if (saving) return null;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSaveError("projects.nameRequired");
      return null;
    }
    const lines = instructions
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const dirty =
      trimmedName !== project.name ||
      lines.join("\n") !== project.instructions.join("\n");
    if (!dirty) {
      setEditing(false);
      return project;
    }

    setSaving(true);
    setSaveError("");
    try {
      const updated = await api.projects.update(project.id, {
        name: trimmedName,
        instructions: lines,
      });
      onProjectUpdated(updated);
      setEditing(false);
      setSavedFlash(true);
      if (saveFlashTimer.current) clearTimeout(saveFlashTimer.current);
      saveFlashTimer.current = setTimeout(() => setSavedFlash(false), 1500);
      return updated;
    } catch {
      setSaveError("projects.saveError");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    await saveSettings();
  }

  function beginEdit() {
    setName(project.name);
    setInstructions(project.instructions.join("\n"));
    setSaveError("");
    setEditing(true);
  }

  function cancelEdit() {
    setName(project.name);
    setInstructions(project.instructions.join("\n"));
    setSaveError("");
    setEditing(false);
  }

  const isLinked = session?.projectId === project.id;
  const canLink = !!session;

  async function handleLinkToggle() {
    if (!session || linkBusy) return;
    setLinkBusy(true);
    setLinkError("");
    try {
      const updated = await api.sessions.patch(session.id, {
        projectId: isLinked ? null : project.id,
      } as Partial<SessionItem>);
      useSessionsStore.getState().upsert(updated);
    } catch {
      setLinkError("projects.linkError");
    } finally {
      setLinkBusy(false);
    }
  }

  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-col gap-3 sm:gap-4 rounded-xl transition-shadow",
        dragActive && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
      )}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}>
      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed border-accent bg-accent/10">
          <p className="rounded-lg bg-surface px-4 py-2 text-sm font-medium text-ink shadow">
            {t("projects.files.dropOverlay", { name: project.name })}
          </p>
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-3 sm:gap-4 md:grid md:grid-cols-3 md:items-start">
        {/* Kolom utama (kiri di desktop, urutan 1 di mobile): composer + sesi */}
        <div className="flex min-w-0 flex-col gap-3 md:col-span-2">
          <ProjectPromptComposer
            project={project}
            filesBusy={filesBusy}
            filesFailed={filesFailed}
            onBeforeSend={saveSettings}
          />

          <section className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
            <h3 className="text-sm font-medium text-ink">
              {t("projects.sessionHistory")}
            </h3>

            {sessionsLoading && sessions.length === 0 && (
              <div className="space-y-2">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-9 w-full" />
              </div>
            )}

            {sessionsError && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-danger">
                  {t(sessionsError)}
                </p>
                <button
                  type="button"
                  onClick={() => setSessionsReloadKey((n) => n + 1)}
                  className="rounded-lg px-2 py-1 text-sm hover:bg-surface2">
                  {t("projects.retry")}
                </button>
              </div>
            )}

            {!sessionsError && !sessionsLoading && sessions.length === 0 && (
              <p className="rounded-lg border border-line bg-surface2 px-3 py-3 text-sm text-muted">
                {t("projects.sessionsEmpty")}
              </p>
            )}

            {!sessionsError && sessions.length > 0 && (
              <ul className="space-y-1">
                {sessions.map((s) => {
                  const active = session?.id === s.id;
                  const last = s.lastMessageAt
                    ? dateFormatter.format(new Date(s.lastMessageAt))
                    : null;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className={cn(
                          "flex w-full min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-surface2",
                          active
                            ? "bg-surface2 font-medium text-ink"
                            : "text-muted hover:text-ink",
                        )}>
                        <span className="min-w-0 flex-1 truncate">
                          {s.title}
                        </span>
                        {last && (
                          <span className="shrink-0 text-xs text-muted">
                            {last}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {nextCursor && !sessionsLoading && (
              <button
                type="button"
                onClick={() => void loadMoreSessions()}
                className="w-full rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:bg-surface2">
                {t("projects.loadMore")}
              </button>
            )}

            {sessionsLoading && sessions.length > 0 && (
              <p className="text-center text-xs text-muted">
                {t("common.loading")}
              </p>
            )}
          </section>
        </div>

        {/* Kolom konteks (kanan di desktop, urutan 2 di mobile): setting + file */}
        <div className="flex min-w-0 flex-col gap-3 md:col-span-1">
          <section className="min-w-0 space-y-2 rounded-xl border border-line bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-ink">
                {t("projects.settingsTitle")}
              </h3>
              {!editing && (
                <button
                  type="button"
                  onClick={beginEdit}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted hover:bg-surface2 hover:text-ink">
                  <Pencil className="size-3.5" aria-hidden="true" />
                  {t("projects.editSettings")}
                </button>
              )}
            </div>

            {editing ? (
              <div className="space-y-2">
                <label className="block text-sm">
                  <span className="font-medium text-ink">
                    {t("projects.name")}
                  </span>
                  <input
                    type="text"
                    maxLength={200}
                    value={name}
                    disabled={saving}
                    onChange={(event) => setName(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-ink"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-ink">
                    {t("projects.instructions")}
                  </span>
                  <textarea
                    rows={6}
                    value={instructions}
                    disabled={saving}
                    onChange={(event) => setInstructions(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-ink resize-none"
                  />
                  <span className="text-xs text-muted">
                    {t("projects.scope")}
                  </span>
                </label>

                {saveError && (
                  <p role="alert" className="text-sm text-danger">
                    {t(saveError)}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={saving || !name.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
                    <Save className="size-4" aria-hidden="true" />
                    {saving ? t("common.loading") : t("projects.save")}
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    disabled={saving}
                    className="rounded-lg px-2 py-1 text-sm hover:bg-surface2 disabled:opacity-50">
                    {t("common.cancel")}
                  </button>
                  {savedFlash && (
                    <span className="flex items-center gap-1 text-xs text-accent">
                      <Check className="size-3" aria-hidden="true" />
                      {t("projects.saved")}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="min-w-0 space-y-1.5">
                <p className="wrap-break-word text-sm font-medium text-ink">
                  {project.name}
                </p>
                {project.instructions.length > 0 ? (
                  <ul className="space-y-0.5 text-sm text-muted">
                    {project.instructions.map((line, idx) => (
                      <li key={idx} className="wrap-break-word">
                        {line}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">
                    {t("projects.noInstructions")}
                  </p>
                )}
              </div>
            )}

            <div className="border-t border-line pt-2">
              <button
                type="button"
                onClick={() => void requestDelete(project)}
                disabled={deletePending}
                className="flex items-center gap-1.5 rounded-lg border border-danger/50 px-2 py-1 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50">
                <Trash2 className="size-3.5" aria-hidden="true" />
                {deletePending
                  ? t("projects.deleteProject.deleting")
                  : t("projects.deleteProject.action")}
              </button>
              {deleteFailedProject && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/5 px-2 py-1.5 text-xs text-danger">
                  <span>
                    {t("projects.deleteProject.error", {
                      name: deleteFailedProject.name,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => void retryDelete()}
                    disabled={deletePending}
                    className="rounded border border-danger/40 px-2 py-0.5 text-xs font-medium hover:bg-danger/10 disabled:opacity-50">
                    {t("projects.retry")}
                  </button>
                </div>
              )}
            </div>
          </section>

          <div className="min-w-0 overflow-hidden">
            <ProjectFilesPanel
              projectId={project.id}
              onStatusChange={handleFilesStatus}
            />
          </div>

          {canLink && (
            <section className="min-w-0 rounded-xl border border-line bg-surface p-3 text-sm">
              <p className="mb-2 wrap-break-word text-xs text-muted">
                {isLinked
                  ? t("projects.linkedDesc")
                  : t("projects.notLinkedDesc")}
              </p>
              {linkError && (
                <p role="alert" className="mb-2 text-sm text-danger">
                  {t(linkError)}
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleLinkToggle()}
                disabled={linkBusy}
                className="rounded-lg border border-line px-3 py-1 text-sm font-medium text-ink hover:bg-surface2 disabled:opacity-50">
                {isLinked ? t("projects.unlinkChat") : t("projects.linkChat")}
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
