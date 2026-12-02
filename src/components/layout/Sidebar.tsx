import { useEffect, useRef, useState } from "react";
import { useMatch, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "motion/react";
import {
  Plus,
  Search,
  PanelLeftClose,
  ListChecks,
  FolderKanban,
} from "lucide-react";
import {
  useSessionsStore,
  selectGroupedSessions,
} from "../../store/sessionsStore";
import { useUIStore } from "../../store/uiStore";
import { useConfirmStore } from "../../store/confirmStore";
import { useToastStore } from "../../store/toastStore";
import { SessionItem } from "./SessionItem";
import { ProjectPanel } from "./SessionProject";
import { UserMenu } from "./UserMenu";
import { SparkleLogo } from "../ui/Icons";
import { Skeleton } from "../ui/Skeleton";

export function Sidebar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const currentSessionId = useMatch("/chat/:id")?.params.id;

  const {
    items,
    loading,
    query,
    setQuery,
    loadFirst,
    loadMore,
    nextCursor,
    patch,
    remove,
  } = useSessionsStore();

  const { sidebarOpen, toggleSidebar } = useUIStore();
  const askConfirm = useConfirmStore((s) => s.request);
  const groups = selectGroupedSessions();
  const scrollRef = useRef<HTMLDivElement>(null);
  const projectsButtonRef = useRef<HTMLButtonElement>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const activeSession = currentSessionId
    ? items.find((s) => s.id === currentSessionId)
    : undefined;

  useEffect(() => {
    if (!projectsOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setProjectsOpen(false);
      projectsButtonRef.current?.focus();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [projectsOpen]);

  function toggleSelected(id: string) {
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((key) => key !== id) : [...ids, id],
    );
  }

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 768px)").matches
      : false,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    loadFirst();
  }, [loadFirst]);

  const handleScroll = () => {
    if (!scrollRef.current || !nextCursor) return;

    const { scrollTop, clientHeight, scrollHeight } = scrollRef.current;
    if (scrollTop + clientHeight >= scrollHeight - 50) {
      loadMore();
    }
  };

  const handleNewChat = () => {
    navigate("/chat");
    if (window.innerWidth < 768) toggleSidebar();
  };

  const handleDelete = async (ids: string[]): Promise<void> => {
    if (!ids.length || deleting) return;
    const ok = await askConfirm({
      title: selecting
        ? t("sidebar.deleteSelected", { count: ids.length })
        : t("sidebar.deleteTitle"),
      description: selecting
        ? t("sidebar.deleteSelectedDesc", { count: ids.length })
        : t("sidebar.deleteDesc"),
      confirmLabel: t("common.delete"),
      cancelLabel: t("common.cancel"),
      variant: "danger",
    });

    if (!ok) return;
    setDeleting(true);
    const failed: string[] = [];
    try {
      for (const id of ids) {
        if (await remove(id)) {
          if (window.location.pathname.replace(/\/$/, "") === `/chat/${id}`)
            navigate("/chat", { replace: true });
        } else {
          failed.push(id);
        }
      }
      setSelected(failed);
      if (!failed.length) setSelecting(false);
      else
        useToastStore
          .getState()
          .push("error", t("sidebar.deleteFailed", { count: failed.length }));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            key="sidebar-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={toggleSidebar}
            className="fixed inset-0 z-40 bg-black/20 md:hidden"
          />
        )}
      </AnimatePresence>

      <motion.div
        inert={!sidebarOpen}
        aria-hidden={!sidebarOpen}
        initial={false}
        animate={{
          x: isDesktop ? 0 : sidebarOpen ? 0 : "-100%",
        }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className={[
          "fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw]",
          "md:relative md:inset-auto md:h-full md:shrink-0",
          "md:transition-[width] md:duration-200 md:ease-out",
          "md:motion-reduce:transition-none",
          sidebarOpen ? "md:w-72" : "pointer-events-none md:w-0",
        ].join(" ")}>
        <aside
          className={[
            "absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col",
            "border-r border-line bg-sidebar",
          ].join(" ")}>
          <div className="flex items-center gap-1 px-3 py-3">
            <button
              type="button"
              className="mr-auto flex items-center gap-2 cursor-pointer"
              onClick={handleNewChat}>
              <SparkleLogo className="w-5 h-5 text-accent" />
              <span className="font-serif font-semibold text-lg text-ink">
                RensChat
              </span>
            </button>

            <button
              type="button"
              aria-label={t("sidebar.searchPlaceholder")}
              title={t("sidebar.searchPlaceholder")}
              aria-expanded={searchOpen}
              disabled={deleting}
              onClick={() => {
                if (searchOpen && query) {
                  setQuery("");
                  setSelected([]);
                }
                setSearchOpen(!searchOpen);
              }}
              className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink">
              <Search className="size-4" />
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={t("common.close")}
              className="rounded-lg p-2 text-muted hover:bg-surface2 hover:text-ink">
              <PanelLeftClose className="size-4" />
            </button>
          </div>

          <div className="px-3 mb-2">
            <button
              onClick={handleNewChat}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-ink bg-surface2 hover:bg-accent/10 rounded-full transition-colors">
              <Plus className="w-4 h-4" />
              {t("sidebar.newChat")}
            </button>
          </div>

          <div className="px-3 mb-2">
            <button
              ref={projectsButtonRef}
              type="button"
              aria-expanded={projectsOpen}
              aria-controls="sidebar-projects"
              onClick={() => setProjectsOpen((open) => !open)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-ink bg-surface2 hover:bg-accent/10 rounded-full transition-colors">
              <FolderKanban className="w-4 h-4" />
              {t("projects.title")}
            </button>
          </div>

          {projectsOpen && (
            <div id="sidebar-projects" className="px-3 mb-3">
              <ProjectPanel
                key={currentSessionId ?? "new"}
                session={activeSession}
                onClose={() => {
                  setProjectsOpen(false);
                  projectsButtonRef.current?.focus();
                }}
              />
            </div>
          )}

          {(searchOpen || query) && (
            <div className="px-3 mb-3 relative">
              <Search className="w-4 h-4 absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                autoFocus
                aria-label={t("sidebar.searchPlaceholder")}
                type="text"
                placeholder={t("sidebar.searchPlaceholder")}
                value={query}
                disabled={deleting}
                onChange={(e) => {
                  setSelected([]);
                  setQuery(e.target.value);
                }}
                className="w-full pl-9 pr-3 py-1.5 bg-surface2 border-none rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-accent placeholder:text-muted/70 text-ink"
              />
            </div>
          )}

          {selecting && (
            <div className="flex items-center justify-between gap-2 px-4 py-2 text-sm">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setSelecting(false);
                  setSelected([]);
                }}>
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={deleting || !selected.length}
                className="text-red-600 disabled:opacity-50"
                onClick={() => void handleDelete(selected)}>
                {t("sidebar.deleteSelected", { count: selected.length })}
              </button>
            </div>
          )}

          <div
            className="flex-1 overflow-y-auto px-2 space-y-6"
            ref={scrollRef}
            onScroll={handleScroll}>
            {loading && items.length === 0 ? (
              <div className="space-y-2 px-1">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              groups.map((group, index) => (
                <div key={group.title} className="group/history">
                  <div className="mb-1 flex min-h-8 items-center justify-between px-2">
                    <h3 className="text-xs font-medium text-muted">
                      {group.title}
                    </h3>
                    {index === 0 && !selecting && (
                      <button
                        type="button"
                        aria-label={t("sidebar.selectChats")}
                        title={t("sidebar.selectChats")}
                        onClick={() => setSelecting(true)}
                        className="grid size-8 place-items-center rounded-md text-muted transition-opacity hover:bg-surface2 hover:text-ink [@media(hover:hover)_and_(pointer:fine)]:opacity-0 group-hover/history:opacity-100 group-focus-within/history:opacity-100 focus-visible:opacity-100">
                        <ListChecks className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-0.5">
                    {group.items.map((s) =>
                      selecting ? (
                        <label
                          key={s.id}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface2">
                          <input
                            type="checkbox"
                            checked={selected.includes(s.id)}
                            disabled={deleting}
                            onChange={() => toggleSelected(s.id)}
                            className="size-4 shrink-0 cursor-pointer appearance-none rounded border border-zinc-400 bg-white
             checked:border-blue-600 checked:bg-blue-600
             focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50
             disabled:cursor-not-allowed disabled:opacity-50
             relative
             before:content-[''] before:absolute before:inset-0 before:m-auto
             before:w-[55%] before:h-[30%] before:border-b-2 before:border-l-2 before:border-white
             before:-rotate-45 before:translate-y-[-10%]
             before:opacity-0 checked:before:opacity-100
             transition-colors"
                          />
                          <span className="truncate">
                            {s.title || t("sidebar.newChat")}
                          </span>
                        </label>
                      ) : (
                        <SessionItem
                          key={s.id}
                          session={s}
                          isActive={s.id === currentSessionId}
                          onClick={() => {
                            navigate(`/chat/${s.id}`);
                            if (window.innerWidth < 768) toggleSidebar();
                          }}
                          onRename={(title) => patch(s.id, { title })}
                          onPin={(pinned) => patch(s.id, { pinned })}
                          onDelete={() => {
                            void handleDelete([s.id]);
                          }}
                        />
                      ),
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-3 border-t border-line mt-auto">
            <UserMenu />
          </div>
        </aside>
      </motion.div>
    </>
  );
}
