// src/lib/workspacePrune.ts
//
// Prune state panel workspace yang sebelumnya hanya aditif: job terminal
// lama, fileIdsByPath untuk file yang sudah hilang, dan pilihan checkbox
// untuk path yang tidak ada lagi tidak boleh menumpuk selamanya.

export interface PrunableJob {
  done: boolean;
  job: { id: string; queuedAt: string; finishedAt: string | null };
}

/**
 * Pertahankan semua job belum terminal (termasuk yang baru di-enqueue
 * lokal dan belum muncul di daftar server) + job terminal terbaru
 * sampai `maxTerminal`. Job terminal di luar daftar server (bila
 * daftar diberikan) dibuang.
 */
export function pruneJobs<T extends PrunableJob>(
  jobs: Record<string, T>,
  serverIds?: ReadonlySet<string>,
  maxTerminal = 5,
): Record<string, T> {
  const entries = Object.entries(jobs);
  const terminal = entries
    .filter(([, j]) => j.done && (!serverIds || serverIds.has(j.job.id)))
    .sort((a, b) =>
      (b[1].job.finishedAt ?? b[1].job.queuedAt).localeCompare(
        a[1].job.finishedAt ?? a[1].job.queuedAt,
      ),
    )
    .slice(0, Math.max(0, maxTerminal));
  const keep = new Set<string>([
    ...entries.filter(([, j]) => !j.done).map(([id]) => id),
    ...terminal.map(([id]) => id),
  ]);
  const out: Record<string, T> = {};
  for (const [id, job] of entries) {
    if (keep.has(id)) out[id] = job;
  }
  return out;
}

/** Buang entri record yang kuncinya bukan path file yang masih ada. */
export function pruneByPaths<V>(
  record: Record<string, V>,
  paths: readonly string[],
): Record<string, V> {
  const keep = new Set(paths);
  const out: Record<string, V> = {};
  for (const [key, value] of Object.entries(record)) {
    if (keep.has(key)) out[key] = value;
  }
  return out;
}

/**
 * Hasil job dianggap stale bila ada file workspace yang berubah setelah
 * job selesai: output console tidak lagi menggambarkan file saat ini.
 */
export function isJobResultStale(
  finishedAt: string | null,
  files: readonly { mtime: string }[],
): boolean {
  if (!finishedAt) return false;
  const finished = new Date(finishedAt).getTime();
  if (!Number.isFinite(finished)) return false;
  return files.some((f) => {
    const mtime = new Date(f.mtime).getTime();
    return Number.isFinite(mtime) && mtime > finished;
  });
}
