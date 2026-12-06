import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, type ChatProject } from "../lib/api";
import { useConfirmStore } from "../store/confirmStore";
import { useSessionsStore } from "../store/sessionsStore";

export interface UseDeleteProjectResult {
  request: (project: ChatProject) => Promise<boolean>;
  retry: () => Promise<boolean>;
  pending: boolean;
  failedProject: ChatProject | null;
}

/**
 * Alur konfirmasi + DELETE proyek yang dipakai bersama oleh tombol
 * sampah di daftar Lanjutkan dan tombol "Hapus proyek" di workspace.
 *
 * - Konfirmasi memakai useConfirmStore. Variant `danger` membuat fokus
 *   awal mendarat di Batal; Escape pada dialog konfirmasi hanya menutup
 *   dialog itu (lihat guard stack di Modal).
 * - Satu klik konfirmasi = satu request; klik berulang saat pending
 *   diabaikan (pendingRef).
 * - Setelah sukses, daftar sesi di-refresh agar `projectId` yang
 *   menunjuk ke proyek terhapus kembali `null` di server.
 * - Saat gagal, item tetap dipertahankan dan retry memakai proyek yang
 *   sama.
 */
export function useDeleteProject(
  onDeleted: (projectId: string) => void,
): UseDeleteProjectResult {
  const { t } = useTranslation();
  const askConfirm = useConfirmStore((s) => s.request);
  const [pending, setPending] = useState(false);
  const [failedProject, setFailedProject] = useState<ChatProject | null>(null);
  const pendingRef = useRef(false);

  const perform = useCallback(
    async (project: ChatProject): Promise<boolean> => {
      if (pendingRef.current) return false;
      pendingRef.current = true;
      setPending(true);
      setFailedProject(null);
      try {
        await api.projects.delete(project.id);
        // Sesi yang tadinya terkait proyek ini akan kembali `null` di
        // server; segarkan daftar agar sidebar & chat aktif konsisten.
        void useSessionsStore.getState().loadFirst();
        onDeleted(project.id);
        return true;
      } catch {
        setFailedProject(project);
        return false;
      } finally {
        pendingRef.current = false;
        setPending(false);
      }
    },
    [onDeleted],
  );

  const request = useCallback(
    async (project: ChatProject): Promise<boolean> => {
      if (pendingRef.current) return false;
      const ok = await askConfirm({
        title: t("projects.deleteProject.title", { name: project.name }),
        description: t("projects.deleteProject.description", {
          name: project.name,
        }),
        confirmLabel: t("projects.deleteProject.confirm"),
        cancelLabel: t("common.cancel"),
        variant: "danger",
      });
      if (!ok) return false;
      return perform(project);
    },
    [askConfirm, t, perform],
  );

  const retry = useCallback(async (): Promise<boolean> => {
    if (!failedProject) return false;
    return perform(failedProject);
  }, [failedProject, perform]);

  return { request, retry, pending, failedProject };
}
