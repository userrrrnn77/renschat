# Phase 4 — FE CSP & Source Inventory

## Inventaris sumber dokumen FE

| Kebutuhan | Sumber (path/simbol) | Origin | Direktif CSP |
| --- | --- | --- | --- |
| API JSON | `src/lib/api.ts` — `API_BASE = import.meta.env.VITE_API_BASE_URL || ""`; `fetchApiResponse` → `${API_BASE}/api${path}` | same-origin default; override env tidak ditebak | `connect-src` |
| SSE chat | jalur streaming memakai basis API yang sama | same-origin default | `connect-src` |
| R2 presigned PUT | `PresignResponse.uploadUrl` (`src/lib/api.ts`) | origin R2/tenant dari backend — belum diketahui | `connect-src` (report-only melaporkan) |
| Media/signed GET | `api.files.url` → `MediaUrlResponse.url`; `useFilePreview` memakai `blob:` untuk file lokal | signed URL origin belum diketahui; `blob:` untuk lokal | `img-src` / `media-src` / `connect-src` |
| Gambar statis | `index.html` `/favicon.ico`, `/og-image.png` | self | `img-src 'self'` |
| Font | `@fontsource-variable/*` diimpor CSS, di-emit Vite ke `/assets/*.woff2` | self | `font-src 'self'` |
| PDF worker | `src/lib/pdfjs.ts` — `pdfjs-dist/build/pdf.worker.min.mjs?url` | self (`/assets/pdf.worker-*.mjs`); fallback `blob:` | `worker-src 'self' blob:` |
| Blob viewer | `src/components/preview/FilePreviewPanel.tsx` — `URL.createObjectURL` untuk iframe PDF; `PdfViewer` canvas | `blob:` | `frame-src` / `child-src` `blob:` |
| Office preview | `OfficePdfViewer` → `useOfficePdf` → `PdfViewer url` | signed/blob — belum diketahui | `frame-src blob:`, `connect-src` |
| Inline script | `index.html` theme init + JSON-LD | inline | `script-src 'unsafe-inline'` (report-only); promosi via hash/external |

Catatan: origin tenant/R2 tidak ditebak. Report-only di preview dipakai untuk menemukan origin aktual lewat Console browser.

## Temuan highlight & locale

- **Highlight**: `src/lib/highlight.ts` memakai `highlight.js`; output di-inject lewat `dangerouslySetInnerHTML` di `src/components/blocks/CodeBlockView.tsx` dan `src/components/preview/FilePreviewPanel.tsx`. `highlight.js` meng-escape teks kode, jadi markup literal tampil sebagai teks. Dikunci oleh `tests/highlight.test.ts`.
- **Locale**: `src/pages/StaticPages.tsx` (`LegalLayout`, `FaqPage`) meng-inject `t("static.*.content")` / item FAQ lewat `dangerouslySetInnerHTML`. Tidak ada `i18next-http-backend` di `package.json`; resource locale di-bundle saat build → tepercaya. Jika nanti locale di-fetch dari jaringan, wajib disanitasi sebelum inject.
- **Link sitasi**: `src/components/ui/Markdown.tsx` merender `a` dengan `rel="noopener noreferrer"`; transform protokol mengandalkan default `react-markdown` + `sanitizeAssistantText`. File `src/lib/webSources.ts` dan `src/lib/sanitizeAssistantText.ts` belum disertakan — perlu path tersebut untuk verifikasi final skema `href` sitasi.

## Langkah promosi report-only → enforced

1. Deploy preview dengan header `Content-Security-Policy-Report-Only` (lihat `vercel.json`).
2. Buka Console browser di preview. Jalankan: chat streaming, code block berisi markup literal, Markdown/link, halaman `/faq`, preview PDF, preview Office.
3. Kumpulkan pelanggaran `[Report Only]`. Tambahkan hanya origin yang benar-benar muncul (mis. host media R2, origin API/SSE bila `VITE_API_BASE_URL` menunjuk origin lain) ke `connect-src` / `img-src` / `media-src` / `frame-src`. Jangan menebak host tenant.
4. Untuk inline script `index.html`: pindahkan ke file eksternal atau tambahkan hash `sha256-...` ke `script-src`; baru hapus `'unsafe-inline'`. Untuk style, konfirmasi kebutuhan `style-src-attr`; pertahankan `'unsafe-inline'` hanya bila diperlukan.
5. Ulangi smoke test dengan report-only; Console harus bersih untuk flow di atas.
6. Ganti key header menjadi `Content-Security-Policy` (enforced) di `vercel.json`, deploy preview, ulangi smoke test. Jika bersih, promosikan ke production.
7. Jangan ubah `headers` cache `/assets/(.*)` dan `rewrites` SPA; `tests/vercel-config.test.ts` menjaganya.