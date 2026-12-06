import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Play } from "lucide-react";
import { api, type ChatProject } from "../../lib/api";
import { useSessionsStore } from "../../store/sessionsStore";
import { useChatStore } from "../../store/chatStore";
import { useComposerStore } from "../../store/composerStore";

export function ProjectPromptComposer({
  project,
  filesBusy,
  filesFailed,
  onBeforeSend,
}: {
  project: ChatProject;
  filesBusy: boolean;
  filesFailed: boolean;
  onBeforeSend: () => Promise<ChatProject | null>;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const upsert = useSessionsStore((s) => s.upsert);
  const send = useChatStore((s) => s.send);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submittingRef = useRef(false);
  const createdSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    createdSessionIdRef.current = null;
    submittingRef.current = false;
    setText("");
    setError("");
    setSubmitting(false);
  }, [project.id]);

  function keepPromptForRetry(sessionId: string, prompt: string) {
    useComposerStore.getState().setText(sessionId, prompt);
  }

  async function handleStart() {
    if (submittingRef.current) return;
    const prompt = text.trim();
    if (!prompt) {
      setError(t("projects.prompt.empty"));
      return;
    }
    if (filesBusy) {
      setError(t("projects.prompt.waitUploads"));
      return;
    }
    if (filesFailed) {
      setError(t("projects.prompt.removeFailed"));
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setError("");

    try {
      const saved = await onBeforeSend();
      if (!saved) {
        setError(t("projects.prompt.settingsError"));
        return;
      }

      let sessionId = createdSessionIdRef.current;
      if (!sessionId) {
        try {
          const session = await api.sessions.create(undefined, project.id);
          createdSessionIdRef.current = session.id;
          sessionId = session.id;
          upsert(session);
          navigate(`/chat/${session.id}`, { replace: true });
        } catch {
          setError(t("projects.prompt.sessionError"));
          return;
        }
      }

      await send(sessionId, prompt, []);
      const session = useChatStore.getState().bySession[sessionId];
      const lastAssistant = [...(session?.messages ?? [])]
        .reverse()
        .find((message) => message.role === "assistant");
      if (
        lastAssistant?.status === "error" ||
        lastAssistant?.status === "aborted"
      ) {
        keepPromptForRetry(sessionId, prompt);
        setError(t("projects.prompt.sendError"));
        return;
      }
      useComposerStore.getState().clear(sessionId, { keepServerFiles: true });
      setText("");
      createdSessionIdRef.current = null;
    } catch {
      if (createdSessionIdRef.current) {
        keepPromptForRetry(createdSessionIdRef.current, prompt);
      }
      setError(t("projects.prompt.sendError"));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-line bg-surface2 p-3">
      <h3 className="text-sm font-medium text-ink">
        {t("projects.prompt.title")}
      </h3>
      <textarea
        rows={4}
        value={text}
        disabled={submitting}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void handleStart();
          }
        }}
        placeholder={t("projects.prompt.placeholder")}
        className="w-full resize-none rounded-lg border border-line bg-bg px-2 py-1.5 text-sm text-ink"
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => void handleStart()}
        disabled={submitting}
        className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">
        <Play className="size-4" aria-hidden="true" />
        {submitting
          ? t("projects.prompt.starting")
          : t("projects.prompt.start")}
      </button>
    </div>
  );
}