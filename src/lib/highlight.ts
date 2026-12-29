import hljs from "highlight.js/lib/common";

function escapeHtml(code: string): string {
  return code
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Bahasa dikenal → highlight spesifik. Bahasa tak dikenal / "text" →
 * escape saja, TANPA highlightAuto: highlightAuto mencoba semua bahasa
 * terdaftar (termahal) dan hasilnya pun sering salah tebak untuk teks
 * biasa. Saat streaming pemanggil tidak memanggil ini sama sekali.
 */
export const highlightCode = (code: string, lang: string) => {
  if (lang && lang !== "text" && hljs.getLanguage(lang)) {
    try {
      return hljs.highlight(code, { language: lang }).value;
    } catch {}
  }
  return escapeHtml(code);
};
