import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  FileText,
  Folder,
  FolderKanban,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Modal } from "../ui/Modal";
import { api, type ChatProject } from "../../lib/api";
import type { SessionItem } from "../../types";
import { Skeleton } from "../ui/Skeleton";
import { SessionProject } from "./SessionProject";
import { useDeleteProject } from "../../hooks/useDeleteProject";
import { cn } from "../../lib/cn";

type View =
  | { kind: "list" }
  | { kind: "create" }
  | { kind: "workspace"; projectId: string };

function formatCreatedAt(
  iso: string | undefined,
  formatter: Intl.DateTimeFormat,
): { iso: string; label: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return { iso, label: formatter.format(date) };
}

export function ProjectModal({
  open,
  onClose,
  session,
  onSelectSession,
}: {
  open: boolean;
  onClose: () => void;
  session?: SessionItem;
  onSelectSession: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [view, setView] = useState<View>({ kind: "list" });
  const [projects, setProjects] = useState<ChatProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const locale = i18n.language === "id" ? "id-ID" : "en-US";
  const dateFormatter = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [locale],
  );

  const {
    request: requestDelete,
    retry: retryDelete,
    pending: deletePending,
    failedProject: deleteFailedProject,
  } = useDeleteProject((projectId) => {
    setProjects((prev) => prev.filter((p) => p.id !== projectId));
    setView((current) =>
      current.kind === "workspace" && current.projectId === projectId
        ? { kind: "list" }
        : current,
    );
  });

  useEffect(() => {
    if (open) return;
    setView({ kind: "list" });
    setNewName("");
    setCreateError("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    api.projects
      .list(ctrl.signal)
      .then(({ items }) => {
        if (ctrl.signal.aborted) return;
        setProjects(items);
        setLoading(false);
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setError("projects.loadError");
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [open, reloadKey]);

  async function handleCreate() {
    if (creating || !newName.trim()) return;
    setCreating(true);
    setCreateError("");
    try {
      const project = await api.projects.create(newName.trim(), []);
      setProjects((prev) => [...prev, project]);
      setNewName("");
      setView({ kind: "workspace", projectId: project.id });
    } catch {
      setCreateError("projects.saveError");
    } finally {
      setCreating(false);
    }
  }

  function handleBack() {
    if (view.kind === "list") {
      onClose();
      return;
    }
    setView({ kind: "list" });
  }

  const isWorkspace = view.kind === "workspace";
  const isCreate = view.kind === "create";
  const isList = view.kind === "list";
  const workspaceProject =
    view.kind === "workspace"
      ? projects.find((p) => p.id === view.projectId)
      : undefined;

  const title = isWorkspace
    ? workspaceProject?.name ?? t("projects.title")
    : isCreate
      ? t("projects.create")
      : t("projects.title");

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={t("projects.title")}
      panelMaxWidth={isWorkspace ? "76rem" : "52rem"}
      className={cn(
        isWorkspace
          ? "p-3 sm:p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto"
          : "p-6",
      )}>
      <div className="space-y-4">
        <header className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleBack}
            aria-label={t("projects.back")}
            className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden="true" />
          </button>
          {!isList && (
            <FolderKanban className="size-5 text-accent" aria-hidden="true" />
          )}
          <h2 className="min-w-0 flex-1 truncate font-serif text-lg font-semibold text-ink">
            {title}
          </h2>
          {isList ? (
            <button
              type="button"
              onClick={() => setView({ kind: "create" })}
              className="flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
              <Plus className="size-4" aria-hidden="true" />
              {t("projects.newProject")}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="rounded-lg p-1.5 text-muted hover:bg-surface2 hover:text-ink">
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </header>

        {isList && (
          <div className="space-y-3">
            <div>
              <h3 className="mb-1 text-xs font-medium text-muted">
                {t("projects.continue")}
              </h3>
              {loading && (
                <div className="space-y-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              )}
              {!loading && error && (
                <div className="space-y-2">
                  <p role="alert" className="text-sm text-danger">
                    {t(error)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReloadKey((n) => n + 1)}
                    className="rounded-lg px-2 py-1 text-sm hover:bg-surface2">
                    {t("projects.retry")}
                  </button>
                </div>
              )}
              {!loading && !error && projects.length === 0 && (
                <EmptyProjects />
              )}
              {!loading && !error && projects.length > 0 && (
                <ul className="space-y-1">
                  {projects.map((project) => {
                    const active = session?.projectId === project.id;
                    const created = formatCreatedAt(
                      project.createdAt,
                      dateFormatter,
                    );
                    return (
                      <li
                        key={project.id}
                        className={cn(
                          "flex items-stretch gap-1 rounded-lg transition-colors hover:bg-surface2",
                          active && "bg-surface2",
                        )}>
                        <button
                          type="button"
                          onClick={() =>
                            setView({
                              kind: "workspace",
                              projectId: project.id,
                            })
                          }
                          className={cn(
                            "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm",
                            active ? "font-medium text-ink" : "text-muted",
                          )}>
                          <Folder
                            className="size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate">{project.name}</span>
                            {created && (
                              <time
                                dateTime={created.iso}
                                className="truncate text-xs text-muted">
                                {t("projects.createdAt", {
                                  date: created.label,
                                })}
                              </time>
                            )}
                          </span>
                          {active && (
                            <span className="shrink-0 text-xs text-accent">
                              {t("projects.active")}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void requestDelete(project)}
                          disabled={deletePending}
                          aria-label={t("projects.deleteProject.aria", {
                            name: project.name,
                          })}
                          className="grid shrink-0 place-items-center rounded-lg px-2 text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-50">
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {deleteFailedProject && (
                <div
                  role="alert"
                  className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger/40 bg-danger/5 px-3 py-2 text-sm text-danger">
                  <span>
                    {t("projects.deleteProject.error", {
                      name: deleteFailedProject.name,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => void retryDelete()}
                    disabled={deletePending}
                    className="rounded-lg border border-danger/40 px-2 py-1 text-xs font-medium hover:bg-danger/10 disabled:opacity-50">
                    {t("projects.retry")}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {isCreate && (
          <div className="space-y-2 rounded-xl border border-line bg-surface2 p-3">
            <label className="block text-sm">
              <span className="font-medium text-ink">
                {t("projects.name")}
              </span>
              <input
                autoFocus
                type="text"
                maxLength={200}
                value={newName}
                disabled={creating}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleCreate();
                  }
                }}
                className="mt-1 w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-ink"
              />
            </label>
            {createError && (
              <p role="alert" className="text-sm text-danger">
                {t(createError)}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setView({ kind: "list" });
                  setNewName("");
                  setCreateError("");
                }}
                className="rounded-lg px-2 py-1 text-sm hover:bg-surface disabled:opacity-50">
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={creating || !newName.trim()}
                onClick={() => void handleCreate()}
                className="rounded-lg bg-accent px-3 py-1 text-sm font-medium text-white disabled:opacity-50">
                {creating ? t("common.loading") : t("projects.create")}
              </button>
            </div>
          </div>
        )}

        {isWorkspace && workspaceProject && (
          <SessionProject
            key={workspaceProject.id}
            project={workspaceProject}
            session={session}
            onProjectUpdated={(updated) => {
              setProjects((prev) =>
                prev.map((p) => (p.id === updated.id ? updated : p)),
              );
            }}
            onSelectSession={onSelectSession}
            onProjectDeleted={(projectId) => {
              setProjects((prev) => prev.filter((p) => p.id !== projectId));
              setView({ kind: "list" });
            }}
          />
        )}
      </div>
    </Modal>
  );
}

function EmptyProjects() {
  const { t } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  return (
    <motion.div
      initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        shouldReduceMotion
          ? { duration: 0 }
          : { duration: 0.2, ease: "easeOut" }
      }
      className="flex flex-col items-center justify-center gap-3 rounded-xl border border-line bg-surface2 px-4 py-10 text-center">
      <div className="relative size-16" aria-hidden="true">
        <FolderOpen className="absolute inset-0 size-16 text-muted/40" />
        <FileText className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-accent" />
      </div>
      <div className="space-y-1">
        <p className="text-sm font-medium text-ink">
          {t("projects.emptyTitle")}
        </p>
        <p className="text-sm text-muted">{t("projects.emptyBody")}</p>
      </div>
    </motion.div>
  );
}
