"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { z } from "zod";
import { PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { useAuth } from "@/lib/auth/auth-provider";
import { authCallbackUrl, safeNextPath } from "@/lib/auth/redirect";
import { getSupabase, isGoogleAuthEnabled } from "@/lib/supabase/client";

type ErrorKey = "invalidEmail" | "invalidCode" | "tooMany" | "genericError";

function errorKey(
  error: { status?: number; code?: string } | null,
  fallback: ErrorKey,
): ErrorKey {
  if (!error) return fallback;
  if (error.status === 429 || error.code === "over_email_send_rate_limit")
    return "tooMany";
  if (
    error.code === "email_address_invalid" ||
    error.code === "validation_failed"
  )
    return "invalidEmail";
  if (error.code === "otp_expired" || error.status === 403)
    return "invalidCode";
  return fallback;
}

const inputClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3";

export function LoginScreen() {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const { user, loading } = useAuth();

  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | null>(null);

  // Already signed in (or just verified): go where the user wanted to go.
  useEffect(() => {
    if (!loading && user) router.replace(next);
  }, [loading, user, next, router]);

  async function sendLink(event?: React.FormEvent) {
    event?.preventDefault();
    if (!z.email().safeParse(email.trim()).success) {
      setError("invalidEmail");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error } = await getSupabase().auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: authCallbackUrl(
            window.location.origin,
            locale,
            next,
          ),
          shouldCreateUser: true,
        },
      });
      if (error) setError(errorKey(error, "genericError"));
      else setStep("code");
    } catch {
      // Network failure or missing Supabase config: never leave the button stuck.
      setError("genericError");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await getSupabase().auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: "email",
      });
      if (error) setError(errorKey(error, "invalidCode"));
    } catch {
      setError("genericError");
    } finally {
      setBusy(false);
    }
    // On success the auth listener updates `user` and the effect above redirects.
  }

  async function signInWithGoogle() {
    setError(null);
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: authCallbackUrl(window.location.origin, locale, next),
      },
    });
    if (error) setError("genericError");
  }

  return (
    <PageShell title={step === "email" ? t("title") : t("checkEmail")}>
      {step === "email" ? (
        <>
          <p className="text-muted-foreground">{t("intro")}</p>
          <form onSubmit={sendLink} className="flex flex-col gap-3" noValidate>
            <label htmlFor="email" className="text-sm font-medium">
              {t("emailLabel")}
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error === "invalidEmail" || undefined}
              aria-describedby={error ? "login-error" : undefined}
              className={inputClass}
            />
            <Button type="submit" className="h-11" disabled={busy}>
              {busy ? t("sending") : t("sendLink")}
            </Button>
          </form>
          {isGoogleAuthEnabled() && (
            <>
              <p className="text-center text-sm text-muted-foreground">
                {t("or")}
              </p>
              <Button
                variant="outline"
                className="h-11"
                onClick={signInWithGoogle}
              >
                {t("google")}
              </Button>
            </>
          )}
        </>
      ) : (
        <>
          <p>{t("sentTo", { email: email.trim() })}</p>
          <form onSubmit={verifyCode} className="flex flex-col gap-3">
            <label htmlFor="code" className="text-sm font-medium">
              {t("codeLabel")}
            </label>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-invalid={error === "invalidCode" || undefined}
              aria-describedby={error ? "login-error" : undefined}
              className={`${inputClass} tracking-[0.4em] tabular-nums`}
            />
            <Button
              type="submit"
              className="h-11"
              disabled={busy || code.length !== 6}
            >
              {busy ? t("verifying") : t("verify")}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="ghost"
              className="h-11"
              onClick={() => sendLink()}
              disabled={busy}
            >
              {t("resend")}
            </Button>
            <Button
              variant="ghost"
              className="h-11"
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
              }}
            >
              {t("otherEmail")}
            </Button>
          </div>
        </>
      )}

      {error && (
        <p id="login-error" role="alert" className="text-sm text-destructive">
          {t(error)}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("privacy")}</p>
    </PageShell>
  );
}
