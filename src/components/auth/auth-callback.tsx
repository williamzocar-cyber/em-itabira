"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { PageShell } from "@/components/page-shell";
import { buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { safeNextPath } from "@/lib/auth/redirect";
import { cn } from "@/lib/utils";

/**
 * Landing page of the sign-in link and of Google sign-in. supabase-js reads the
 * one-time ?code from the URL by itself (PKCE); we only wait and redirect.
 */
export function AuthCallback() {
  const t = useTranslations("Auth");
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const failedInUrl =
    searchParams.has("error") || searchParams.has("error_description");
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  const failed = failedInUrl || (!loading && !user);

  return (
    <PageShell title={failed ? t("title") : undefined}>
      {failed ? (
        <>
          <p role="alert">{t("callbackFailed")}</p>
          <Link
            href={{ pathname: "/login", query: next === "/" ? {} : { next } }}
            className={cn(buttonVariants(), "h-11 self-start px-4")}
          >
            {t("title")}
          </Link>
        </>
      ) : (
        <p className="text-muted-foreground">{t("callbackWorking")}</p>
      )}
    </PageShell>
  );
}
