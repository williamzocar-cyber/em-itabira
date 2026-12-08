"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { buttonVariants } from "@/components/ui/button";
import { LOCALE_STORAGE_KEY } from "@/lib/constants";
import { cn } from "@/lib/utils";

function rememberLocale(locale: string) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage can be blocked (private mode); the URL still carries the locale.
  }
}

export function LocaleSwitcher({
  variant = "full",
  onNavigate,
}: {
  variant?: "full" | "compact";
  /** Called when a language is picked (e.g. to close the menu around it). */
  onNavigate?: () => void;
}) {
  const t = useTranslations("LocaleSwitcher");
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();

  function switchTo(
    event: React.MouseEvent<HTMLAnchorElement>,
    locale: Locale,
  ) {
    rememberLocale(locale);
    onNavigate?.();
    // Keep filters and the selected place when changing language.
    const query = Object.fromEntries(
      new URLSearchParams(window.location.search),
    );
    if (Object.keys(query).length === 0) return; // plain link navigation is enough
    event.preventDefault();
    router.replace({ pathname, query }, { locale });
  }

  return (
    <nav
      aria-label={t("label")}
      className={cn("flex", variant === "full" ? "flex-wrap gap-2" : "gap-0")}
    >
      {routing.locales.map((locale) => {
        const active = locale === current;
        const name = t(`names.${locale}`);
        return (
          <Link
            key={locale}
            href={pathname}
            locale={locale}
            hrefLang={locale}
            lang={locale}
            aria-current={active ? "page" : undefined}
            aria-label={variant === "compact" ? name : undefined}
            title={variant === "compact" ? name : undefined}
            onClick={(e) => switchTo(e, locale)}
            className={
              variant === "full"
                ? cn(
                    buttonVariants({ variant: active ? "default" : "outline" }),
                    "h-11 min-w-11 px-4",
                  )
                : cn(
                    "inline-flex size-11 items-center justify-center rounded-full text-xs font-semibold",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-muted",
                  )
            }
          >
            {variant === "full" ? name : locale.toUpperCase()}
          </Link>
        );
      })}
    </nav>
  );
}
