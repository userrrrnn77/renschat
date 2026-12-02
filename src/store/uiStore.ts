import { create } from "zustand";
import type { FileBlock } from "../types";
import { usePreviewStore } from "./usePreviewStore";

type Theme = "light" | "dark" | "system";

function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
}

function readSavedTheme(): Theme {
  if (typeof localStorage === "undefined") return "system";
  const saved = localStorage.getItem("theme");
  if (saved === "light" || saved === "dark" || saved === "system") return saved;
  return "system";
}

interface UIState {
  sidebarOpen: boolean;
  theme: Theme;
  preview: FileBlock | null;
  lightbox: string | null;
  personalityOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setTheme: (theme: Theme) => void;
  openPreview: (file: FileBlock) => void;
  closePreview: () => void;
  setLightbox: (url: string | null) => void;
  setPersonalityOpen: (open: boolean) => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
}

export const useUIStore = create<UIState>((set) => {
  const savedTheme = readSavedTheme();
  applyTheme(savedTheme);
  const savedSidebar = localStorage.getItem("sidebarOpen") !== "false";
  const initialPreview = usePreviewStore.getState().activeFile;

  return {
    sidebarOpen: savedSidebar,
    theme: savedTheme,
    preview: initialPreview,
    lightbox: null,
    setSidebarOpen: (open) => {
      localStorage.setItem("sidebarOpen", String(open));
      set({ sidebarOpen: open });
    },
    toggleSidebar: () =>
      set((s) => {
        localStorage.setItem("sidebarOpen", String(!s.sidebarOpen));
        return { sidebarOpen: !s.sidebarOpen };
      }),
    setTheme: (theme) => {
      localStorage.setItem("theme", theme);
      applyTheme(theme);
      set({ theme });
    },
    openPreview: (file) => {
      usePreviewStore.getState().setActiveFile(file);
      set({ preview: file });
    },
    closePreview: () => {
      usePreviewStore.getState().clearActiveFile();
      set({ preview: null });
    },
    setLightbox: (url) => set({ lightbox: url }),
    personalityOpen: false,
    setPersonalityOpen: (open) => set({ personalityOpen: open }),
    settingsOpen: false,
    setSettingsOpen: (open) => set({ settingsOpen: open }),
  };
});

if (typeof window !== "undefined") {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (useUIStore.getState().theme === "system") {
      applyTheme("system");
    }
  };
  mq.addEventListener("change", onChange);
}
