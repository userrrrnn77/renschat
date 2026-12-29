import { useState, useMemo } from "react";
import { FileText } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUIStore } from "../../store/uiStore";
import type { SourceRef } from "../../types";
import { api } from "../../lib/api";
import { Spinner } from "../ui/Spinner";

const MAX_VISIBLE = 6;

export function SourcesList({ sources }: { sources: SourceRef[] }) {
  const { t } = useTranslation();
  const openPreview = useUIStore((s) => s.openPreview);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  // Deduplikasi: kalau ada 5 chunk dari file yang sama, UI cukup
  // menampilkan 1 chip file itu, dengan hitungan chunk-nya.
  const uniqueSources = useMemo(() => {
    const byFile = new Map<string, { source: SourceRef; count: number }>();
    for (const s of sources) {
      const existing = byFile.get(s.fileId);
      if (existing) existing.count += 1;
      else byFile.set(s.fileId, { source: s, count: 1 });
    }
    return [...byFile.values()];
  }, [sources]);

  if (uniqueSources.length === 0) return null;

  const visible = expanded
    ? uniqueSources
    : uniqueSources.slice(0, MAX_VISIBLE);
  const overflow = uniqueSources.length - visible.length;

  const handleOpen = async (src: SourceRef): Promise<void> => {
    if (loadingId) return;
    setLoadingId(src.fileId);
    try {
      // Fetch metadata dulu biar tau ini PDF, gambar, atau teks
      const meta = await api.files.get(src.fileId);
      openPreview({
        type: "file",
        fileId: src.fileId,
        name: meta.name,
        mime: meta.mime,
        size: meta.size,
        version: meta.version,
        preview: meta.mime.startsWith("image/")
          ? "image"
          : meta.mime === "application/pdf"
            ? "pdf"
            : "text",
      });
    } catch {
      // Fallback
      openPreview({
        type: "file",
        fileId: src.fileId,
        name: src.name,
        mime: "text/plain",
        size: 0,
        version: 1,
        preview: "text",
      });
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <section aria-label={t("chat.fileSources")} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{t("chat.fileSources")}</h3>
      <div className="flex flex-wrap gap-2">
        {visible.map(({ source: s, count }) => (
          <button
            key={`${s.fileId}-${s.idx}-${s.n}`}
            type="button"
            onClick={() => handleOpen(s)}
            disabled={loadingId === s.fileId}
            title={s.snippet}
            className="inline-flex max-w-72 items-center gap-1.5 rounded-full border border-line bg-surface2 px-2.5 py-1 text-xs transition-colors hover:bg-line">
            {loadingId === s.fileId ? (
              <Spinner className="w-3 h-3" />
            ) : (
              <FileText className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
            )}
            <span className="font-mono text-[10px] bg-accent/20 text-accent px-1 rounded shrink-0">
              [{s.n}]
            </span>
            <span className="truncate">{s.name}</span>
            {count > 1 && (
              <span className="shrink-0 rounded-full bg-surface px-1.5 text-[10px] tabular-nums text-muted">
                ×{count}
              </span>
            )}
          </button>
        ))}
        {(overflow > 0 || expanded) && uniqueSources.length > MAX_VISIBLE && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="inline-flex items-center rounded-full border border-line px-2.5 py-1 text-xs text-accent transition-colors hover:bg-surface2">
            {expanded
              ? t("webResearch.less")
              : t("chat.moreSources", { count: overflow })}
          </button>
        )}
      </div>
    </section>
  );
}
