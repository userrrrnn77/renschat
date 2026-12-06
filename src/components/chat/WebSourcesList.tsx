import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  webSourceHostname,
  webSourceStatus,
  type NormalizedWebSource,
  type WebSourceStatus,
} from "../../lib/webSources";

interface DisplayGroup {
  key: string;
  title: string;
  url: string;
  ids: string[];
  primaryStatus: WebSourceStatus;
}

export function groupByFinalUrl(sources: NormalizedWebSource[]): DisplayGroup[] {
  const map = new Map<string, DisplayGroup>();
  const order: string[] = [];

  for (const source of sources) {
    const status = webSourceStatus(source);
    const existing = map.get(source.url);
    if (existing) {
      existing.ids.push(source.id);
      // "read" menang jika URL yang sama dicapai via beberapa hop dan
      // minimal satu hop berhasil.
      if (status === "read") existing.primaryStatus = "read";
      if (!existing.title && source.title) existing.title = source.title;
      continue;
    }
    map.set(source.url, {
      key: source.url,
      title: source.title,
      url: source.url,
      ids: [source.id],
      primaryStatus: status,
    });
    order.push(source.url);
  }

  const groups = order.map((key) => map.get(key)!);
  // Sumber "read" lebih relevan; taruh di depan.
  groups.sort((a, b) => {
    const aRead = a.primaryStatus === "read" ? 0 : 1;
    const bRead = b.primaryStatus === "read" ? 0 : 1;
    return aRead - bRead;
  });
  return groups;
}

export function WebSourcesList({ sources }: { sources: NormalizedWebSource[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const groups = useMemo(() => groupByFinalUrl(sources), [sources]);
  const visible = expanded ? groups : groups.slice(0, 4);

  return (
    <section aria-label={t("webResearch.sources")} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{t("webResearch.sources")}</h3>
      <ul className="space-y-1">
        {visible.map((group) => {
          const host = webSourceHostname(group.url);
          const isRead = group.primaryStatus === "read";
          const label =
            group.ids.length > 1
              ? group.ids.map((id) => `[${id}]`).join(" ")
              : `[${group.ids[0]}]`;
          const title = group.title.trim() || host;
          const body = (
            <>
              <span className={isRead ? "text-accent" : "text-muted"}>
                {label} {title}
              </span>
              <span className="ml-2 text-xs text-muted">{host}</span>
              {!isRead && (
                <span className="ml-2 text-xs italic text-muted">
                  · {t(`webResearch.status.${group.primaryStatus}`)}
                </span>
              )}
            </>
          );
          return (
            <li key={group.key}>
              {isRead ? (
                <a
                  href={group.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded px-2 py-1 text-sm hover:bg-surface2 focus-visible:outline-accent wrap-anywhere"
                >
                  {body}
                </a>
              ) : (
                <div className="block rounded px-2 py-1 text-sm wrap-anywhere">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {groups.length > 4 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="rounded text-sm text-accent focus-visible:outline-accent"
        >
          {t(expanded ? "webResearch.less" : "webResearch.all")}
        </button>
      )}
    </section>
  );
}
