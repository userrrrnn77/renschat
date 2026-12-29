// src/lib/toolLabels.ts

export type ToolProgressStatus = "running" | "ok" | "error";

export type ToolCategory =
  | "image"
  | "video"
  | "search"
  | "attachment_search"
  | "attachment_read"
  | "pdf"
  | "image_read"
  | "file"
  | "ui"
  | "web"
  | "command"
  | "workspace_write"
  | "workspace_read"
  | "workspace_run"
  | "workspace_list"
  | "workspace_diff"
  | "workspace_import"
  | "workspace_publish"
  | "workspace_save"
  | "workspace_export"
  | "generic";

export type ToolActionStatus = "running" | "done" | "error" | "stopped";

const CATEGORY_BY_TOOL: Record<string, ToolCategory> = {
  generate_image: "image",
  generate_video_cosmos: "video",
  generate_video_python: "video",
  search_attachment: "attachment_search",
  read_attachment: "attachment_read",
  inspect_image: "image_read",
  create_file: "file",
  present_files: "file",
  generate_pdf: "pdf",
  render_table: "ui",
  render_chart: "ui",
  render_card: "ui",
  render_choices: "ui",
  web_scrape: "web",
  run_command: "command",
  workspace_write: "workspace_write",
  workspace_read: "workspace_read",
  workspace_check: "workspace_run",
  workspace_list: "workspace_list",
  workspace_diff: "workspace_diff",
  workspace_import: "workspace_import",
  workspace_publish: "workspace_publish",
  workspace_save_to_project: "workspace_save",
  workspace_export_zip: "workspace_export",
  workspace_patch: "workspace_write",
};

export function getToolCategory(name: string): ToolCategory {
  return CATEGORY_BY_TOOL[name] ?? "generic";
}

interface LabelPair {
  running: string;
  done: string;
  error: string;
  stopped: string;
}

const ID_LABELS: Record<ToolCategory, LabelPair> = {
  workspace_write: {
    running: "Menulis {{subject}}…",
    done: "Menulis {{subject}}",
    error: "Gagal menulis {{subject}}",
    stopped: "Penulisan {{subject}} dihentikan",
  },
  workspace_read: {
    running: "Membaca {{subject}}…",
    done: "Membaca {{subject}}",
    error: "Gagal membaca {{subject}}",
    stopped: "Pembacaan {{subject}} dihentikan",
  },
  workspace_run: {
    running: "Menjalankan {{subject}}…",
    done: "Menjalankan {{subject}}",
    error: "Gagal menjalankan {{subject}}",
    stopped: "Perintah {{subject}} dihentikan",
  },
  workspace_list: {
    running: "Membuka {{subject}}…",
    done: "Membuka {{subject}}",
    error: "Gagal membuka {{subject}}",
    stopped: "Pembukaan {{subject}} dihentikan",
  },
  workspace_diff: {
    running: "Memeriksa {{subject}}…",
    done: "Memeriksa {{subject}}",
    error: "Gagal memeriksa {{subject}}",
    stopped: "Pemeriksaan {{subject}} dihentikan",
  },
  workspace_import: {
    running: "Mengimpor {{subject}}…",
    done: "Mengimpor {{subject}}",
    error: "Gagal mengimpor {{subject}}",
    stopped: "Impor {{subject}} dihentikan",
  },
  workspace_publish: {
    running: "Menyajikan {{subject}}…",
    done: "Menyajikan {{subject}}",
    error: "Gagal menyajikan {{subject}}",
    stopped: "Penyajian {{subject}} dihentikan",
  },
  workspace_save: {
    running: "Menyimpan {{subject}} ke proyek…",
    done: "Menyimpan {{subject}} ke proyek",
    error: "Gagal menyimpan {{subject}} ke proyek",
    stopped: "Penyimpanan {{subject}} dihentikan",
  },
  workspace_export: {
    running: "Mengekspor {{subject}}…",
    done: "Mengekspor {{subject}}",
    error: "Gagal mengekspor {{subject}}",
    stopped: "Ekspor {{subject}} dihentikan",
  },
  image: {
    running: "Sedang membuat {{subject}}…",
    done: "Membuat {{subject}}",
    error: "Gagal membuat {{subject}}",
    stopped: "Pembuatan {{subject}} dihentikan",
  },
  video: {
    running: "Sedang membuat {{subject}}…",
    done: "Membuat {{subject}}",
    error: "Gagal membuat {{subject}}",
    stopped: "Pembuatan {{subject}} dihentikan",
  },
  search: {
    running: "Mencari {{subject}}…",
    done: "Mencari {{subject}}",
    error: "Gagal mencari {{subject}}",
    stopped: "Pencarian {{subject}} dihentikan",
  },
  attachment_search: {
    running: "Mencari {{subject}} di lampiran…",
    done: "Mencari {{subject}} di lampiran",
    error: "Gagal mencari {{subject}} di lampiran",
    stopped: "Pencarian {{subject}} dihentikan",
  },
  attachment_read: {
    running: "Membaca lampiran {{subject}}…",
    done: "Membaca lampiran {{subject}}",
    error: "Gagal membaca lampiran {{subject}}",
    stopped: "Pembacaan lampiran {{subject}} dihentikan",
  },
  pdf: {
    running: "Menyiapkan {{subject}}…",
    done: "Menyiapkan {{subject}}",
    error: "Gagal menyiapkan {{subject}}",
    stopped: "Penyiapan {{subject}} dihentikan",
  },
  image_read: {
    running: "Memeriksa {{subject}}…",
    done: "Memeriksa {{subject}}",
    error: "Gagal memeriksa {{subject}}",
    stopped: "Pemeriksaan {{subject}} dihentikan",
  },
  file: {
    running: "Menyiapkan {{subject}}…",
    done: "Menyiapkan {{subject}}",
    error: "Gagal menyiapkan {{subject}}",
    stopped: "Penyiapan {{subject}} dihentikan",
  },
  ui: {
    running: "Menyusun {{subject}}…",
    done: "Menyusun {{subject}}",
    error: "Gagal menyusun {{subject}}",
    stopped: "Penyusunan {{subject}} dihentikan",
  },
  web: {
    running: "Membaca {{subject}}…",
    done: "Membaca {{subject}}",
    error: "Gagal membaca {{subject}}",
    stopped: "Pembacaan {{subject}} dihentikan",
  },
  command: {
    running: "Memproses…",
    done: "Selesai diproses",
    error: "Proses gagal",
    stopped: "Proses dihentikan",
  },
  generic: {
    running: "Memproses…",
    done: "Selesai diproses",
    error: "Proses gagal",
    stopped: "Proses dihentikan",
  },
};

const EN_LABELS: Record<ToolCategory, LabelPair> = {
  workspace_write: {
    running: "Writing {{subject}}…",
    done: "Writing {{subject}}",
    error: "Failed to write {{subject}}",
    stopped: "Stopped writing {{subject}}",
  },
  workspace_read: {
    running: "Reading {{subject}}…",
    done: "Reading {{subject}}",
    error: "Failed to read {{subject}}",
    stopped: "Stopped reading {{subject}}",
  },
  workspace_run: {
    running: "Running {{subject}}…",
    done: "Running {{subject}}",
    error: "Failed to run {{subject}}",
    stopped: "Stopped {{subject}}",
  },
  workspace_list: {
    running: "Listing {{subject}}…",
    done: "Listing {{subject}}",
    error: "Failed to list {{subject}}",
    stopped: "Stopped listing {{subject}}",
  },
  workspace_diff: {
    running: "Comparing {{subject}}…",
    done: "Comparing {{subject}}",
    error: "Failed to compare {{subject}}",
    stopped: "Stopped comparing {{subject}}",
  },
  workspace_import: {
    running: "Importing {{subject}}…",
    done: "Importing {{subject}}",
    error: "Failed to import {{subject}}",
    stopped: "Stopped importing {{subject}}",
  },
  workspace_publish: {
    running: "Publishing {{subject}}…",
    done: "Publishing {{subject}}",
    error: "Failed to publish {{subject}}",
    stopped: "Stopped publishing {{subject}}",
  },
  workspace_save: {
    running: "Saving {{subject}} to project…",
    done: "Saving {{subject}} to project",
    error: "Failed to save {{subject}} to project",
    stopped: "Stopped saving {{subject}}",
  },
  workspace_export: {
    running: "Exporting {{subject}}…",
    done: "Exporting {{subject}}",
    error: "Failed to export {{subject}}",
    stopped: "Stopped exporting {{subject}}",
  },
  image: {
    running: "Creating {{subject}}…",
    done: "Creating {{subject}}",
    error: "Failed to create {{subject}}",
    stopped: "Image creation stopped",
  },
  video: {
    running: "Creating {{subject}}…",
    done: "Creating {{subject}}",
    error: "Failed to create {{subject}}",
    stopped: "Video creation stopped",
  },
  search: {
    running: "Searching for {{subject}}…",
    done: "Searching for {{subject}}",
    error: "Failed to search for {{subject}}",
    stopped: "Search stopped",
  },
  attachment_search: {
    running: "Searching {{subject}} in attachments…",
    done: "Searching {{subject}} in attachments",
    error: "Failed to search {{subject}} in attachments",
    stopped: "Attachment search stopped",
  },
  attachment_read: {
    running: "Reading the attachment {{subject}}…",
    done: "Reading the attachment {{subject}}",
    error: "Failed to read the attachment {{subject}}",
    stopped: "Attachment reading stopped",
  },
  pdf: {
    running: "Preparing {{subject}}…",
    done: "Preparing {{subject}}",
    error: "Failed to prepare {{subject}}",
    stopped: "PDF preparation stopped",
  },
  image_read: {
    running: "Inspecting {{subject}}…",
    done: "Inspecting {{subject}}",
    error: "Failed to inspect {{subject}}",
    stopped: "Image inspection stopped",
  },
  file: {
    running: "Preparing {{subject}}…",
    done: "Preparing {{subject}}",
    error: "Failed to prepare {{subject}}",
    stopped: "File preparation stopped",
  },
  ui: {
    running: "Building {{subject}}…",
    done: "Building {{subject}}",
    error: "Failed to build {{subject}}",
    stopped: "View build stopped",
  },
  web: {
    running: "Reading {{subject}}…",
    done: "Reading {{subject}}",
    error: "Failed to read {{subject}}",
    stopped: "Page reading stopped",
  },
  command: {
    running: "Working on it…",
    done: "Done",
    error: "Processing failed",
    stopped: "Processing stopped",
  },
  generic: {
    running: "Working on it…",
    done: "Done",
    error: "Processing failed",
    stopped: "Processing stopped",
  },
};

/**
 * Fallback noun used when a step has no `subject` — replaces `{{subject}}`
 * so labels like "Menulis {{subject}}" become "Menulis file".
 */
const DEFAULT_SUBJECT: Record<ToolCategory, { id: string; en: string }> = {
  workspace_write: { id: "file", en: "file" },
  workspace_read: { id: "file", en: "file" },
  workspace_run: { id: "perintah", en: "command" },
  workspace_list: { id: "daftar file", en: "file list" },
  workspace_diff: { id: "perubahan", en: "changes" },
  workspace_import: { id: "file", en: "file" },
  workspace_publish: { id: "file", en: "file" },
  workspace_save: { id: "file", en: "file" },
  workspace_export: { id: "ZIP", en: "ZIP" },
  image: { id: "gambar", en: "image" },
  video: { id: "video", en: "video" },
  search: { id: "informasi", en: "information" },
  attachment_search: { id: "", en: "" },
  attachment_read: { id: "", en: "" },
  pdf: { id: "PDF", en: "PDF" },
  image_read: { id: "gambar", en: "the image" },
  file: { id: "file", en: "file" },
  ui: { id: "tampilan", en: "view" },
  web: { id: "halaman", en: "page" },
  command: { id: "perintah", en: "command" },
  generic: { id: "proses", en: "process" },
};

const COUNT_LABELS: Record<
  ToolCategory,
  { id: string; en: string; enPlural: string }
> = {
  image: { id: "gambar", en: "image", enPlural: "images" },
  video: { id: "video", en: "video", enPlural: "videos" },
  search: { id: "pencarian", en: "lookup", enPlural: "lookups" },
  attachment_search: {
    id: "pencarian di lampiran",
    en: "attachment search",
    enPlural: "attachment searches",
  },
  attachment_read: {
    id: "pembacaan lampiran",
    en: "attachment read",
    enPlural: "attachment reads",
  },
  pdf: { id: "PDF", en: "PDF", enPlural: "PDFs" },
  image_read: {
    id: "pemeriksaan gambar",
    en: "image inspection",
    enPlural: "image inspections",
  },
  file: { id: "file", en: "file", enPlural: "files" },
  ui: { id: "tampilan", en: "view", enPlural: "views" },
  web: { id: "halaman", en: "page", enPlural: "pages" },
  command: { id: "perintah", en: "command", enPlural: "commands" },
  workspace_write: { id: "penulisan file", en: "file write", enPlural: "file writes" },
  workspace_read: { id: "pembacaan file", en: "file read", enPlural: "file reads" },
  workspace_run: { id: "perintah", en: "command", enPlural: "commands" },
  workspace_list: { id: "daftar file", en: "file listing", enPlural: "file listings" },
  workspace_diff: { id: "perbandingan", en: "comparison", enPlural: "comparisons" },
  workspace_import: { id: "impor", en: "import", enPlural: "imports" },
  workspace_publish: { id: "penyajian file", en: "file presentation", enPlural: "file presentations" },
  workspace_save: { id: "penyimpanan ke proyek", en: "project save", enPlural: "project saves" },
  workspace_export: { id: "ekspor", en: "export", enPlural: "exports" },
  generic: { id: "proses", en: "action", enPlural: "actions" },
};

const THINKING_ID = {
  running: "Sedang berpikir…",
  done: "Selesai berpikir",
  error: "Berpikir gagal",
  stopped: "Berpikir dihentikan",
} as const;

const THINKING_EN = {
  running: "Thinking…",
  done: "Finished thinking",
  error: "Thinking failed",
  stopped: "Thinking stopped",
} as const;

/**
 * Label progres generik. Tidak pernah memakai nama tool internal —
 * hanya kategori fungsi. `name` dipakai semata untuk klasifikasi.
 */
export function getToolProgressLabel(
  name: string,
  status: ToolProgressStatus,
  language: string | undefined,
): string {
  const category = getToolCategory(name);
  const table = language?.toLowerCase().startsWith("en")
    ? EN_LABELS
    : ID_LABELS;
  const pair = table[category];
  const english = Boolean(language?.toLowerCase().startsWith("en"));
  const fallback = DEFAULT_SUBJECT[category];
  const fill = (text: string): string =>
    text
      .replace(/\{\{subject\}\}/g, english ? fallback.en : fallback.id)
      .replace(/\s+/g, " ")
      .replace(/\s+…/g, "…")
      .trim();
  if (status === "error") return fill(pair.error);
  if (status === "ok") return fill(pair.done);
  return fill(pair.running);
}

export function getToolActionLabel(
  name: string,
  status: ToolActionStatus,
  language: string | undefined,
  subject?: string,
): string {
  const category = getToolCategory(name);
  const english = Boolean(language?.toLowerCase().startsWith("en"));
  const table = english ? EN_LABELS : ID_LABELS;
  const text = table[category][status];
  const fallback = DEFAULT_SUBJECT[category];
  const target = subject?.trim() || (english ? fallback.en : fallback.id);
  // Subject kosong (kategori yang template-nya sudah menyebut objek,
  // mis. attachment_search "Mencari {{subject}} di lampiran") tidak
  // boleh menyisakan spasi ganda / spasi sebelum ellipsis.
  return text
    .replace(/\{\{subject\}\}/g, target)
    .replace(/\s+/g, " ")
    .replace(/\s+…/g, "…")
    .trim();
}

export function getToolCategoryCountLabel(
  category: ToolCategory,
  count: number,
  language: string | undefined,
): string {
  const entry = COUNT_LABELS[category];
  if (language?.toLowerCase().startsWith("en")) {
    return `${count} ${count === 1 ? entry.en : entry.enPlural}`;
  }
  return `${count} ${entry.id}`;
}

export function getThinkingActionLabel(
  status: ToolActionStatus,
  language: string | undefined,
): string {
  const table = language?.toLowerCase().startsWith("en")
    ? THINKING_EN
    : THINKING_ID;
  return table[status];
}
