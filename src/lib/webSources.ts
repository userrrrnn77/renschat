export type WebSourceStatus = "read" | "found" | "failed" | "cancelled";

export interface NormalizedWebSource {
  id: string;
  title: string;
  url: string;
  /** Phase 10A — URL asal sebelum redirect (opsional). */
  originalUrl?: string;
  /** Phase 10A — status baca; undefined = pesan lama (dianggap "read"). */
  status?: WebSourceStatus;
  /** Phase 10A — nama provider pencarian (opsional). */
  provider?: string;
}

export function webSourceStatus(source: NormalizedWebSource): WebSourceStatus {
  return source.status ?? "read";
}

export function isCitableSource(source: NormalizedWebSource): boolean {
  return webSourceStatus(source) === "read";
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

  // ID stabil w1..wN. Jangan dedupe berdasarkan URL: dua ID dapat menunjuk
  // dokumen yang sama setelah redirect, dan keduanya harus tetap resolve
  // untuk sitasi [w1] / [w2]. Dedupe untuk tampilan dilakukan di
  // WebSourcesList berdasarkan URL final.
  const seenIds = new Set<string>();
  const out: NormalizedWebSource[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim() : "";
    const title = typeof rec.title === "string" ? rec.title : "";
    const url = typeof rec.url === "string" ? rec.url.trim() : "";
    const originalUrl =
      typeof rec.originalUrl === "string" ? rec.originalUrl.trim() : "";
    const rawStatus = typeof rec.status === "string" ? rec.status : "";
    const provider =
      typeof rec.provider === "string" ? rec.provider.trim() : "";

    if (!/^w[1-9]\d*$/.test(id) || seenIds.has(id)) continue;
    if (!isPublicHttpUrl(url)) continue;
    seenIds.add(id);

    const status: WebSourceStatus | undefined =
      rawStatus === "read" ||
      rawStatus === "found" ||
      rawStatus === "failed" ||
      rawStatus === "cancelled"
        ? rawStatus
        : undefined;

    out.push({
      id,
      title,
      url,
      ...(originalUrl && isPublicHttpUrl(originalUrl)
        ? { originalUrl }
        : {}),
      ...(status ? { status } : {}),
      ...(provider ? { provider } : {}),
    });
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
  // Hanya sumber "read" yang boleh dijadikan tautan. Sumber "failed"/
  // "cancelled"/"found" tetap tampil di daftar, tetapi sitasi [wN] untuk
  // mereka tidak akan diubah menjadi link.
  const byId = new Map(
    sources
      .filter((source) => isCitableSource(source))
      .map((source) => [source.id, source]),
  );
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

export interface WebSourceDomainGroup {
  /** Domain ternormalisasi: lowercase, tanpa www., tanpa titik akhir. */
  domain: string;
  title: string;
  /** URL representatif (sumber read pertama, atau yang pertama). */
  url: string;
  ids: string[];
  count: number;
  primaryStatus: WebSourceStatus;
}

export function normalizeWebDomain(url: string): string {
  return webSourceHostname(url)
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/\.$/, "");
}

/**
 * Dedup chip sitasi per domain ternormalisasi (bukan per URL): lima
 * halaman dari domain yang sama = satu chip dengan hitungan. Id sitasi
 * semua dipertahankan agar [wN] tetap terpetakan.
 */
export function groupWebSourcesByDomain(
  sources: NormalizedWebSource[],
): WebSourceDomainGroup[] {
  const map = new Map<string, WebSourceDomainGroup>();
  const order: string[] = [];
  for (const source of sources) {
    const domain = normalizeWebDomain(source.url);
    if (!domain) continue;
    const status = webSourceStatus(source);
    const existing = map.get(domain);
    if (existing) {
      existing.ids.push(source.id);
      existing.count = existing.ids.length;
      if (status === "read" && existing.primaryStatus !== "read") {
        existing.primaryStatus = "read";
        existing.url = source.url;
        if (source.title) existing.title = source.title;
      } else if (!existing.title && source.title) {
        existing.title = source.title;
      }
      continue;
    }
    map.set(domain, {
      domain,
      title: source.title,
      url: source.url,
      ids: [source.id],
      count: 1,
      primaryStatus: status,
    });
    order.push(domain);
  }
  const groups = order.map((key) => map.get(key)!);
  groups.sort((a, b) => {
    const aRead = a.primaryStatus === "read" ? 0 : 1;
    const bRead = b.primaryStatus === "read" ? 0 : 1;
    return aRead - bRead;
  });
  return groups;
}

/**
 * Daftar utama hanya grup yang benar-benar tersitasi di jawaban dan
 * terbaca, bila data sitasi tersedia; sisanya di balik "tampilkan
 * semua". Tanpa data sitasi, grup read adalah daftar utama. Bila
 * penyaringan mengosongkan daftar padahal ada grup read, grup read
 * tetap ditampilkan (jangan sembunyikan semua sumber).
 */
export function splitWebSourceGroups(
  groups: WebSourceDomainGroup[],
  citedIds: readonly string[] | undefined,
): { main: WebSourceDomainGroup[]; rest: WebSourceDomainGroup[] } {
  const cited = new Set(citedIds ?? []);
  const isMain = (g: WebSourceDomainGroup): boolean =>
    g.primaryStatus === "read" &&
    (cited.size === 0 || g.ids.some((id) => cited.has(id)));
  let main = groups.filter(isMain);
  if (main.length === 0) {
    main = groups.filter((g) => g.primaryStatus === "read");
  }
  const mainSet = new Set(main);
  return { main, rest: groups.filter((g) => !mainSet.has(g)) };
}
