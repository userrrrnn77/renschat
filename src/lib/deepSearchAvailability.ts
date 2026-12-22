// src/lib/deepSearchAvailability.ts
//
// Apakah toggle Search boleh dinyalakan? Sumber kebenaran ada di
// backend (DEEP_SEARCH_ENABLED + provider usable), diekspos lewat
// GET /api/health -> features.deepSearch. Hasil di-cache per halaman.
//
// Gagal fetch = anggap tersedia (optimistis): backend tetap men-skip
// DeepSearch secara jujur bila provider tidak ada, jadi toggle yang
// terlanjur nyala tidak lagi membakar plan-LLM atau menggantung panel.

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

let cached: Promise<boolean> | null = null;

export function fetchDeepSearchAvailable(): Promise<boolean> {
  if (!cached) {
    cached = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/health`);
        if (!res.ok) return true;
        const data = (await res.json()) as {
          features?: { deepSearch?: unknown };
        };
        return data.features?.deepSearch !== false;
      } catch {
        return true;
      }
    })();
  }
  return cached;
}
