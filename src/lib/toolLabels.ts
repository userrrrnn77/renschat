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
  image: {
    running: "Sedang membuat gambar…",
    done: "Gambar selesai dibuat",
    error: "Gagal membuat gambar",
    stopped: "Pembuatan gambar dihentikan",
  },
  video: {
    running: "Sedang membuat video…",
    done: "Video selesai dibuat",
    error: "Gagal membuat video",
    stopped: "Pembuatan video dihentikan",
  },
  search: {
    running: "Sedang mencari informasi…",
    done: "Pencarian selesai",
    error: "Pencarian gagal",
    stopped: "Pencarian dihentikan",
  },
  attachment_search: {
    running: "Mencari di lampiran…",
    done: "Pencarian di lampiran selesai",
    error: "Gagal mencari di lampiran",
    stopped: "Pencarian di lampiran dihentikan",
  },
  attachment_read: {
    running: "Membaca lampiran…",
    done: "Lampiran selesai dibaca",
    error: "Gagal membaca lampiran",
    stopped: "Pembacaan lampiran dihentikan",
  },
  pdf: {
    running: "Menyiapkan PDF…",
    done: "PDF siap",
    error: "Gagal menyiapkan PDF",
    stopped: "Penyiapan PDF dihentikan",
  },
  image_read: {
    running: "Memeriksa gambar…",
    done: "Pemeriksaan gambar selesai",
    error: "Gagal memeriksa gambar",
    stopped: "Pemeriksaan gambar dihentikan",
  },
  file: {
    running: "Menyiapkan file…",
    done: "File siap",
    error: "Gagal menyiapkan file",
    stopped: "Penyiapan file dihentikan",
  },
  ui: {
    running: "Menyusun tampilan…",
    done: "Tampilan siap",
    error: "Gagal menyusun tampilan",
    stopped: "Penyusunan tampilan dihentikan",
  },
  web: {
    running: "Membaca halaman…",
    done: "Halaman selesai dibaca",
    error: "Gagal membaca halaman",
    stopped: "Pembacaan halaman dihentikan",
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
  image: {
    running: "Creating an image…",
    done: "Image created",
    error: "Failed to create image",
    stopped: "Image creation stopped",
  },
  video: {
    running: "Creating a video…",
    done: "Video created",
    error: "Failed to create video",
    stopped: "Video creation stopped",
  },
  search: {
    running: "Looking that up…",
    done: "Lookup complete",
    error: "Lookup failed",
    stopped: "Lookup stopped",
  },
  attachment_search: {
    running: "Searching attachments…",
    done: "Attachment search complete",
    error: "Failed to search attachments",
    stopped: "Attachment search stopped",
  },
  attachment_read: {
    running: "Reading the attachment…",
    done: "Attachment read",
    error: "Failed to read attachment",
    stopped: "Attachment reading stopped",
  },
  pdf: {
    running: "Preparing the PDF…",
    done: "PDF ready",
    error: "Failed to prepare PDF",
    stopped: "PDF preparation stopped",
  },
  image_read: {
    running: "Inspecting the image…",
    done: "Image inspected",
    error: "Failed to inspect image",
    stopped: "Image inspection stopped",
  },
  file: {
    running: "Preparing the file…",
    done: "File ready",
    error: "Failed to prepare file",
    stopped: "File preparation stopped",
  },
  ui: {
    running: "Building the view…",
    done: "View ready",
    error: "Failed to build view",
    stopped: "View build stopped",
  },
  web: {
    running: "Reading the page…",
    done: "Page read",
    error: "Failed to read page",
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
  if (status === "error") return pair.error;
  if (status === "ok") return pair.done;
  return pair.running;
}

export function getToolActionLabel(
  name: string,
  status: ToolActionStatus,
  language: string | undefined,
): string {
  const category = getToolCategory(name);
  const table = language?.toLowerCase().startsWith("en")
    ? EN_LABELS
    : ID_LABELS;
  return table[category][status];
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
