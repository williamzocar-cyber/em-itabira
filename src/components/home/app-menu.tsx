"use client";

import {
  CircleUserRound,
  Home as HomeIcon,
  Info,
  KeyRound,
  LockKeyhole,
  LogIn,
  Map as MapIcon,
  Plus,
  ScrollText,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { LogoMark, Wordmark } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAuth, useProfile } from "@/lib/auth/auth-provider";

function MenuLink({
  href,
  icon,
  children,
  current = false,
  onNavigate,
}: {
  href: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  current?: boolean;
  onNavigate: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={current ? "page" : undefined}
        onClick={onNavigate}
        className="flex min-h-12 items-center gap-4 rounded-full px-4 text-[15px] hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:font-medium aria-[current=page]:text-primary"
      >
        <span aria-hidden="true" className="[&_svg]:size-5">
          {icon}
        </span>
        {children}
      </Link>
    </li>
  );
}

/**
 * Slide-out menu from the start side: every page and the language picker live
 * here, so the map screen keeps only search, filters and the map itself.
 * Native modal <dialog>: focus trap, Esc and the backdrop come for free.
 */
export function AppMenu({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("Menu");
  const tAdd = useTranslations("Add");
  const tAuth = useTranslations("Auth");
  const tModeration = useTranslations("Moderation");
  const tAdmin = useTranslations("Admin");
  const tLocale = useTranslations("LocaleSwitcher");
  const { user, loading } = useAuth();
  const profile = useProfile();
  const signedIn = !loading && user !== null;
  const role = profile.data?.role;
  const canModerate = role === "moderator" || role === "admin";
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      id="app-menu"
      aria-label={t("title")}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-y-0 start-0 end-auto m-0 h-dvh max-h-dvh w-80 max-w-[85vw] bg-background p-0 text-foreground shadow-2xl backdrop:bg-black/35 open:flex open:animate-in open:flex-col open:duration-200 motion-reduce:open:animate-none open:ltr:slide-in-from-left open:rtl:slide-in-from-right"
    >
      <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-4">
        <div className="flex flex-col gap-3">
          <span className="flex items-center gap-3">
            <LogoMark className="size-9" />
            <Wordmark className="text-[1.75rem]" />
          </span>
          <span className="text-sm text-muted-foreground">{t("tagline")}</span>
        </div>
        <Button
          variant="ghost"
          size="icon-lg"
          className="-me-2 size-11 shrink-0 rounded-full"
          onClick={onClose}
          aria-label={t("close")}
        >
          <X aria-hidden="true" />
        </Button>
      </div>

      <nav aria-label={t("title")} className="flex-1 overflow-y-auto px-3">
        <ul className="flex flex-col gap-0.5">
          <MenuLink href="/" icon={<HomeIcon />} onNavigate={onClose}>
            {t("home")}
          </MenuLink>
          <MenuLink href="/mapa" icon={<MapIcon />} onNavigate={onClose}>
            {t("map")}
          </MenuLink>
          <MenuLink href="/add" icon={<Plus />} onNavigate={onClose}>
            {tAdd("title")}
          </MenuLink>
          <MenuLink
            href={signedIn ? "/profile" : "/login"}
            icon={signedIn ? <CircleUserRound /> : <LogIn />}
            onNavigate={onClose}
          >
            {signedIn ? tAuth("account") : tAuth("title")}
          </MenuLink>
          {canModerate && (
            <MenuLink
              href="/moderation"
              icon={<ShieldCheck />}
              onNavigate={onClose}
            >
              {tModeration("link")}
            </MenuLink>
          )}
          {role === "admin" && (
            <MenuLink href="/admin" icon={<KeyRound />} onNavigate={onClose}>
              {tAdmin("link")}
            </MenuLink>
          )}
        </ul>

        <ul className="mt-4 flex flex-col gap-0.5 border-t pt-4">
          <MenuLink href="/about" icon={<Info />} onNavigate={onClose}>
            {t("about")}
          </MenuLink>
          <MenuLink
            href="/guidelines"
            icon={<ScrollText />}
            onNavigate={onClose}
          >
            {t("guidelines")}
          </MenuLink>
          <MenuLink href="/privacy" icon={<LockKeyhole />} onNavigate={onClose}>
            {t("privacy")}
          </MenuLink>
        </ul>

        <section className="mt-4 border-t px-4 pt-4 pb-2">
          <h2 className="mb-3 text-sm font-medium text-muted-foreground">
            {tLocale("label")}
          </h2>
          <LocaleSwitcher onNavigate={onClose} />
        </section>
      </nav>

      <p className="px-8 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-xs text-muted-foreground">
        {t("promise")}
      </p>
    </dialog>
  );
}
