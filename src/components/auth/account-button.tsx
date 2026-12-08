"use client";

import { CircleUserRound, LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { cn } from "@/lib/utils";

/** Round button in the top bar: profile when signed in, sign-in otherwise. */
export function AccountButton({ className }: { className?: string }) {
  const t = useTranslations("Auth");
  const { user, loading } = useAuth();
  const signedIn = !loading && user !== null;
  const label = signedIn ? t("account") : t("title");

  return (
    <Link
      href={signedIn ? "/profile" : "/login"}
      aria-label={label}
      title={label}
      className={cn(
        buttonVariants({
          variant: signedIn ? "default" : "outline",
          size: "icon-lg",
        }),
        "size-11 shrink-0 rounded-full shadow-md",
        className,
      )}
    >
      {signedIn ? (
        <CircleUserRound aria-hidden="true" />
      ) : (
        <LogIn aria-hidden="true" />
      )}
    </Link>
  );
}
