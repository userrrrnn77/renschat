export interface NormalizedWebSource {
  id: string;
  title: string;
  url: string;
}

export function isPublicHttpUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;

  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[")) {
    // Accept global unicast literals only, excluding documentation and transition ranges.
    return /^\[[23][0-9a-f]{3}:/.test(host) &&
      !/^\[(?:2002:|2001:(?:0:|:|db8:))/.test(host);
  }
  if (!host.includes(".") || /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)$/.test(host)) return false;
  if (/^\d+(?:\.\d+){3}$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))) return false;
  }
  return true;
}

export function normalizeWebSources(
  raw: unknown,
): NormalizedWebSource[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const seenUrls = new Set<string>();
  const out: NormalizedWebSource[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const title = typeof rec.title === "string" ? rec.title : "";
    const url = typeof rec.url === "string" ? rec.url.trim() : "";

    if (!/^w[1-9]\d*$/.test(id) || out.some(source => source.id === id) || !isPublicHttpUrl(url) || seenUrls.has(url)) continue;
    seenUrls.add(url);
    out.push({ id, title, url });
  }

  return out.length > 0 ? out : undefined;
}

export function webSourceHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

interface MarkdownNode {
  type: string;
  value?: string;
  url?: string;
  title?: string;
  children?: MarkdownNode[];
}

// Transform prose nodes only. Code spans, code fences and existing links stay intact.
export function citationPlugin(sources: NormalizedWebSource[]) {
  const byId = new Map(sources.map(source => [source.id, source]));
  function visit(node: MarkdownNode): void {
    if (!node.children || ["link", "linkReference", "code", "inlineCode"].includes(node.type)) return;
    node.children = node.children.flatMap(child => {
      if (child.type !== "text" || !child.value) {
        visit(child);
        return [child];
      }
      const value = child.value;
      const nodes: MarkdownNode[] = [];
      let start = 0;
      for (const match of value.matchAll(/\[(w\d+)\]/g)) {
        const source = byId.get(match[1]);
        if (!source) continue;
        if (match.index > start) nodes.push({ type: "text", value: value.slice(start, match.index) });
        nodes.push({ type: "link", url: source.url, title: source.title,
          children: [{ type: "text", value: match[0] }] });
        start = match.index + match[0].length;
      }
      if (!nodes.length) return [child];
      if (start < value.length) nodes.push({ type: "text", value: value.slice(start) });
      return nodes;
    });
  }
  return () => visit;
}
