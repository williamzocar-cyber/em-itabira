import { ChevronUp, LocateFixed, LogIn, Plus, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LogoMark, Wordmark } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * Static first paint of the map screen. HomeScreen reads the URL (filters,
 * selected place), so it only renders in the browser; until it does, the
 * static HTML shows this frame with the same layout instead of a blank page:
 * real text appears at once (Lighthouse LCP) and nothing jumps when the live
 * screen takes over. Links work even before JavaScript has loaded.
 */
export async function HomeShell({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale });
  return (
    <div className="relative h-dvh overflow-clip bg-muted" aria-busy="true">
      <div className="absolute end-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 flex flex-col items-end gap-3 md:end-4 md:bottom-8">
        <span
          aria-hidden="true"
          className={cn(
            buttonVariants({ variant: "outline", size: "icon-lg" }),
            "size-12 rounded-full bg-background shadow-md",
          )}
        >
          <LocateFixed />
        </span>
        <a
          href={`/${locale}/add`}
          className={cn(
            buttonVariants(),
            "h-12 rounded-full ps-4 pe-5 text-base shadow-lg",
          )}
        >
          <Plus aria-hidden="true" />
          {t("Add.title")}
        </a>
      </div>

      <div className="absolute end-3 top-3 z-20 md:end-4 md:top-4">
        <a
          href={`/${locale}/login`}
          aria-label={t("Auth.title")}
          className={cn(
            buttonVariants({ variant: "outline", size: "icon-lg" }),
            "size-12 shrink-0 rounded-full shadow-md",
          )}
        >
          <LogIn aria-hidden="true" />
        </a>
      </div>

      <div className="absolute inset-x-0 top-0 z-20 p-3 md:inset-x-auto md:start-0 md:w-[30rem] md:p-4">
        <div className="relative me-15 flex h-12 items-center rounded-full bg-background p-0.5 shadow-md ring-1 ring-black/5 md:me-0">
          <span className="flex h-11 shrink-0 items-center gap-2 ps-3 pe-2 md:pe-3">
            <LogoMark className="size-7" />
            <Wordmark className="hidden text-xl md:inline" />
          </span>
          <span
            aria-hidden="true"
            className="me-1 hidden h-6 w-px bg-border md:block"
          />
          <span className="flex h-11 flex-1 items-center gap-2 ps-2 text-base text-muted-foreground">
            <Search aria-hidden="true" className="size-4" />
            {t("Search.placeholder")}
          </span>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 rounded-t-3xl bg-background pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_rgba(15,40,38,0.14)] md:hidden">
        <div className="flex min-h-14 flex-col items-center gap-1.5 px-5 pt-2 pb-3">
          <span
            aria-hidden="true"
            className="h-1 w-10 rounded-full bg-muted-foreground/30"
          />
          <span className="flex w-full items-center justify-between gap-2">
            <span className="font-semibold">{t("List.title")}</span>
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              {t("Map.loading")}
              <ChevronUp aria-hidden="true" className="size-4" />
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
