import { useRef, useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Plus, ArrowUp, Square, X, Pencil } from "lucide-react";
import { useComposerStore, type ResearchMode } from "../../store/composerStore";
import { useChatStore } from "../../store/chatStore";
import { useSessionsStore } from "../../store/sessionsStore";
import { ComposerActivityLine } from "./ComposerActivityLine";
import { api, ApiError, fetchApi } from "../../lib/api";
import { DeepResearchToggle } from "../chat/DeepResearchToggle";
import { fetchDeepSearchAvailable } from "../../lib/deepSearchAvailability";
import { fetchWorkspaceAvailable } from "../../lib/workspaceAvailability";
import { AttachmentChip } from "./AttachmentChip";
import { Spinner } from "../ui/Spinner";
import { PastedTextBubble } from "../chat/PastedTextBubble";
import { encodeUserTurn } from "../../lib/userTurn";
import {
  MAX_ENCODED_USER_TURN_CHARS,
  didAcceptAllPasteFiles,
  planComposerSubmitText,
} from "../../lib/composerMessageLimit";
import { cn } from "../../lib/cn";
import {
  loadPendingIntent,
  savePendingIntent,
  deletePendingIntent,
  type PendingIntent,
} from "../../lib/draftDb";
import type { SessionItem } from "../../types";

interface TurnSnapshot {
  state: string;
  messageId: string;
  userMessageId: string;
}

const MAX_MESSAGE_CHARS = MAX_ENCODED_USER_TURN_CHARS;

function waitForUploadsReady(
  key: string,
  localIds: string[],
): Promise<boolean> {
  if (localIds.length === 0) return Promise.resolve(true);
  const ids = new Set(localIds);
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const tick = () => {
      const draft = useComposerStore.getState().drafts[key];
      if (!draft) {
        resolve(false);
        return;
      }
      const attachments = draft.attachments.filter((a) => ids.has(a.localId));
      if (attachments.length < ids.size) {
        resolve(false);
        return;
      }
      if (attachments.some((a) => a.state === "failed")) {
        resolve(false);
        return;
      }
      if (attachments.every((a) => a.state === "ready" && a.fileId !== null)) {
        resolve(true);
        return;
      }
      if (Date.now() - startedAt > 120_000) {
        resolve(false);
        return;
      }
      setTimeout(tick, 200);
    };
    tick();
  });
}

export function Composer({
  sessionId,
  isNew = false,
}: {
  sessionId: string;
  isNew?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const messageLimitLabel = MAX_MESSAGE_CHARS.toLocaleString(
    i18n.language === "en" ? "en-US" : "id-ID",
  );
  const key = isNew ? "new" : sessionId;

  const userId = useComposerStore((s) => s.userId);
  const open = useComposerStore((s) => s.open);
  useEffect(() => {
    if (userId) return open(key);
  }, [userId, key, open]);

  const savedDraft = useComposerStore((s) => s.drafts[key]);
  const globalResearchMode = useComposerStore((s) => s.globalResearchMode);
  const globalDeepThink = useComposerStore((s) => s.globalDeepThink);

  const researchMode: ResearchMode =
    savedDraft?.researchMode ?? globalResearchMode;
  const [searchAvailable, setSearchAvailable] = useState(true);
  useEffect(() => {
    let alive = true;
    void fetchDeepSearchAvailable().then((available) => {
      if (alive) setSearchAvailable(available);
    });
    return () => {
      alive = false;
    };
  }, []);
  const deepThink = savedDraft?.deepThink ?? globalDeepThink;
  const globalAgentMode = useComposerStore((s) => s.globalAgentMode);
  const agentMode = savedDraft?.agentMode ?? globalAgentMode;
  const [workspaceAvailable, setWorkspaceAvailable] = useState(true);
  useEffect(() => {
    let alive = true;
    void fetchWorkspaceAvailable().then((available) => {
      if (alive) setWorkspaceAvailable(available);
    });
    return () => {
      alive = false;
    };
  }, []);
  const setResearchMode = useComposerStore((s) => s.setResearchMode);
  const setDeepThink = useComposerStore((s) => s.setDeepThink);
  const setAgentMode = useComposerStore((s) => s.setAgentMode);
  const reply = savedDraft?.reply;
  const setReply = useComposerStore((s) => s.setReply);

  const draft = savedDraft ?? {
    text: "",
    attachments: [],
    pastedTexts: [],
  };

  const {
    setText,
    addFiles,
    addPastedText,
    removeAttachment,
    removePastedText,
    retryAttachment,
    removeOriginalAttachment,
    clear,
  } = useComposerStore();

  const { send, stop, bySession, open: openTurn } = useChatStore();
  const editing = useChatStore((s) =>
    isNew ? undefined : s.editingBySession[sessionId],
  );
  const cancelEdit = useChatStore((s) => s.cancelEdit);
  const completeEdit = useChatStore((s) => s.completeEdit);
  const upsertSession = useSessionsStore((s) => s.upsert);
  const navigate = useNavigate();
  const submittingRef = useRef(false);

  const isStreaming = bySession[sessionId]?.streaming;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  // Status plumbing (preparing session / waiting commit) hanya tampil
  // bila bertahan >3 detik: di bawah itu ia cuma label generik bertumpuk
  // di atas indikator aktivitas pesan yang sudah jujur.
  const [statusVisible, setStatusVisible] = useState(false);
  useEffect(() => {
    if (!status) {
      setStatusVisible(false);
      return;
    }
    const timer = setTimeout(() => setStatusVisible(true), 3000);
    return () => clearTimeout(timer);
  }, [status]);
  const [error, setError] = useState<string | null>(null);
  const [pasteWarning, setPasteWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!isNew || !userId) return;
    let cancelled = false;
    void (async () => {
      const intent = await loadPendingIntent(userId, "new").catch(() => null);
      if (!intent || cancelled) return;
      try {
        const outcome = await reconcileIntent(intent);
        if (cancelled) return;
        if (outcome === "committed") {
          await handleCommit(intent);
        } else if (outcome === "pending") {
          setStatus(t("composer.waitingCommit"));
        }
      } catch {
        // biarkan draft + intent untuk retry manual
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isNew, userId, t]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 200) + "px";
    }
  }, [draft.text]);

  // Pick/paste/drop pada draft baru menyimpan Blob + metadata ke IndexedDB
  // tanpa create/presign/upsert/navigate. Upload dimulai hanya saat submit
  // (setelah sessionId transport tersedia). Sesi lama tetap upload langsung.
  const processFiles = (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    setStatus(null);
    addFiles(key, files, isNew ? null : sessionId);
  };

  const handleCancelEdit = () => {
    if (isNew) return;
    cancelEdit(sessionId);
  };

  const handleSend = async () => {
    // Guard sinkron: klik/Enter ganda dalam tick yang sama tidak boleh
    // memulai dua submit (state `isPreparing` async).
    if (submittingRef.current) return;
    if (isStreaming || isPreparing) return;
    submittingRef.current = true;

    try {
      await runSubmit();
    } finally {
      submittingRef.current = false;
    }
  };

  async function runSubmit(): Promise<void> {
    const latest = useComposerStore.getState().drafts[key];
    const editCtxCheck = latest?.editingContext;
    const hasKeptOriginal = editCtxCheck
      ? editCtxCheck.originalAttachments.some(
          (a) => !editCtxCheck.removedIds.includes(a.id),
        )
      : false;
    if (
      !draft.text.trim() &&
      draft.pastedTexts.length === 0 &&
      draft.attachments.length === 0 &&
      !hasKeptOriginal
    ) {
      return;
    }

    const snapshot = useComposerStore.getState().drafts[key] ?? draft;
    const blockedByFailure = snapshot.attachments.find(
      (a) => a.state === "failed",
    );
    if (blockedByFailure) {
      setError(blockedByFailure.error || t("composer.errors.failedAttachment"));
      return;
    }

    setError(null);
    setStatus(null);
    setIsPreparing(true);

    try {
      // `activeKey` selalu key UI/poll. Untuk draft baru, tetap "new"
      // sampai commit. `transportSessionId` adalah sessionId nyata untuk
      // presign/send.
      const activeKey = key;
      let transportSessionId: string | null = isNew ? null : sessionId;

      const plan = planComposerSubmitText({
        text: draft.text,
        pastes: draft.pastedTexts.map((p) => p.text),
        ...(reply ? { reply } : {}),
      });

      if (plan.action === "error") {
        setError(
          t(
            plan.error === "messageTooLong"
              ? "composer.errors.messageTooLong"
              : "composer.errors.totalTooLong",
            { limit: messageLimitLabel },
          ),
        );
        return;
      }

      let combinedText = plan.encodedText;

      if (plan.action === "convertPastes") {
        setStatus(t("composer.uploadingPastes"));
        // Paste → file hanya jika sudah ada sessionId transport; untuk
        // draft baru, file disimpan lokal dulu dan diunggah pada flush.
        // addFiles harus menerima SEMUA file sebelum paste dibuang.
        const uploads = addFiles(activeKey, plan.pasteFiles, transportSessionId);
        if (!didAcceptAllPasteFiles(plan.pasteFiles.length, uploads.length)) {
          setError(t("composer.errors.uploadPastesFailed"));
          return;
        }

        useComposerStore
          .getState()
          .setMessageContext(activeKey, [], reply ?? undefined);

        // Untuk draft baru paste→file lokal, flush hanya setelah session
        // dibuat (lihat bawah). Jika belum ada sessionId, tandai siap
        // sebagai no-op — validasi ditunda ke langkah setelah create.
        let uploadsReady = true;
        if (transportSessionId) {
          useComposerStore
            .getState()
            .flushPendingUploads(activeKey, transportSessionId);
          uploadsReady = await waitForUploadsReady(
            activeKey,
            uploads.map((u) => u.localId),
          );
        }

        if (!uploadsReady) {
          const current = useComposerStore.getState().drafts[activeKey];
          const failed = current?.attachments.find(
            (a) =>
              uploads.some((u) => u.localId === a.localId) &&
              a.state === "failed",
          );
          setError(failed?.error || t("composer.errors.uploadPastesFailed"));
          return;
        }

        const current = useComposerStore.getState().drafts[activeKey] ?? draft;
        const afterConversion = planComposerSubmitText({
          text: current.text,
          pastes: [],
          ...(current.reply ? { reply: current.reply } : {}),
        });

        if (afterConversion.action === "error") {
          setError(
            t(
              afterConversion.error === "messageTooLong"
                ? "composer.errors.messageTooLong"
                : "composer.errors.totalTooLong",
              { limit: messageLimitLabel },
            ),
          );
          return;
        }

        combinedText = afterConversion.encodedText;
        setStatus(null);
      }

      const editOfMessageId = editing?.messageId;

      // Validasi kirim: harus ada teks/paste bermakna ATAU minimal satu
      // file valid. File saja diperbolehkan; whitespace tanpa file ditolak.
      const hasMeaningfulText =
        combinedText.trim().length > 0 ||
        (await (async () => {
          const cur = useComposerStore.getState().drafts[activeKey];
          return (cur?.pastedTexts.length ?? 0) > 0;
        })());
      const curDraft = useComposerStore.getState().drafts[activeKey];
      const curEditCtx = curDraft?.editingContext;
      const keptOriginalCount = curEditCtx
        ? curEditCtx.originalAttachments.filter(
            (a) => !curEditCtx.removedIds.includes(a.id),
          ).length
        : 0;
      const hasAttachments =
        ((curDraft?.attachments.length ?? 0) + keptOriginalCount) > 0;
      if (!hasMeaningfulText && !hasAttachments) {
        setError(t("composer.errors.emptyMessage"));
        return;
      }

      // Phase 5 — teruskan mode riset apa adanya ke payload backend:
      // "search" -> deepResearch, "dive" -> deepDive, "off" -> keduanya
      // false. Jangan menormalkan "search" menjadi "dive"; toggle Search
      // harus memakai field deepResearch yang sudah ada.
      const storeForMode = useComposerStore.getState();
      const draftForMode = storeForMode.drafts[activeKey];
      const effectiveResearchMode: ResearchMode =
        draftForMode?.researchMode ?? storeForMode.globalResearchMode;
      const effectiveDeepThink: boolean =
        draftForMode?.deepThink ?? storeForMode.globalDeepThink;
      const effectiveAgentMode: boolean =
        draftForMode?.agentMode ?? storeForMode.globalAgentMode;

      if (isNew && !editOfMessageId) {
        await submitNewChat(
          activeKey,
          combinedText,
          editOfMessageId,
          effectiveResearchMode,
          effectiveDeepThink,
          effectiveAgentMode,
        );
      } else {
        await submitExistingChat(
          activeKey,
          combinedText,
          editOfMessageId,
          transportSessionId as string,
          effectiveResearchMode,
          effectiveDeepThink,
          effectiveAgentMode,
        );
      }
    } finally {
      setIsPreparing(false);
      setStatus(null);
    }
  }

  // ── Pending intent: reconcile + submit untuk New Chat ────────────

  async function reconcileIntent(
    intent: PendingIntent,
  ): Promise<"committed" | "pending" | "retry"> {
    if (!intent.sessionId || intent.phase === "preparing") return "retry";
    let turn: TurnSnapshot;
    try {
      turn = await fetchApi<TurnSnapshot>(
        `/sessions/${intent.sessionId}/turns/${intent.requestId}`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return "retry";
      throw err;
    }
    const pair = await fetchApi<{ messages: Array<{ id: string; role: string }> }>(
      `/sessions/${intent.sessionId}?pair=${turn.userMessageId},${turn.messageId}`,
    );
    if (pair.messages.some((m) => m.role === "user" && m.id === turn.userMessageId)) {
      return "committed";
    }
    if (["done", "error", "aborted", "interrupted"].includes(turn.state)) {
      return "retry";
    }
    return "pending";
  }

  async function handleCommit(
    intent: PendingIntent,
  ): Promise<void> {
    const intentSessionId = intent.sessionId;
    if (!intentSessionId) return;
    // Upsert sesi; jika sudah ada, tetap upsert (idempoten).
    try {
      const detail = await api.sessions.get(intentSessionId, "?limit=1");
      if (detail.session) {
        upsertSession({
          ...(detail.session as SessionItem),
        });
      } else {
        const created = await fetchApi<SessionItem>(
          `/sessions/${intentSessionId}`,
        ).catch(() => null);
        if (created) upsertSession(created);
      }
    } catch {
      // upsert gagal tidak boleh memblokir pembersihan draft; list akan
      // direkonsiliasi saat refresh.
    }

    // Clear draft + intent hanya jika belum ada perubahan pasca-submit.
    const store = useComposerStore.getState();
    const current = store.drafts["new"];
    // Phase 4 — snapshot efektif untuk perbandingan.
    // Phase 2 — bandingkan semantik ON/OFF, bukan string persis:
    // "search" (legacy) dan "dive" (DeepCombo ON) tampil sama di UI.
    const normalizeMode = (m: ResearchMode): "on" | "off" =>
      m === "off" ? "off" : "on";
    const currentEffectiveMode: ResearchMode =
      current?.researchMode ?? store.globalResearchMode;
    const intentMode: ResearchMode =
      intent.researchMode ??
      (intent.deepDive ? "dive" : intent.deepResearch ? "search" : "off");
    const currentEffectiveDeepThink: boolean =
      current?.deepThink ?? store.globalDeepThink;
    const intentDeepThink: boolean = intent.deepThink ?? false;
    const unchanged =
      store.userId === intent.userId &&
      !!current &&
      encodeUserTurn({
        text: current.text,
        pastes: current.pastedTexts.map((p) => p.text),
        ...(current.reply ? { reply: current.reply } : {}),
      }) === intent.text &&
      current.attachments.length === intent.attachments.length &&
      current.attachments.every(
        (a, i) => a.localId === intent.attachments[i]?.localId,
      ) &&
      normalizeMode(currentEffectiveMode) === normalizeMode(intentMode) &&
      currentEffectiveDeepThink === intentDeepThink;
    if (unchanged) {
      clear("new", { keepServerFiles: true });
    }
    await deletePendingIntent(intent.userId, "new", intent.requestId);

    // Jangan pindah jika draft baru sudah diedit; biarkan pengguna
    // melanjutkan draft tersebut.
    if ((!current || unchanged) && window.location.pathname === "/chat") {
      navigate(`/chat/${intentSessionId}`, { replace: true });
    }

  }

  async function submitNewChat(
    activeKey: string,
    encodedText: string,
    editOfMessageId: string | undefined,
    effectiveResearchMode: ResearchMode,
    effectiveDeepThink: boolean,
    effectiveAgentMode: boolean,
  ): Promise<void> {
    if (!userId) {
      setError(t("composer.errors.generic"));
      return;
    }

    const snapshot = useComposerStore.getState().drafts[activeKey];

    // Reconcile intent lama sebelum membuat intent baru.
    let existing: PendingIntent | null;
    try {
      existing = await loadPendingIntent(userId, "new");
    } catch {
      setError(t("composer.errors.generic"));
      return;
    }
    if (existing) {
      let outcome: Awaited<ReturnType<typeof reconcileIntent>>;
      try {
        outcome = await reconcileIntent(existing);
      } catch {
        setError(t("composer.errors.commitPending"));
        return;
      }
      if (outcome === "committed") {
        await handleCommit(existing);
        return;
      }
      if (outcome === "pending") {
        setStatus(t("composer.waitingCommit"));
        return;
      }
      // "retry": reuse sessionId + requestId yang sama.
      if (existing.sessionId) {
        if (existing.phase === "preparing" && snapshot) {
          existing.text = encodedText;
          existing.attachments = snapshot.attachments.map((a) => ({
            localId: a.localId,
            fileId: a.fileId,
            name: a.name,
            mime: a.mime,
            size: a.size,
          }));
          if (snapshot.reply) existing.reply = snapshot.reply;
          else delete existing.reply;
          // Phase 4 — preparing intent boleh di-update dengan mode
          // efektif terkini (belum dikirim). Sent intent tidak disentuh.
          existing.researchMode = effectiveResearchMode;
          delete existing.deepResearch;
          delete existing.deepDive;
          existing.deepThink = effectiveDeepThink;
          await savePendingIntent(existing).catch(() => {});
        }
        await sendFromIntent(existing);
        return;
      }
    }

    const requestId = existing?.requestId ?? crypto.randomUUID();
    if (!snapshot) return;

    const intent: PendingIntent = {
      requestId,
      userId,
      draftKey: "new",
      phase: "preparing",
      text: encodedText,
      attachments: snapshot.attachments.map((a) => ({
        localId: a.localId,
        fileId: a.fileId,
        name: a.name,
        mime: a.mime,
        size: a.size,
      })),
      ...(snapshot.reply ? { reply: snapshot.reply } : {}),
      // Phase 4 — simpan mode efektif eksplisit agar retry (termasuk
      // fase "sending") memakai payload semula untuk requestId ini.
      researchMode: effectiveResearchMode,
      deepThink: effectiveDeepThink,
      agentMode: effectiveAgentMode,
      createdAt: new Date().toISOString(),
    };
    // Intent ditulis SEBELUM request pertama.
    await savePendingIntent(intent).catch(() => {});

    setStatus(t("composer.preparingSession"));
    let createdId: string;
    try {
      const created = await api.sessions.create(undefined, undefined, requestId);
      createdId = created.id;
    } catch {
      setError(t("composer.errors.newSessionWithMessage"));
      // Intent tetap tersimpan agar retry memakai ID yang sama.
      return;
    }
    intent.sessionId = createdId;
    await savePendingIntent(intent).catch(() => {});

    await sendFromIntent(intent, activeKey, editOfMessageId);
  }

  async function sendFromIntent(
    intent: PendingIntent,
    activeKeyOverride?: string,
    editOfMessageId?: string,
  ): Promise<void> {
    if (!intent.sessionId) return;
    const activeKey = activeKeyOverride ?? "new";

    if (intent.text.length > MAX_MESSAGE_CHARS) {
      setError(
        t("composer.errors.messageTooLong", {
          limit: messageLimitLabel,
        }),
      );
      return;
    }

    useComposerStore
      .getState()
      .flushPendingUploads(activeKey, intent.sessionId);

    const readyLocalIds = intent.attachments.map((a) => a.localId);
    if (readyLocalIds.length > 0) {
      const ready = await waitForUploadsReady(activeKey, readyLocalIds);
      if (!ready) {
        setError(t("composer.errors.uploadPastesFailed"));
        return;
      }
    }

    const current = useComposerStore.getState().drafts[activeKey];
    const failed = current?.attachments.find((a) => a.state === "failed");
    if (failed) {
      setError(failed.error || t("composer.errors.failedAttachment"));
      return;
    }

    // Ambil fileId aktual dari draft; intent boleh basi untuk yang baru
    // selesai diunggah.
    const submittedIds = new Set(readyLocalIds);
    const readyAttachments =
      current?.attachments.filter(
        (a) =>
          submittedIds.has(a.localId) &&
          a.state === "ready" &&
          a.fileId != null,
      ) ?? [];

    if (readyAttachments.length !== submittedIds.size) {
      setError(t("composer.errors.failedAttachment"));
      return;
    }
    const attachments = readyAttachments.map((a) => ({
      id: a.fileId as string,
      name: a.name,
      mime: a.mime,
      size: a.size,
      localUrl: a.localUrl,
    }));

    intent.attachments = readyAttachments.map((a) => ({
      localId: a.localId,
      fileId: a.fileId,
      name: a.name,
      mime: a.mime,
      size: a.size,
    }));
    await savePendingIntent(intent).catch(() => {});

    intent.phase = "sending";
    try {
      await savePendingIntent(intent);
    } catch {
      setError(t("composer.errors.generic"));
      return;
    }

    // Phase 4 — derive flag dari snapshot intent agar replay (termasuk
    // fase "sending") memakai payload semula untuk requestId itu,
    // termasuk override eksplisit off. Intent lama (tanpa researchMode)
    // dimigrasikan di sini.
    const intentMode: ResearchMode =
      intent.researchMode ??
      (intent.deepDive ? "dive" : intent.deepResearch ? "search" : "off");
    const intentDeepResearch = intentMode === "search";
    const intentDeepDive = intentMode === "dive";
    const intentDeepThink = intent.deepThink ?? false;

    let commitTask: Promise<boolean> | undefined;
    setStatus(t("composer.waitingCommit"));
    await send(
      intent.sessionId,
      intent.text,
      attachments,
      undefined,
      editOfMessageId ?? intent.editOfMessageId,
      intentDeepResearch,
      intentDeepThink,
      {
        requestId: intent.requestId,
        deepDive: intentDeepDive,
        agentMode: intent.agentMode ?? false,
        onUserPersisted: () => {
          commitTask ??= handleCommit(intent).then(() => true, () => false);
        },
      },
    );

    // Bila commit belum terjadi (mis. SSE terputus sebelum message.start),
    // intent tetap ada; refresh akan merekonsiliasi lewat turn status.
    if (commitTask && await commitTask) return;
    const stillPending = await loadPendingIntent(
      intent.userId,
      "new",
    ).catch(() => null);
    if (stillPending && stillPending.requestId === intent.requestId) {
      setError(t("composer.errors.commitPending"));
    }
  }

  async function submitExistingChat(
    activeKey: string,
    encodedText: string,
    editOfMessageId: string | undefined,
    transportSessionId: string,
    effectiveResearchMode: ResearchMode,
    effectiveDeepThink: boolean,
    effectiveAgentMode: boolean,
  ): Promise<void> {
    if (encodedText.length > MAX_MESSAGE_CHARS) {
      setError(
        t("composer.errors.messageTooLong", {
          limit: messageLimitLabel,
        }),
      );
      return;
    }
    useComposerStore.getState().flushPendingUploads(activeKey, transportSessionId);
    const pendingLocal = useComposerStore
      .getState()
      .drafts[activeKey]?.attachments.filter((a) => !a.fileId)
      .map((a) => a.localId);
    if (pendingLocal && pendingLocal.length > 0) {
      const ready = await waitForUploadsReady(activeKey, pendingLocal);
      if (!ready) {
        setError(t("composer.errors.uploadPastesFailed"));
        return;
      }
    }
    const currentDraft =
      useComposerStore.getState().drafts[activeKey] ?? draft;
    const failedAttachment = currentDraft.attachments.find(
      (a) => a.state === "failed",
    );
    if (failedAttachment) {
      setError(
        failedAttachment.error || t("composer.errors.failedAttachment"),
      );
      return;
    }
    if (
      currentDraft.attachments.some(
        (a) => a.state !== "ready" && a.state !== "failed",
      )
    ) {
      setError(t("composer.errors.waitForUploads"));
      return;
    }
    const readyAttachments = currentDraft.attachments.filter(
      (a) => a.state === "ready" && a.fileId !== null,
    );
    const newUploads = readyAttachments.map((a) => ({
      id: a.fileId as string,
      name: a.name,
      mime: a.mime,
      size: a.size,
      localUrl: a.localUrl,
    }));

    // Phase 1: gabungkan lampiran asli pesan (kecuali yang sengaja
    // dilepas via removeOriginalAttachment) dengan upload baru. Lampiran
    // asli TIDAK di-presign ulang, TIDAK dibuat Blob palsu, dan TIDAK
    // dihapus dari server saat dilepas — kita hanya tidak menyertakan
    // ID-nya di attachmentIds sehingga BE men-detach dari pesan.
    const editCtx = currentDraft.editingContext;
    const keptOriginal = editCtx
      ? editCtx.originalAttachments.filter(
          (a) => !editCtx.removedIds.includes(a.id),
        )
      : [];
    const attachments = [...keptOriginal, ...newUploads];

    // Phase 2 — snapshot submit. Draft TIDAK di-clear sebelum commit
    // terbukti. send() bisa early return atau menyelesaikan promise
    // setelah HTTP gagal; kita hanya menghapus isi yang terkirim
    // setelah `onCommitted` benar-benar dipanggil untuk turn ini.
    const sessionBefore =
      useChatStore.getState().bySession[transportSessionId];
    const messagesSnapshot = sessionBefore?.messages
      ? [...sessionBefore.messages]
      : null;

    let committed = false;
    const onCommitted = (): void => {
      committed = true;
    };

    // Phase 5 — petakan mode riset ke payload backend yang sudah ada.
    // "search" -> deepResearch: true, "dive" -> deepDive: true, "off" ->
    // keduanya eksplisit false agar override regenerate diterima backend.
    const effectiveDeepResearch = effectiveResearchMode === "search";
    const effectiveDeepDive = effectiveResearchMode === "dive";
    await send(
      transportSessionId,
      encodedText,
      attachments,
      undefined,
      editOfMessageId,
      effectiveDeepResearch,
      effectiveDeepThink,
      { deepDive: effectiveDeepDive, agentMode: effectiveAgentMode, onCommitted },
    );

    if (committed) {
      // Bukti commit diterima (live message.start atau pair recovery):
      // aman menghapus isi yang terkirim + keluar dari mode edit.
      clear(activeKey, { keepServerFiles: true });
      if (editOfMessageId) completeEdit(transportSessionId);
      return;
    }

    // Definitif gagal sebelum commit (HTTP 4xx, edit ditolak, recovery
    // timeout tanpa pair). Pulihkan tampilan riwayat/edit dan pertahankan
    // draft (termasuk blob). Jangan restore bila send lain sudah mulai,
    // supaya input lebih baru tidak tertimpa.
    const currentSession =
      useChatStore.getState().bySession[transportSessionId];
    const newerSendInFlight = currentSession?.streaming === true;
    if (!newerSendInFlight && messagesSnapshot) {
      useChatStore.setState((s) => {
        const session = s.bySession[transportSessionId];
        if (!session) return s;
        return {
          bySession: {
            ...s.bySession,
            [transportSessionId]: {
              ...session,
              messages: messagesSnapshot,
              streaming: false,
            },
          },
        };
      });
    }
    setError(t("composer.errors.generic"));
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData.items;
    const imageFiles: File[] = [];

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          const extension = file.type.split("/")[1] || "png";
          const renamedFile = new File(
            [file],
            `pasted-image-${Date.now()}.${extension}`,
            { type: file.type },
          );
          imageFiles.push(renamedFile);
        }
      }
    }

    const text = e.clipboardData.getData("text");
    if (text.length > 100_000) {
      setPasteWarning(t("composer.pasteTooLongWarning"));
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      processFiles(imageFiles);
      // Clipboard bisa memuat gambar DAN teks: teksnya jangan dibuang
      // diam-diam hanya karena gambar ditangani duluan.
      if (text) {
        if (text.length > 500 || text.split("\n").length > 10) {
          addPastedText(key, text);
        } else {
          const el = textareaRef.current;
          const start = el?.selectionStart ?? draft.text.length;
          const end = el?.selectionEnd ?? draft.text.length;
          setText(
            key,
            draft.text.slice(0, start) + text + draft.text.slice(end),
          );
        }
      }
      return;
    }

    if (text.length > 500 || text.split("\n").length > 10) {
      e.preventDefault();
      addPastedText(key, text);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;

    if (val.length > 100_000) {
      setPasteWarning(t("composer.pasteTooLongWarning"));
    }

    // Konversi teks besar ke pastedText hanya bila draft kosong:
    // mengosongkan draft yang sudah ada bisa membuang tulisan user
    // diam-diam (mis. drag-drop/autofill yang melewati onPaste).
    // Bila draft tidak kosong, teks tetap di textarea apa adanya.
    if (
      val.length > 800 &&
      val.split("\n").length > 15 &&
      draft.text.length === 0
    ) {
      setText(key, "");
      addPastedText(key, val);
      return;
    }

    setText(key, val);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(Array.from(e.target.files));
    }
    e.target.value = "";
  };

  // Draft baru tanpa sessionId transport: file "queued" memang belum
  // diunggah, bukan sedang upload. Jangan tampilkan spinner upload.
  const isUploading = draft.attachments.some(
    (a) =>
      a.state !== "ready" &&
      a.state !== "failed" &&
      !(isNew && a.state === "queued" && a.fileId === null),
  );
  const hasFailedAttachment = draft.attachments.some(
    (a) => a.state === "failed",
  );

  const editCtxForDisable = savedDraft?.editingContext;
  const hasKeptOriginalForDisable = editCtxForDisable
    ? editCtxForDisable.originalAttachments.some(
        (a) => !editCtxForDisable.removedIds.includes(a.id),
      )
    : false;

  const isDisabled =
    isStreaming ||
    isPreparing ||
    (!draft.text.trim() &&
      draft.pastedTexts.length === 0 &&
      draft.attachments.length === 0 &&
      !hasKeptOriginalForDisable) ||
    isUploading ||
    hasFailedAttachment;

  return (
    <div className="w-full max-w-3xl mx-auto min-w-0">
      {editing && (
        <div className="flex items-center gap-2 mb-2 px-3 py-2 bg-accent/10 border border-accent/30 rounded-lg text-xs text-ink">
          <Pencil className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1">{t("composer.editingMessage")}</span>
          <button
            type="button"
            onClick={handleCancelEdit}
            className="p-1 hover:bg-surface2 rounded-md"
            title={t("common.cancel")}>
            <X className="w-3.5 h-3.5 text-muted" />
          </button>
        </div>
      )}

      {reply && (
        <div className="mb-2 flex items-start gap-3 rounded-xl border border-line bg-surface px-3 py-2">
          <div className="min-w-0 flex-1 border-l-2 border-accent pl-3">
            <p className="text-xs font-medium text-accent">
              {t("chat.replyingToAssistant")}
            </p>
            <p className="mt-1 line-clamp-2 whitespace-pre-wrap wrap-break-word text-sm text-muted">
              {reply.text}
            </p>
          </div>
          <button
            type="button"
            aria-label="Batalkan kutipan"
            onClick={() => setReply(key, null)}
            className="rounded p-1 text-muted hover:bg-surface2 hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {draft.pastedTexts.length > 0 && (
        <div className="mb-2 flex flex-col items-start gap-2">
          {draft.pastedTexts.map((paste, index) => (
            <PastedTextBubble
              key={paste.localId}
              index={index}
              text={paste.text}
              onRemove={() => removePastedText(key, paste.localId)}
            />
          ))}
        </div>
      )}

      {savedDraft?.editingContext &&
        (() => {
          const ctx = savedDraft.editingContext;
          const kept = ctx.originalAttachments.filter(
            (a) => !ctx.removedIds.includes(a.id),
          );
          if (kept.length === 0) return null;
          return (
            <div className="flex flex-wrap gap-2 mb-2">
              {kept.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center gap-2 rounded-lg border border-line bg-surface px-2 py-1 text-xs">
                  <span className="max-w-56 truncate">{a.name}</span>
                  <button
                    type="button"
                    onClick={() => removeOriginalAttachment(key, a.id)}
                    className="rounded p-0.5 text-muted hover:bg-surface2 hover:text-ink"
                    aria-label="Lepas lampiran">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          );
        })()}

      {draft.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {draft.attachments.map((a) => (
            <AttachmentChip
              key={a.localId}
              attachment={a}
              onRemove={() => removeAttachment(key, a.localId)}
              onRetry={() =>
                retryAttachment(key, a.localId, isNew ? null : sessionId)
              }
            />
          ))}
        </div>
      )}

      <div className="rounded-3xl border border-line bg-surface p-3 shadow-sm transition-colors focus-within:border-accent/50 sm:p-4">
        <ComposerActivityLine sessionId={sessionId} />
        <textarea
          id={`composer-${key}`}
          ref={textareaRef}
          value={draft.text}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={() => setIsComposing(false)}
          onPaste={handlePaste}
          placeholder={
            isNew
              ? t("composer.placeholderNew")
              : t("composer.placeholderReply")
          }
          className="block w-full min-h-14 max-h-50 bg-transparent py-1 px-1 resize-none focus:outline-none text-[15px] leading-relaxed placeholder:text-muted/70"
          rows={1}
        />

        <div className="mt-2 flex flex-wrap items-end gap-2">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isStreaming || isPreparing}
            className="p-2 text-muted hover:text-ink hover:bg-surface2 rounded-xl transition-colors disabled:opacity-50"
            title={t("composer.attachFile")}>
            <Plus className="w-5 h-5" />
          </button>

          <input
            type="file"
            multiple
            ref={fileInputRef}
            onChange={handleFileChange}
            className="hidden"
          />

          <DeepResearchToggle
            label="Search"
            description={
              searchAvailable
                ? t("composer.deepComboHint")
                : i18n.language.startsWith("en")
                  ? "Web search is not available on this server yet."
                  : "Pencarian web belum tersedia di server ini."
            }
            icon="globe"
            tooltipId="composer-deepcombo-hint"
            checked={searchAvailable && researchMode !== "off"}
            onChange={(on) => setResearchMode(key, on ? "search" : "off")}
            disabled={!searchAvailable || isStreaming || isPreparing}
            locale={i18n.language.startsWith("en") ? "en" : "id"}
          />
          <DeepResearchToggle
            label="DeepThink"
            description={t("composer.deepThinkHint")}
            icon="brain"
            tooltipId="composer-deepthink-hint"
            checked={deepThink}
            onChange={(checked) => setDeepThink(key, checked)}
            disabled={isStreaming || isPreparing}
            locale={i18n.language.startsWith("en") ? "en" : "id"}
          />
          <DeepResearchToggle
            label="Agent"
            description={t(workspaceAvailable ? "composer.agentHint" : "composer.agentUnavailable")}
            icon="bot"
            tooltipId="composer-agent-hint"
            checked={workspaceAvailable && agentMode}
            onChange={(checked) => setAgentMode(key, checked)}
            disabled={!workspaceAvailable || isStreaming || isPreparing}
            locale={i18n.language.startsWith("en") ? "en" : "id"}
          />
          <div className="flex-1" aria-hidden="true" />

          <button
            onClick={isStreaming ? () => stop(sessionId) : handleSend}
            aria-label={
              isStreaming ? t("common.cancel") : t("clarification.send")
            }
            disabled={!isStreaming && isDisabled}
            className={cn(
              "p-2 rounded-xl transition-colors flex items-center justify-center shrink-0",
              isStreaming
                ? "bg-ink text-bg"
                : isDisabled
                  ? "bg-surface2 text-muted"
                  : "bg-accent text-accent-fg hover:bg-accent-hover",
            )}>
            {isStreaming ? (
              <Square className="w-4 h-4" fill="currentColor" />
            ) : isUploading ? (
              <Spinner className="w-4 h-4" />
            ) : (
              <ArrowUp className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {status && statusVisible && (
        <div className="text-center mt-2 text-[11px] text-muted">{status}</div>
      )}
      {error && (
        <div className="text-center mt-2 text-xs text-danger" role="alert">
          {error}
        </div>
      )}
      {pasteWarning && (
        <div
          className="text-center mt-2 text-xs text-warning"
          role="status">
          {pasteWarning}
        </div>
      )}

      <div className="text-center mt-2 text-[11px] text-muted">
        {t("composer.disclaimer")}
      </div>
    </div>
  );
}
