import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Code,
  LayoutTemplate,
  MessagesSquare,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../lib/cn";

// URL RensBlink, satu-satunya tempat — ganti di sini kalau domainnya berubah.
const RENSBLINK_URL = "https://rensblink.web.id";

type PromoCard = {
  key: "renscraft" | "rensblink" | "portfolio";
  icon: LucideIcon;
  url: string;
  className?: string;
};

const cards: PromoCard[] = [
  { key: "renscraft", icon: LayoutTemplate, url: "https://renscraft.web.id" },
  { key: "rensblink", icon: MessagesSquare, url: RENSBLINK_URL },
  {
    key: "portfolio",
    icon: Code,
    url: "https://rensdev.my.id",
    // Di tablet grid-nya dua kolom; card ketiga melebar biar tidak menggantung.
    className: "sm:col-span-2 lg:col-span-1",
  },
];

/** "https://renscraft.web.id" -> "renscraft.web.id" */
function domainOf(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function CrossPromoSection() {
  const { t } = useTranslation();

  return (
    <section
      aria-labelledby="landing-cross-promo-title"
      className="border-t border-line py-10 sm:py-14">
      <h2
        id="landing-cross-promo-title"
        className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {t("landing.crossPromo.title")}
      </h2>
      <p className="mt-3 max-w-2xl leading-7 text-muted">
        {t("landing.crossPromo.intro")}
      </p>

      <ul className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ key, icon: Icon, url, className }) => {
          const name = t(`landing.crossPromo.${key}.name`);
          return (
            <li
              key={key}
              className={cn(
                "flex flex-col rounded-2xl border border-line bg-surface p-5 sm:p-6",
                className,
              )}>
              <span className="grid size-9 place-items-center rounded-lg border border-line bg-surface2">
                <Icon className="size-4 text-accent" aria-hidden="true" />
              </span>

              <h3 className="mt-4 text-lg font-semibold tracking-tight">
                {name}
              </h3>
              <p className="mt-0.5 text-sm font-medium">
                {t(`landing.crossPromo.${key}.kind`)}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">
                {t(`landing.crossPromo.${key}.description`)}
              </p>

              <div className="mt-auto pt-5">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener"
                  aria-label={t("landing.crossPromo.open", { name })}
                  className="inline-flex min-h-10 items-center gap-1 rounded-sm font-mono text-sm font-medium underline-offset-4 hover:underline active:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                  {domainOf(url)}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
