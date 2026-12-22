// src/lib/markdownChunks.ts
//
// Memecah markdown streaming jadi chunk yang stabil + ekor aktif.
// Selama streaming teks hanya bertambah di akhir, jadi semua chunk
// kecuali terakhir tidak pernah berubah dan bisa di-memo; hanya
// ekor yang di-reparse per flush. Tanpa ini, jawaban panjang
// di-reparse penuh tiap frame (O(n^2)).
//
// Pemecahan konservatif: hanya pada baris kosong di luar code fence,
// dan tidak memisahkan baris dari lanjutan list/tabel/blockquote.

const CONTINUATION = /^\s*(?:[-*+]|\d+[.)])\s|^\s*\|/;

export function splitMarkdownChunks(source: string): string[] {
  if (source.length < 4000) return [source];

  const lines = source.split("\n");
  const chunks: string[] = [];
  let current: string[] = [];
  let currentChars = 0;
  let flushedChars = 0;
  let inFence = false;

  const flush = (): void => {
    if (current.length > 0) {
      chunks.push(current.join("\n"));
      flushedChars += currentChars;
      current = [];
      currentChars = 0;
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    current.push(line);
    currentChars += line.length + 1;

    if (inFence || line.trim() !== "" || currentChars < 2000) continue;
    // Baris kosong: kandidat batas chunk, kecuali baris berikutnya
    // adalah lanjutan list/tabel (memisahkannya merusak struktur).
    const next = lines[i + 1] ?? "";
    if (CONTINUATION.test(next)) continue;
    // Jangan jadikan chunk terakhir terlalu kecil saat streaming:
    // sisakan ekor untuk terus tumbuh.
    const remaining = source.length - flushedChars - currentChars;
    if (remaining < 1000) continue;
    flush();
  }
  flush();
  return chunks.length > 0 ? chunks : [source];
}
