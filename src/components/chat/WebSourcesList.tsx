import { useState } from "react";
import { useTranslation } from "react-i18next";
import { webSourceHostname, type NormalizedWebSource } from "../../lib/webSources";

export function WebSourcesList({ sources }: { sources: NormalizedWebSource[] }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? sources : sources.slice(0, 4);
  return (
    <section aria-label={t("webResearch.sources")} className="min-w-0 space-y-2">
      <h3 className="text-sm font-semibold">{t("webResearch.sources")}</h3>
      <ul className="space-y-1">
        {visible.map(source => {
          const host = webSourceHostname(source.url);
          return (
            <li key={source.id}>
              <a href={source.url} target="_blank" rel="noopener noreferrer"
                className="block rounded px-2 py-1 text-sm hover:bg-surface2 focus-visible:outline-accent [overflow-wrap:anywhere]">
                <span className="text-accent">[{source.id}] {source.title.trim() || host}</span>
                <span className="ml-2 text-xs text-muted">{host}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {sources.length > 4 && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
          className="rounded text-sm text-accent focus-visible:outline-accent">
          {t(expanded ? "webResearch.less" : "webResearch.all")}
        </button>
      )}
    </section>
  );
}
