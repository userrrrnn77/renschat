import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, type ChatProject } from "../../lib/api";
import { useSessionsStore } from "../../store/sessionsStore";
import type { SessionItem } from "../../types";
import { Modal } from "../ui/Modal";

export function SessionProject({ session }: { session: SessionItem }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button className="ml-auto rounded-md px-2 py-1 text-sm hover:bg-surface2"
        onClick={() => setOpen(true)}>{t("projects.title")}</button>
      {open && <ProjectEditor session={session} close={close} />}
    </>
  );
}

function ProjectEditor({ session, close }: { session: SessionItem; close: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<ChatProject[]>([]);
  const [selected, setSelected] = useState(session.projectId ?? "");
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const { items: projects } = await api.projects.list(ctrl.signal);
        if (session.projectId && !projects.some((p) => p.id === session.projectId)) {
          projects.push(await api.projects.get(session.projectId, ctrl.signal));
        }
        if (ctrl.signal.aborted) return;
        setItems(projects);
        setSelected(session.projectId ?? "");
        setInstructions(projects.find((p) => p.id === session.projectId)?.instructions.join("\n") ?? "");
      } catch {
        if (!ctrl.signal.aborted) setError("projects.loadError");
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => ctrl.abort();
  }, [session.projectId, attempt]);

  async function save() {
    setSaving(true);
    setError("");
    try {
      const lines = instructions.split("\n").map((line) => line.trim()).filter(Boolean);
      let target = selected;
      if (selected === "new") {
        const project = await api.projects.create(name.trim(), lines);
        // Retain the created project if linking the session needs a retry.
        setItems((prev) => [...prev, project]);
        setSelected(project.id);
        target = project.id;
      } else if (selected) {
        const original = items.find((project) => project.id === selected);
        if (JSON.stringify(lines) !== JSON.stringify(original?.instructions)) {
          const updated = await api.projects.updateInstructions(selected, lines);
          setItems((prev) => prev.map((project) => project.id === selected ? updated : project));
        }
      }
      if (target !== (session.projectId ?? "")) {
        const updatedSession = await api.sessions.patch(session.id, { projectId: target || null });
        useSessionsStore.getState().upsert(updatedSession);
      }
      close();
    } catch {
      setError("projects.saveError");
    } finally {
      setSaving(false);
    }
  }

  const dismiss = useCallback(() => { if (!saving) close(); }, [saving, close]);
  const field = "mt-1 w-full rounded border border-line bg-bg px-2 py-1.5";
  return (
    <Modal open onClose={dismiss}>
      <form className="space-y-3 p-4 text-sm" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label className="block">{t("projects.title")}
          <select className={field} value={selected} disabled={loading || saving || error === "projects.loadError"}
            onChange={(e) => {
              setSelected(e.target.value);
              setInstructions(items.find((p) => p.id === e.target.value)?.instructions.join("\n") ?? "");
            }}>
            <option value="">{t("projects.none")}</option>
            {items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            <option value="new">{t("projects.create")}</option>
          </select>
        </label>
        {selected === "new" && <label className="block">{t("projects.name")}
          <input className={field} required maxLength={200} value={name} disabled={saving}
            onChange={(e) => setName(e.target.value)} />
        </label>}
        {selected && !loading && error !== "projects.loadError" && <label className="block">
          {t("projects.instructions")}
          <textarea className={field} rows={5} value={instructions} disabled={saving}
            onChange={(e) => setInstructions(e.target.value)} />
          <span className="text-xs text-muted">{t("projects.scope")}</span>
        </label>}
        {error && <p role="alert">{t(error)}</p>}
        {error === "projects.loadError"
          ? <button type="button" onClick={() => setAttempt((n) => n + 1)}>{t("projects.retry")}</button>
          : <button type="submit" disabled={loading || saving || (selected === "new" && !name.trim())}>
              {t(!selected && session.projectId ? "projects.detach" : "projects.save")}
            </button>}
      </form>
    </Modal>
  );
}
