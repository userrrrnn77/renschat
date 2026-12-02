import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, Plus } from "lucide-react";
import { api, type ChatProject } from "../../lib/api";
import { useSessionsStore } from "../../store/sessionsStore";
import type { SessionItem } from "../../types";
import { Skeleton } from "../ui/Skeleton";
import { cn } from "../../lib/cn";

type PanelView = "list" | "editor";

export function ProjectPanel({
  session,
  onClose,
}: {
  session?: SessionItem;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<ChatProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<PanelView>("list");
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const { items: projects } = await api.projects.list(ctrl.signal);
        if (
          session?.projectId &&
          !projects.some((p) => p.id === session.projectId)
        ) {
          projects.push(await api.projects.get(session.projectId, ctrl.signal));
        }
        if (ctrl.signal.aborted) return;
        setItems(projects);
      } catch {
        if (!ctrl.signal.aborted) setError("projects.loadError");
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => ctrl.abort();
  }, [session?.projectId, attempt]);

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    if (view === "editor") {
      setView("list");
      setSaveError("");
    } else {
      onClose();
    }
  };

  const openProject = (project: ChatProject) => {
    setSelected(project.id);
    setName(project.name);
    setInstructions(project.instructions.join("\n"));
    setSaveError("");
    setView("editor");
  };

  const openCreate = () => {
    setSelected("new");
    setName("");
    setInstructions("");
    setSaveError("");
    setView("editor");
  };

  const openDetach = () => {
    setSelected("");
    setName("");
    setInstructions("");
    setSaveError("");
    setView("editor");
  };

  async function save() {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      const lines = instructions
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      let target = selected;

      if (selected === "new") {
        if (!name.trim()) return;
        const project = await api.projects.create(name.trim(), lines);
        setItems((prev) => [...prev, project]);
        setSelected(project.id);
        target = project.id;
      } else if (selected) {
        const original = items.find((project) => project.id === selected);
        if (JSON.stringify(lines) !== JSON.stringify(original?.instructions)) {
          const updated = await api.projects.updateInstructions(
            selected,
            lines,
          );
          setItems((prev) =>
            prev.map((project) =>
              project.id === selected ? updated : project,
            ),
          );
        }
      }

      if (session && target !== (session.projectId ?? "")) {
        const updatedSession = await api.sessions.patch(session.id, {
          projectId: target || null,
        });
        useSessionsStore.getState().upsert(updatedSession);
      }
      onClose();
    } catch {
      setSaveError("projects.saveError");
    } finally {
      setSaving(false);
    }
  }

  const saveDisabled =
    saving ||
    (selected === "new" && !name.trim()) ||
    (selected === "" && !session?.projectId);

  const saveLabel = saving
    ? t("common.loading")
    : session && !selected && session.projectId
      ? t("projects.detach")
      : session
        ? t("projects.save")
        : t("projects.saveInstructions");

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="region"
      aria-label={t("projects.title")}
      onKeyDown={handleKeyDown}
      className="rounded-xl border border-line bg-surface p-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent">
      {view === "list" ? (
        <div className="space-y-1">
          {loading && (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          )}

          {!loading && error && (
            <div className="space-y-2">
              <p role="alert" className="text-danger">
                {t(error)}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((n) => n + 1)}
                className="rounded-md px-2 py-1 text-sm hover:bg-surface2">
                {t("projects.retry")}
              </button>
            </div>
          )}

          {!loading && !error && (
            <>
              {items.length === 0 && (
                <p className="px-2 py-2 text-muted">{t("projects.empty")}</p>
              )}

              {items.map((project) => {
                const active = session?.projectId === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => openProject(project)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface2",
                      active
                        ? "bg-surface2 font-medium text-ink"
                        : "text-muted hover:text-ink",
                    )}>
                    <span className="min-w-0 flex-1 truncate">
                      {project.name}
                    </span>
                    {active && (
                      <Check
                        className="size-4 shrink-0 text-accent"
                        aria-label={t("projects.active")}
                      />
                    )}
                  </button>
                );
              })}

              {session?.projectId && (
                <button
                  type="button"
                  onClick={openDetach}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-muted transition-colors hover:bg-surface2 hover:text-ink">
                  {t("projects.none")}
                </button>
              )}

              <button
                type="button"
                onClick={openCreate}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-muted transition-colors hover:bg-surface2 hover:text-ink">
                <Plus className="size-4 shrink-0" />
                {t("projects.create")}
              </button>
            </>
          )}
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}>
          <button
            type="button"
            onClick={() => {
              setView("list");
              setSaveError("");
            }}
            disabled={saving}
            className="flex items-center gap-1 text-muted hover:text-ink disabled:opacity-50">
            <ArrowLeft className="size-4" />
            {t("projects.back")}
          </button>

          {selected === "new" && (
            <label className="block">
              <span>{t("projects.name")}</span>
              <input
                autoFocus
                required
                maxLength={200}
                value={name}
                disabled={saving}
                onChange={(event) => setName(event.target.value)}
                className="mt-1 w-full rounded border border-line bg-bg px-2 py-1.5 text-ink"
              />
            </label>
          )}

          {(selected === "new" || selected) && (
            <label className="block">
              <span>{t("projects.instructions")}</span>
              <textarea
                rows={5}
                value={instructions}
                disabled={saving}
                onChange={(event) => setInstructions(event.target.value)}
                className="mt-1 w-full rounded border border-line bg-bg px-2 py-1.5 text-ink"
              />
              <span className="text-xs text-muted">{t("projects.scope")}</span>
            </label>
          )}

          {selected === "" && (
            <p className="text-muted">{t("projects.detachDesc")}</p>
          )}

          {!session && (
            <p className="text-xs text-muted">
              {t("projects.linkAfterSession")}
            </p>
          )}

          {saveError && (
            <p role="alert" className="text-danger">
              {t(saveError)}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setView("list");
                setSaveError("");
              }}
              disabled={saving}
              className="rounded-md px-2 py-1 hover:bg-surface2 disabled:opacity-50">
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              disabled={saveDisabled}
              className="rounded-md bg-accent px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50">
              {saveLabel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
