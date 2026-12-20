import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useId,
  type ReactNode,
} from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useInView,
  useMotionValue,
  animate,
} from "motion/react";
import { gsap } from "gsap";
import Lenis from "lenis";
import {
  ArrowUpDown,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Globe,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Sun,
  ChevronDown,
} from "lucide-react";
import { SparkleLogo } from "../components/ui/Icons";
import { useSeo } from "../lib/seo";
import { useUIStore } from "../store/uiStore";
import { cn } from "../lib/cn";
import { CrossPromoSection } from "./CrossPromoSection";
import "./public-page-motion.css";

type DemoKey = "listrik" | "internet" | "transportasi";
type SortKey = "pos" | "june" | "july" | "diff";
type SortDir = "asc" | "desc";

const DEMO_ROWS: { key: DemoKey; june: number; july: number; diff: number }[] =
  [
    { key: "listrik", june: 850, july: 1100, diff: 250 },
    { key: "internet", june: 400, july: 400, diff: 0 },
    { key: "transportasi", june: 620, july: 710, diff: 90 },
  ];

const originalCode = `const qty = 0;
const display = qty || "N/A";`;

const fixedCode = `const display = qty ?? "N/A";`;

const footerLinks = [
  { to: "/faq", label: "menu.faq" },
  { to: "/contact", label: "static.contact.title" },
  { to: "/terms", label: "menu.terms" },
  { to: "/privacy", label: "menu.privacy" },
] as const;

const textLink =
  "inline-flex min-h-10 items-center rounded-sm underline-offset-4 hover:underline active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

const codeBlock =
  "my-5 whitespace-pre-wrap wrap-anywhere font-mono text-sm leading-7 sm:text-base";

const primaryBtn =
  "inline-flex min-h-11 items-center justify-center rounded-md bg-ink px-5 py-2.5 text-sm font-semibold text-bg underline-offset-4 hover:underline active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

const secondaryBtn =
  "inline-flex min-h-11 items-center justify-center rounded-md border border-line px-5 py-2.5 text-sm font-semibold underline-offset-4 hover:bg-surface2 active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";

function Popover({
  label,
  trigger,
  children,
  align = "right",
}: {
  label: string;
  trigger: ReactNode;
  children: ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-surface2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute top-full z-50 mt-1 w-44 rounded-lg border border-line bg-surface py-1 shadow-lg",
            align === "right" ? "right-0" : "left-0",
          )}
          onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

function AnimatedNumber({
  value,
  number,
  prefix = "",
}: {
  value: number;
  number: Intl.NumberFormat;
  prefix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-20px" });
  const reduced = useReducedMotion();
  const mv = useMotionValue(0);
  const [text, setText] = useState(() => prefix + number.format(0));

  useEffect(() => {
    if (!inView) return;
    if (reduced) {
      setText(prefix + number.format(value));
      return;
    }
    const controls = animate(mv, value, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
    });
    const unsub = mv.on("change", (v) =>
      setText(prefix + number.format(Math.round(v))),
    );
    return () => {
      controls.stop();
      unsub();
    };
  }, [inView, value, prefix, number, mv, reduced]);

  return (
    <span ref={ref} className="tabular-nums">
      {text}
    </span>
  );
}

function DemoTable({
  rows,
  sortKey,
  sortDir,
  onSort,
  sortable = true,
  className,
}: {
  rows: typeof DEMO_ROWS;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
  sortable?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const number = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }),
    [i18n.language],
  );

  const header = (key: SortKey, label: string) => {
    const active = sortKey === key;
    return (
      <th
        scope="col"
        aria-sort={
          sortable
            ? active
              ? sortDir === "asc"
                ? "ascending"
                : "descending"
              : "none"
            : undefined
        }
        className="px-3 py-2 text-left text-xs font-medium text-muted">
        {sortable ? (
          <button
            type="button"
            onClick={() => onSort(key)}
            className="inline-flex items-center gap-1 rounded-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {label}
            <ArrowUpDown className="size-3" aria-hidden="true" />
          </button>
        ) : (
          label
        )}
      </th>
    );
  };

  return (
    <table className={cn("w-full border-collapse text-sm", className)}>
      <thead>
        <tr className="border-b border-line">
          {header("pos", t("landing.demo.column.pos"))}
          {header("june", t("landing.demo.column.june"))}
          {header("july", t("landing.demo.column.july"))}
          {header("diff", t("landing.demo.column.diff"))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          return (
            <motion.tr
              key={row.key}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: i * 0.05 }}
              className="border-b border-line/60 last:border-0">
              <td className="px-3 py-2">{t(`landing.demo.rows.${row.key}`)}</td>
              <td className="px-3 py-2 tabular-nums">
                <AnimatedNumber value={row.june} number={number} />
              </td>
              <td className="px-3 py-2 tabular-nums">
                <AnimatedNumber value={row.july} number={number} />
              </td>
              <td className="px-3 py-2 tabular-nums">
                <AnimatedNumber
                  value={row.diff}
                  number={number}
                  prefix={row.diff > 0 ? "+" : ""}
                />
              </td>
            </motion.tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DemoChart({ rows }: { rows: typeof DEMO_ROWS }) {
  const { t, i18n } = useTranslation();
  const number = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }),
    [i18n.language],
  );
  const max = Math.max(...rows.map((row) => row.diff), 1);

  return (
    <div aria-hidden="true" className="space-y-3 py-2">
      {rows.map((row, i) => (
        <div key={row.key} className="flex items-center gap-3">
          <span className="w-28 shrink-0 text-sm text-muted">
            {t(`landing.demo.rows.${row.key}`)}
          </span>
          <div className="h-6 flex-1 overflow-hidden rounded bg-surface2">
            <motion.div
              initial={{ width: "0%" }}
              animate={{ width: `${(row.diff / max) * 100}%` }}
              transition={{
                duration: 0.9,
                delay: i * 0.08,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="h-full rounded bg-accent"
            />
          </div>
          <span className="w-16 text-right text-sm font-medium tabular-nums">
            <AnimatedNumber
              value={row.diff}
              number={number}
              prefix={row.diff > 0 ? "+" : ""}
            />
          </span>
        </div>
      ))}
    </div>
  );
}

function Accordion({
  summary,
  children,
  onToggle,
  className,
  buttonClassName,
}: {
  summary: ReactNode;
  children: ReactNode;
  onToggle?: () => void;
  className?: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const panelId = useId();

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((v) => !v);
          onToggle?.();
        }}
        className={cn(
          "flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm py-3 text-left text-sm font-semibold underline-offset-4 hover:underline active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          buttonClassName,
        )}>
        <span>{summary}</span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: reduced ? 0 : 0.25 }}
          className="shrink-0">
          <ChevronDown className="size-4" aria-hidden="true" />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              duration: reduced ? 0 : 0.35,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="overflow-hidden">
            <div>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function LandingPage() {
  const { t, i18n } = useTranslation();
  const theme = useUIStore((state) => state.theme);
  const setTheme = useUIStore((state) => state.setTheme);

  useSeo({
    title: t("landing.seo.title"),
    description: t("landing.seo.description"),
    path: "/",
    type: "website",
    lang: i18n.resolvedLanguage ?? i18n.language,
  });

  const lenisRef = useRef<Lenis | null>(null);

  const handleAccordionToggle = () => {
    window.setTimeout(() => lenisRef.current?.resize(), 380);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const figureRef = useRef<HTMLElement>(null);
  const introDoneRef = useRef(false);
  const reduced = useReducedMotion();

  const [view, setView] = useState<"table" | "chart">("table");
  const [sortKey, setSortKey] = useState<SortKey>("diff");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [copied, setCopied] = useState(false);

  const rows = useMemo(() => {
    const copy = [...DEMO_ROWS];
    copy.sort((a, b) => {
      if (sortKey === "pos") {
        const av = t(`landing.demo.rows.${a.key}`);
        const bv = t(`landing.demo.rows.${b.key}`);
        return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === bv) return 0;
      return sortDir === "asc" ? av - bv : bv - av;
    });
    return copy;
  }, [sortKey, sortDir, t]);

  const chartRows = useMemo(
    () => [...DEMO_ROWS].sort((a, b) => b.diff - a.diff),
    [],
  );

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "pos" ? "asc" : "desc");
    }
  };

  const copyTable = async () => {
    const header = [
      t("landing.demo.column.pos"),
      t("landing.demo.column.june"),
      t("landing.demo.column.july"),
      t("landing.demo.column.diff"),
    ].join("\t");
    const lines = rows.map((row) =>
      [t(`landing.demo.rows.${row.key}`), row.june, row.july, row.diff].join(
        "\t",
      ),
    );
    try {
      await navigator.clipboard.writeText([header, ...lines].join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable; ignore.
    }
  };

  const downloadCsv = () => {
    const header = ["pos", "june", "july", "diff"].join(",");
    const lines = rows.map((row) =>
      [row.key, row.june, row.july, row.diff].join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "biaya-operasional.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const ThemeIcon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;

  const activeLang = i18n.resolvedLanguage ?? i18n.language;
  const isLangActive = (lang: "id" | "en") => activeLang.startsWith(lang);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    if (reduced) return;
    if (introDoneRef.current) return;
    introDoneRef.current = true;
    if (sessionStorage.getItem("rens-landing-intro") === "1") return;
    if (!rootRef.current) return;
    sessionStorage.setItem("rens-landing-intro", "1");
    const ctx = gsap.context(() => {
      if (heroRef.current) {
        gsap.from(heroRef.current, {
          opacity: 0,
          y: 8,
          duration: 0.32,
          ease: "power1.out",
        });
      }
      if (figureRef.current) {
        gsap.from(figureRef.current, {
          opacity: 0,
          y: 8,
          duration: 0.32,
          delay: 0.08,
          ease: "power1.out",
        });
      }
    }, rootRef);
    return () => {
      ctx.revert();
    };
  }, [reduced]);

  useEffect(() => {
    if (reduced) return;
    const root = rootRef.current;
    const content = contentRef.current;
    if (!root || !content) return;

    const lenis = new Lenis({
      wrapper: root,
      content,
      smoothWheel: true,
    });

    lenisRef.current = lenis;

    let rafId = 0;
    let cancelled = false;
    const raf = (time: number) => {
      if (cancelled) return;
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    };
    rafId = requestAnimationFrame(raf);

    const scrollToHash = (hash: string, immediate = false): void => {
      if (!hash || hash === "#") return;
      const target = document.querySelector<HTMLElement>(hash);
      if (!target) return;
      lenis.scrollTo(target, { offset: -80, immediate });
    };

    const onAnchorClick = (event: MouseEvent): void => {
      if (event.defaultPrevented) return;
      if (event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const anchor = (
        event.target as Element | null
      )?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector<HTMLElement>(href);
      if (!target) return;
      event.preventDefault();
      lenis.scrollTo(target, { offset: -80, duration: 0.8 });
      try {
        history.pushState(null, "", href);
      } catch {
        // Ignore — hash still changes visually, Lenis scroll already applied.
      }
      if (!target.hasAttribute("tabindex")) {
        target.setAttribute("tabindex", "-1");
      }
      target.focus({ preventScroll: true });
    };

    const onHistoryChange = (): void => {
      scrollToHash(window.location.hash);
    };

    root.addEventListener("click", onAnchorClick);
    window.addEventListener("popstate", onHistoryChange);
    window.addEventListener("hashchange", onHistoryChange);

    if (window.location.hash) {
      const initialHash = window.location.hash;
      window.setTimeout(() => scrollToHash(initialHash, true), 100);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      root.removeEventListener("click", onAnchorClick);
      window.removeEventListener("popstate", onHistoryChange);
      window.removeEventListener("hashchange", onHistoryChange);
      lenisRef.current = null;
      lenis.destroy();
    };
  }, [reduced]);

  return (
    <div
      ref={rootRef}
      className="relative h-dvh overflow-y-auto bg-bg text-ink">
      <a
        href="#landing-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ink focus:outline-2 focus:outline-offset-2 focus:outline-accent">
        {t("common.skipToContent")}
      </a>
      <div
        ref={contentRef}
        className="mx-auto w-full max-w-6xl px-5 sm:px-8 lg:px-12">
        <header className="flex items-center justify-between gap-3 border-b border-line py-3">
          <Link
            to="/"
            className={`${textLink} gap-2 font-semibold tracking-tight`}>
            <span aria-hidden="true">
              <SparkleLogo className="size-5" />
            </span>
            {t("landing.brand")}
          </Link>

          <div className="flex items-center gap-1 sm:gap-2">
            <nav className="hidden items-center gap-4 text-sm md:flex">
              <a href="#contoh" className={textLink}>
                {t("landing.nav.example")}
              </a>
              <a href="#faq" className={textLink}>
                {t("landing.nav.faq")}
              </a>
            </nav>

            <Popover
              label={t("theme.label")}
              trigger={<ThemeIcon className="size-4" />}>
              {(["light", "dark", "system"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={theme === value}
                  onClick={() => setTheme(value)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface2">
                  {theme === value ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <span className="size-3.5" aria-hidden="true" />
                  )}
                  {t(`theme.${value}`)}
                </button>
              ))}
            </Popover>

            <Popover
              label={t("language.label")}
              trigger={<Globe className="size-4" />}>
              {(["id", "en"] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isLangActive(lang)}
                  onClick={() => void i18n.changeLanguage(lang)}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface2">
                  {isLangActive(lang) ? (
                    <Check className="size-3.5" aria-hidden="true" />
                  ) : (
                    <span className="size-3.5" aria-hidden="true" />
                  )}
                  {t(`language.${lang}`)}
                </button>
              ))}
            </Popover>

            <Link
              to="/login"
              className={`${textLink} hidden text-sm font-medium md:inline-flex`}>
              {t("landing.ctaLogin")}
            </Link>

            <div className="md:hidden">
              <Popover
                label={t("landing.nav.menu")}
                trigger={<MenuIcon className="size-4" />}>
                <a
                  href="#contoh"
                  role="menuitem"
                  className="block px-3 py-1.5 text-sm hover:bg-surface2">
                  {t("landing.nav.example")}
                </a>
                <a
                  href="#faq"
                  role="menuitem"
                  className="block px-3 py-1.5 text-sm hover:bg-surface2">
                  {t("landing.nav.faq")}
                </a>
                <Link
                  to="/login"
                  role="menuitem"
                  className="block px-3 py-1.5 text-sm hover:bg-surface2">
                  {t("landing.ctaLogin")}
                </Link>
              </Popover>
            </div>
          </div>
        </header>

        <main id="landing-main" tabIndex={-1}>
          <section
            aria-labelledby="landing-title"
            className="py-12 sm:py-16 lg:py-24">
            <div ref={heroRef} className="max-w-3xl">
              <h1
                id="landing-title"
                className="text-balance text-4xl leading-[1.05] font-semibold tracking-tighter sm:text-5xl lg:text-6xl">
                {t("landing.heroTitle")}
              </h1>
              <p className="mt-5 max-w- text-lg leading-8 text-muted">
                {t("landing.heroSubtitle")}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-4">
                <Link to="/login" className={primaryBtn}>
                  {t("landing.ctaPrimary")}
                </Link>
                <a href="#contoh" className={secondaryBtn}>
                  {t("landing.ctaSecondary")}
                </a>
              </div>
            </div>

            <figure
              ref={figureRef}
              id="contoh"
              className="mt-8 scroll-mt-20 sm:mt-12">
              <figcaption className="text-sm font-medium">
                {t("landing.demo.label")}
              </figcaption>

              <div className="mt-3 flex flex-col gap-4">
                <div className="order-2 min-w-0 rounded-2xl border border-line bg-surface p-4 sm:p-6 lg:order-1">
                  <div className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface2 px-3 py-1.5 text-sm">
                    <FileSpreadsheet
                      className="size-4 text-muted"
                      aria-hidden="true"
                    />
                    {t("landing.demo.file")}
                  </div>

                  <div className="mt-4 flex justify-end">
                    <p className="max-w-[80%] rounded-2xl bg-accent/10 px-4 py-2 text-sm">
                      {t("landing.demo.question")}
                    </p>
                  </div>

                  <div className="mt-3 flex gap-2">
                    <SparkleLogo
                      className="mt-1 size-4 shrink-0 text-accent"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-6">
                        {t("landing.demo.answer")}
                      </p>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                        <div
                          role="group"
                          aria-label={t("landing.demo.label")}
                          className="inline-flex rounded-lg border border-line p-0.5">
                          <button
                            type="button"
                            aria-pressed={view === "table"}
                            onClick={() => setView("table")}
                            className={cn(
                              "rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                              view === "table"
                                ? "bg-ink text-bg"
                                : "text-muted hover:text-ink",
                            )}>
                            {t("landing.demo.table")}
                          </button>
                          <button
                            type="button"
                            aria-pressed={view === "chart"}
                            onClick={() => setView("chart")}
                            className={cn(
                              "rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                              view === "chart"
                                ? "bg-ink text-bg"
                                : "text-muted hover:text-ink",
                            )}>
                            {t("landing.demo.chart")}
                          </button>
                        </div>

                        {view === "table" && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void copyTable()}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                              <Copy className="size-3.5" aria-hidden="true" />
                              {copied ? t("common.copied") : t("common.copy")}
                            </button>
                            <button
                              type="button"
                              onClick={downloadCsv}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted hover:bg-surface2 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                              <Download
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              {t("blocks.downloadCsv")}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 min-h-35">
                        <AnimatePresence initial={false} mode="wait">
                          <motion.div
                            key={view}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.12, ease: "easeOut" }}>
                            {view === "table" ? (
                              <DemoTable
                                rows={rows}
                                sortKey={sortKey}
                                sortDir={sortDir}
                                onSort={toggleSort}
                              />
                            ) : (
                              <>
                                <DemoChart rows={chartRows} />
                                <DemoTable
                                  rows={chartRows}
                                  sortKey="diff"
                                  sortDir="desc"
                                  onSort={() => {}}
                                  sortable={false}
                                  className="sr-only"
                                />
                              </>
                            )}
                          </motion.div>
                        </AnimatePresence>
                      </div>

                      <p className="mt-2 text-xs text-muted">
                        {t("landing.demo.unit")}
                      </p>
                    </div>
                  </div>
                </div>

                <ol
                  aria-label={t("landing.steps.title")}
                  className="order-1 flex flex-wrap gap-x-6 gap-y-2 text-sm lg:order-2">
                  {(["one", "two", "three"] as const).map((step, index) => (
                    <li key={step} className="flex items-center gap-2">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text- font-semibold text-bg">
                        {index + 1}
                      </span>
                      <span>{t(`landing.steps.${step}`)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </figure>
          </section>

          <section
            aria-labelledby="landing-code-title"
            className="grid gap-7 border-t border-line py-10 sm:py-14 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
            <div>
              <h2
                id="landing-code-title"
                className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {t("landing.code.title")}
              </h2>
              <p className="mt-3 max-w- leading-7 text-muted">
                {t("landing.code.result")}
              </p>
            </div>
            <figure className="min-w-0 border-s- border-accent bg-surface2 p-5 sm:p-7">
              <figcaption className="text-sm font-medium">
                {t("landing.code.caption")}
              </figcaption>
              <pre className={codeBlock}>
                <code>{originalCode}</code>
              </pre>
              <Accordion
                summary={t("landing.code.showFix")}
                onToggle={handleAccordionToggle}
                className="mt-5 border-t border-line"
                buttonClassName="py-3">
                <pre className={codeBlock}>
                  <code>{fixedCode}</code>
                </pre>
                <p className="text-sm leading-6">
                  {t("landing.code.explanation")}
                </p>
              </Accordion>
            </figure>
          </section>

          <section
            aria-labelledby="landing-project-title"
            className="grid gap-7 border-t border-line py-10 sm:py-14 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
            <div>
              <h2
                id="landing-project-title"
                className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {t("landing.project.title")}
              </h2>
            </div>
            <figure className="min-w-0 rounded-2xl border border-line bg-surface2 p-5 sm:p-7">
              <figcaption className="text-sm font-medium">
                {t("landing.project.caption")}
              </figcaption>
              <p className="mt-3 rounded-lg border border-line bg-surface px-4 py-3 font-mono text-sm">
                {t("landing.project.instruction")}
              </p>
              <p className="mt-3 text-sm leading-6 text-muted">
                {t("landing.project.note")}
              </p>
            </figure>
          </section>

          <section
            id="faq"
            aria-labelledby="landing-faq-title"
            className="scroll-mt-20 border-t border-line py-10 sm:py-14">
            <h2
              id="landing-faq-title"
              className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {t("landing.faq.title")}
            </h2>
            <div className="mt-6 divide-y divide-line">
              {(["q1", "q2", "q3"] as const).map((key) => {
                const answerKey = key.replace("q", "a") as "a1" | "a2" | "a3";
                return (
                  <Accordion
                    key={key}
                    summary={t(`landing.faq.${key}`)}
                    onToggle={handleAccordionToggle}
                    className="py-1">
                    <p className="mt-1 max-w- text-sm leading-6 text-muted">
                      {t(`landing.faq.${answerKey}`)}
                    </p>
                  </Accordion>
                );
              })}
            </div>
            <Link to="/faq" className={`${textLink} mt-4 text-sm font-medium`}>
              {t("landing.faq.more")}
            </Link>
          </section>

          <CrossPromoSection />

          <section
            aria-labelledby="landing-closing-title"
            className="border-t border-line py-12 sm:py-16">
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
              <h2
                id="landing-closing-title"
                className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {t("landing.closing.title")}
              </h2>
              <Link to="/login" className={primaryBtn}>
                {t("landing.closing.cta")}
              </Link>
            </div>
          </section>
        </main>

        <footer className="flex flex-col gap-2 border-t border-line py-5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <span>
            {t("landing.copyright", { year: new Date().getFullYear() })}
          </span>
          <nav
            aria-label={t("landing.footerNav")}
            className="flex flex-wrap items-center gap-x-5">
            {footerLinks.map(({ to, label }) => (
              <Link key={to} to={to} className={textLink}>
                {t(label)}
              </Link>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}

