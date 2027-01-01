// src/components/settings/PrivacyDataPanel.tsx
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  api,
  ApiError,
  type ExportJobView,
  type DeletionJobView,
} from "../../lib/api";
import { useAuthStore } from "../../store/authStore";
import type { SessionItem } from "@/types";

type Tab = "export" | "delete";

const POLL_MS = 3000;
const MAX_POLL_MS = 5 * 60_000;

function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function humanBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

// ─── Export ──────────────────────────────────────────────────────

function ExportSection() {
  const { t } = useTranslation();
  const [kind, setKind] = useState<"account" | "conversation">("account");
  const [conversationId, setConversationId] = useState<string>("");
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [job, setJob] = useState<ExportJobView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void api.sessions
      .list()
      .then((res) => {
        if (!cancelled) setSessions(res.items);
      })
      .catch(() => {
        /* ignore: user may have no sessions */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "running")) {
      return;
    }
    const started = Date.now();
    const handle = setInterval(() => {
      if (Date.now() - started > MAX_POLL_MS) {
        clearInterval(handle);
        return;
      }
      void api.me.exportData
        .status(job.id)
        .then((next) => setJob(next))
        .catch(() => {
          /* ignore transient errors */
        });
    }, POLL_MS);
    return () => clearInterval(handle);
  }, [job]);

  async function onSubmit() {
    setError(null);
    if (kind === "conversation" && !conversationId) {
      setError(t("exportJob.conversationLabel"));
      return;
    }
    setBusy(true);
    try {
      const created = await api.me.exportData.request({
        kind,
        ...(kind === "conversation" ? { conversationId } : {}),
        idempotencyKey: newIdempotencyKey(),
      });
      setJob(created);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) setError(t("exportJob.rateLimited"));
        else setError(err.message);
      } else {
        setError(t("exportJob.error"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function onDownload() {
    if (!job) return;
    setDownloading(true);
    setError(null);
    try {
      const artifact = await api.me.exportData.artifact(job.id);
      window.open(artifact.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError(t("exportJob.artifactError"));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <h3 className="text-base font-semibold">{t("exportJob.title")}</h3>
      <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
        {t("exportJob.requestDesc")}
      </p>

      {!job && (
        <div className="mt-4 space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="export-kind"
              value="account"
              checked={kind === "account"}
              onChange={() => setKind("account")}
            />
            {t("exportJob.accountOption")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="export-kind"
              value="conversation"
              checked={kind === "conversation"}
              onChange={() => setKind("conversation")}
            />
            {t("exportJob.conversationOption")}
          </label>

          {kind === "conversation" && (
            <select
              className="w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-sm dark:border-neutral-800"
              value={conversationId}
              onChange={(e) => setConversationId(e.target.value)}>
              <option value="">— {t("exportJob.conversationLabel")} —</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={onSubmit}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60 dark:bg-white dark:text-neutral-900">
            {busy ? t("exportJob.requesting") : t("exportJob.submit")}
          </button>
        </div>
      )}

      {job && (
        <div className="mt-4 space-y-2 text-sm">
          <p>
            <span className="font-medium">
              {t(`exportJob.status.${job.status}`)}
            </span>
            {job.error && (
              <span className="ml-2 text-red-600">{job.error.message}</span>
            )}
          </p>
          {job.status === "ready" && (
            <>
              {job.artifactSize !== null && (
                <p className="text-neutral-600 dark:text-neutral-400">
                  {t("exportJob.sizeInfo", {
                    size: humanBytes(job.artifactSize),
                  })}
                </p>
              )}
              <p className="text-neutral-600 dark:text-neutral-400">
                {t("exportJob.ttl", {
                  date: new Date(job.expiresAt).toLocaleString(),
                })}
              </p>
              <button
                type="button"
                disabled={downloading}
                onClick={onDownload}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-60 dark:bg-white dark:text-neutral-900">
                {t("exportJob.download")}
              </button>
            </>
          )}
          {(job.status === "failed" || job.status === "expired") && (
            <button
              type="button"
              onClick={() => setJob(null)}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700">
              {t("common.retry")}
            </button>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}

// ─── Deletion ────────────────────────────────────────────────────

function DeleteSection() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const [confirm, setConfirm] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queued, setQueued] = useState<DeletionJobView | null>(null);

  // Cek apakah user login via password. Kalau bukan, tampilkan pesan.
  const passwordAuth =
    !user?.authProviders || user.authProviders.includes("password");

  async function onSubmit() {
    setError(null);
    if (confirm !== "DELETE") {
      setError(t("deletionJob.confirmMismatch"));
      return;
    }
    if (!password) {
      setError(t("deletionJob.passwordRequired"));
      return;
    }
    setBusy(true);
    try {
      const job = await api.me.deleteAccount.request({
        confirm: "DELETE",
        password,
        idempotencyKey: newIdempotencyKey(),
      });
      setQueued(job);
      // Backend sudah disable user & cabut sesi. Logout lokal.
      setTimeout(() => {
        void logout();
      }, 1500);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "google_reauth_required") {
          setError(t("deletionJob.googleReauthRequired"));
        } else {
          setError(err.message);
        }
      } else {
        setError(t("deletionJob.error"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!passwordAuth) {
    return (
      <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
        <h3 className="text-base font-semibold">{t("deletionJob.title")}</h3>
        <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
          {t("deletionJob.googleReauthRequired")}
        </p>
      </section>
    );
  }

  if (queued) {
    return (
      <section className="rounded-xl border border-red-200 p-4 dark:border-red-900">
        <h3 className="text-base font-semibold text-red-700 dark:text-red-400">
          {t("deletionJob.title")}
        </h3>
        <p className="mt-2 text-sm">{t("deletionJob.queuedNotice")}</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-red-200 p-4 dark:border-red-900">
      <h3 className="text-base font-semibold text-red-700 dark:text-red-400">
        {t("deletionJob.title")}
      </h3>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
        {t("deletionJob.warning")}
      </p>
      <p className="mt-1 text-xs text-neutral-500">
        {t("deletionJob.cannotUndo", { graceDays: 30 })}
      </p>

      <div className="mt-4 space-y-3">
        <div>
          <label className="text-sm">{t("deletionJob.passwordLabel")}</label>
          <input
            type="password"
            className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-sm dark:border-neutral-800"
            placeholder={t("deletionJob.passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>
        <div>
          <label className="text-sm">{t("deletionJob.confirmLabel")}</label>
          <input
            type="text"
            className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent px-3 py-2 text-sm dark:border-neutral-800"
            placeholder={t("deletionJob.confirmPlaceholder")}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onSubmit}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
          {busy ? t("deletionJob.submitting") : t("deletionJob.submit")}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}


// ─── Keamanan sesi ───────────────────────────────────────────────

function LogoutAllSection() {
  const { t } = useTranslation();
  const logoutAll = useAuthStore((s) => s.logoutAll);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onConfirm() {
    setBusy(true);
    try {
      await logoutAll();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
      <h3 className="text-base font-semibold">{t("settings.logoutAll")}</h3>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
        {t("settings.logoutAllDesc")}
      </p>
      <div className="mt-4 flex gap-2">
        {!confirming ? (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 dark:border-red-900 dark:text-red-400">
            {t("settings.logoutAll")}
          </button>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
              {t("settings.logoutAllConfirm")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-neutral-300 px-4 py-2 text-sm dark:border-neutral-700">
              {t("common.cancel")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// ─── Panel ───────────────────────────────────────────────────────

export function PrivacyDataPanel() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("export");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{t("settings.privacyData")}</h2>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          {t("settings.privacyDataDesc")}
        </p>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-2 border-b border-neutral-200 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setTab("export")}
          className={`px-3 py-2 text-sm ${
            tab === "export"
              ? "border-b-2 border-neutral-900 font-semibold dark:border-white"
              : "text-neutral-600 dark:text-neutral-400"
          }`}>
          {t("exportJob.title")}
        </button>
        <button
          type="button"
          onClick={() => setTab("delete")}
          className={`px-3 py-2 text-sm ${
            tab === "delete"
              ? "border-b-2 border-neutral-900 font-semibold dark:border-white"
              : "text-neutral-600 dark:text-neutral-400"
          }`}>
          {t("deletionJob.title")}
        </button>
      </div>

      {tab === "export" ? <ExportSection /> : <DeleteSection />}

      <LogoutAllSection />
    </div>
  );
}

export default PrivacyDataPanel;
