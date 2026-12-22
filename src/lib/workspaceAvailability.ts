// src/lib/workspaceAvailability.ts
//
// Apakah toggle Agent boleh dinyalakan? Sumber kebenaran ada di
// backend (WORKSPACE_TOOLS_ENABLED), diekspos lewat
// GET /api/health -> features.workspace. Hasil di-cache per halaman.
//
// Gagal fetch = anggap tersedia (optimistis): backend tetap menolak
// tool workspace secara jujur bila nonaktif, dan model diberi tahu.

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

let cached: Promise<boolean> | null = null;

export function fetchWorkspaceAvailable(): Promise<boolean> {
  if (!cached) {
    cached = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/health`);
        if (!res.ok) return true;
        const data = (await res.json()) as {
          features?: { workspace?: unknown };
        };
        return data.features?.workspace !== false;
      } catch {
        return true;
      }
    })();
  }
  return cached;
}
