import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  groupWebSourcesByDomain,
  splitWebSourceGroups,
  webSourceStatus,
  type NormalizedWebSource,
  type WebSourceDomainGroup,
  type WebSourceStatus,
} from "../../lib/webSources";

interface DisplayGroup {
  key: string;
  title: string;
  url: string;
  ids: string[];
  primaryStatus: WebSourceStatus;
}

/** Dipertahankan untuk pemanggil/tes lama; tampilan memakai dedup domain. */
export function groupByFinalUrl(sources: NormalizedWebSource[]): DisplayGroup[] {
  const map = new Map<string, DisplayGroup>();
  const order: string[] = [];

  for (const source of sources) {
    const status = webSourceStatus(source);
    const existing = map.get(source.url);
    if (existing) {
      existing.ids.push(source.id);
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
  groups.sort((a, b) => {
    const aRead = a.primaryStatus === "read" ? 0 : 1;
    const bRead = b.primaryStatus === "read" ? 0 : 1;
    return aRead - bRead;
  });
  return groups;
}

function SourceChip({ group }: { group: WebSourceDomainGroup }) {
  const { t } = useTranslation();
  const isRead = group.primaryStatus === "read";
  const label = group.ids.map((id) => "[" + id + "]").join(" ");
  const title = group.title.trim();
  // Inisial lokal, bukan favicon Google: domain yang dibaca user tidak
  // bocor ke pihak ketiga hanya karena chip dirender.
  const initial = (group.domain[0] ?? "?").toUpperCase();

  const inner = (
    <>
      <span
        aria-hidden="true"
        className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-accent/15 text-[10px] font-semibold text-accent"
      >
        {initial}
      </span>
      <span className="max-w-36 truncate font-medium">{group.domain}</span>
      {title && title !== group.domain && (
        <span className="max-w-48 truncate text-muted">{title}</span>
      )}
      {group.count > 1 && (
        <span className="shrink-0 rounded-full bg-surface px-1.5 text-[10px] tabular-nums text-muted">
          ×{group.count}
        </span>
      )}
      {!isRead && (
        <span className="shrink-0 text-[10px] text-muted">
          {t("webResearch.status." + group.primaryStatus)}
        </span>
      )}
    </>
  );

  const className =
    "inline-flex max-w-full items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs transition-colors " +
    (isRead
      ? "bg-surface2 text-ink hover:bg-line focus-visible:outline-accent"
      : "text-muted opacity-70");

  const ariaLabel =
    label + " " + (title || group.domain) + " (" + group.domain + ")";

  return isRead ? (
    <a
      href={group.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      title={title || group.domain}
      className={className}
    >
      {inner}
    </a>
  ) : (
    <span tabIndex={0} aria-label={ariaLabel} className={className}>
      {inner}
    </span>
  );
}

export function WebSourcesList({
  sources,
  citedIds,
}: {
  sources: NormalizedWebSource[];
  citedIds?: readonly string[];
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const groups = useMemo(() => groupWebSourcesByDomain(sources), [sources]);
  const { main, rest } = useMemo(
    () => splitWebSourceGroups(groups, citedIds),
    [groups, citedIds],
  );
  const visibleMain = expanded ? main : main.slice(0, 8);
  const hiddenCount = Math.max(0, main.length - 8) + rest.length;

  if (groups.length === 0) return null;

  return (
    <section aria-label={t("webResearch.sources")} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{t("webResearch.sources")}</h3>
      <ul className="flex flex-wrap gap-1.5">
        {visibleMain.map((group) => (
          <li key={group.domain} className="min-w-0">
            <SourceChip group={group} />
          </li>
        ))}
        {expanded &&
          rest.map((group) => (
            <li key={group.domain} className="min-w-0">
              <SourceChip group={group} />
            </li>
          ))}
        {hiddenCount > 0 && (
          <li>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              className="inline-flex items-center rounded-full border border-line px-2.5 py-1 text-xs text-accent transition-colors hover:bg-surface2 focus-visible:outline-accent"
            >
              {expanded
                ? t("webResearch.less")
                : "+" + hiddenCount + " " + t("webResearch.all")}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
