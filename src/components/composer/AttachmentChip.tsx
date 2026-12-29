import { motion, useReducedMotion } from "motion/react";
import { RotateCcw, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AttachmentUpload } from "../../lib/upload";
import { AttachmentCard } from "../preview/AttachmentCard";

interface Props {
  attachment: AttachmentUpload;
  onRemove: () => void;
  onRetry: () => void;
}

export function AttachmentChip({ attachment, onRemove, onRetry }: Props) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();

  const failed = attachment.state === "failed";
  const busy = !failed && attachment.state !== "ready";

  // Only show a percentage while bytes are actually flowing. Presigning,
  // completing, and processing use their own labels so the UI never
  // pretends to know upload progress that isn't real.
  let status: string | undefined;
  switch (attachment.state) {
    case "ready":
    case "failed":
      status = undefined;
      break;
    case "queued":
      status = t("upload.queued");
      break;
    case "presigning":
      status = t("upload.presigning");
      break;
    case "uploading":
      status = `${t("upload.uploading")} ${attachment.progress}%`;
      break;
    case "completing":
      status = t("upload.completing");
      break;
    case "processing":
      status = t("upload.processing");
      break;
  }

  // Status indeks tampil sebagai teks di chip, bukan disembunyikan:
  // user perlu tahu file sudah bisa dicari model atau belum.
  const indexLabel =
    attachment.state === "ready"
      ? attachment.indexStatus === "pending" ||
        attachment.indexStatus === "indexing"
        ? t("upload.indexing")
        : attachment.indexStatus === "ready"
          ? t("upload.indexReady")
          : attachment.indexStatus === "failed"
            ? t("upload.indexFailed")
            : attachment.indexStatus === "disabled"
              ? t("upload.indexDisabled")
              : undefined
      : undefined;

  const removeLabel = t(busy ? "upload.cancelUpload" : "upload.remove");
  const actionClass =
    "grid size-6 place-items-center rounded-full border border-line bg-surface text-muted shadow-sm hover:bg-surface2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: 4, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: "easeOut" }}
      className="relative w-fit max-w-full self-start">
      <AttachmentCard
        compact
        id={attachment.fileId ?? attachment.localId}
        name={attachment.name}
        mime={attachment.mime}
        size={attachment.size}
        localFile={attachment.file}
        localUrl={attachment.localUrl}
        status={status ?? indexLabel}
      />
      {failed && attachment.error && (
        <p role="alert" className="mt-1 max-w-64 text-xs text-danger">
          {attachment.error}
        </p>
      )}
      {!failed && indexLabel && status && (
        <p className="mt-1 text-xs text-muted">{indexLabel}</p>
      )}

      <div className="absolute top-1 right-1 flex gap-1">
        {failed && (
          <button
            type="button"
            onClick={onRetry}
            title={attachment.error || t("upload.retry")}
            aria-label={t("upload.retry")}
            className={actionClass}>
            <RotateCcw className="size-3.5 text-danger" />
          </button>
        )}

        <button
          type="button"
          onClick={onRemove}
          title={removeLabel}
          aria-label={removeLabel}
          className={actionClass}>
          <X className="size-3.5" />
        </button>
      </div>
    </motion.div>
  );
}
