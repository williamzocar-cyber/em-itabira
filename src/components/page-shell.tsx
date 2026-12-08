"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { OfflineBanner } from "@/components/pwa/offline";
import { Link } from "@/i18n/navigation";
import { APP_NAME, SOURCE_URL } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** About, guidelines, privacy and source code: reachable from every non-map page. */
export function SiteFooter() {
  const t = useTranslations("Menu");
  const tFooter = useTranslations("Footer");
  const linkClass =
    "inline-flex min-h-11 items-center underline-offset-4 hover:underline";
  return (
    <footer className="mt-auto border-t pt-2 text-sm text-muted-foreground">
      <nav aria-label={tFooter("label")}>
        <ul className="flex flex-wrap gap-x-5">
          <li>
            <Link href="/about" className={linkClass}>
              {t("about")}
            </Link>
          </li>
          <li>
            <Link href="/guidelines" className={linkClass}>
              {t("guidelines")}
            </Link>
          </li>
          <li>
            <Link href="/privacy" className={linkClass}>
              {t("privacy")}
            </Link>
          </li>
          <li>
            <a href={SOURCE_URL} rel="noopener" className={linkClass}>
              {tFooter("source")}
            </a>
          </li>
        </ul>
      </nav>
    </footer>
  );
}

/** Simple page frame for non-map pages: logo + back to map + content. */
export function PageShell({
  title,
  children,
  backHref = "/",
}: {
  title?: string;
  children: React.ReactNode;
  backHref?: string;
}) {
  const t = useTranslations("PlaceDetail");
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-4">
      <nav className="flex items-center justify-between gap-2">
        <Link
          href="/"
          aria-label={APP_NAME}
          className="flex min-h-11 items-center"
        >
          <Logo />
        </Link>
        <Link
          href={backHref}
          className={cn(buttonVariants({ variant: "ghost" }), "h-11 px-3")}
        >
          <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
          {t("backToMap")}
        </Link>
      </nav>
      <OfflineBanner />
      <main className="flex flex-col gap-6">
        {title && (
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        )}
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
