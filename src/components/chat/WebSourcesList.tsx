import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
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

function SourceChip({ group }: { group: DisplayGroup }) {
  const { t } = useTranslation();
  const [faviconOk, setFaviconOk] = useState(true);
  const host = webSourceHostname(group.url);
  const displayHost = host.replace(/^www\./, "");
  const isRead = group.primaryStatus === "read";
  const label = group.ids.map((id) => "[" + id + "]").join(" ");
  const title = group.title.trim() || host;

  const inner = (
    <>
      {faviconOk ? (
        <img
          src={
            "https://www.google.com/s2/favicons?domain=" +
            encodeURIComponent(host) +
            "&sz=64"
          }
          alt=""
          width={14}
          height={14}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFaviconOk(false)}
          className="h-3.5 w-3.5 shrink-0 rounded-[3px]"
        />
      ) : (
        <Globe className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
      )}
      <span className="max-w-40 truncate">{displayHost}</span>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-0 z-20 mb-2 hidden w-64 rounded-lg border border-line bg-surface2 p-2.5 text-left shadow-lg group-hover/chip:block group-focus-visible/chip:block"
      >
        <span className="block text-xs font-medium text-ink">
          {label} {title}
        </span>
        <span className="mt-1 block truncate text-[11px] text-muted">
          {host}
          {!isRead && " · " + t("webResearch.status." + group.primaryStatus)}
        </span>
      </span>
    </>
  );

  const className =
    "group/chip relative inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs transition-colors " +
    (isRead
      ? "bg-surface2 text-ink hover:bg-line focus-visible:outline-accent"
      : "text-muted opacity-70");

  return isRead ? (
    <a
      href={group.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label + " " + title + " (" + host + ")"}
      className={className}
    >
      {inner}
    </a>
  ) : (
    <span
      tabIndex={0}
      aria-label={label + " " + title + " (" + host + ")"}
      className={className}
    >
      {inner}
    </span>
  );
}

export function WebSourcesList({ sources }: { sources: NormalizedWebSource[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const groups = useMemo(() => groupByFinalUrl(sources), [sources]);
  const visible = expanded ? groups : groups.slice(0, 8);

  if (groups.length === 0) return null;

  return (
    <section aria-label={t("webResearch.sources")} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{t("webResearch.sources")}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {visible.map((group) => (
          <li key={group.key}>
            <SourceChip group={group} />
          </li>
        ))}
        {groups.length > 8 && (
          <li>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              className="inline-flex items-center rounded-full border border-line px-2.5 py-1 text-xs text-accent transition-colors hover:bg-surface2 focus-visible:outline-accent"
            >
              {expanded
                ? t("webResearch.less")
                : "+" + (groups.length - 8) + " " + t("webResearch.all")}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
