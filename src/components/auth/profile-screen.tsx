"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { z } from "zod";
import { MyDataSection } from "@/components/auth/my-data-section";
import { PageShell } from "@/components/page-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { User } from "@supabase/supabase-js";
import { useAuth, useProfile, type Profile } from "@/lib/auth/auth-provider";
import { volunteerNumber } from "@/lib/auth/redirect";
import { placePath } from "@/lib/places/api";
import { PLACE_STATUSES } from "@/lib/places/schema";
import { getSupabase } from "@/lib/supabase/client";
import { containsLink } from "@/lib/text";
import { cn } from "@/lib/utils";

const myPlaceSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  status: z.enum(PLACE_STATUSES),
});

async function fetchMyPlaces(userId: string) {
  const { data, error } = await getSupabase()
    .from("places")
    .select("id, slug, name, status")
    .eq("created_by", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return z.array(myPlaceSchema).parse(data);
}

const fieldClass =
  "border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3";

export function ProfileScreen() {
  const t = useTranslations("Profile");
  const tAuth = useTranslations("Auth");
  const tLoading = useTranslations("PlaceDetail");
  const router = useRouter();
  const { user, loading } = useAuth();
  const profile = useProfile();
  // Remember whether someone was signed in on this page: after "sign out" we go
  // home, while a visitor who was never signed in is sent to the sign-in page.
  const [hadUser, setHadUser] = useState(false);
  if (user && !hadUser) setHadUser(true);

  useEffect(() => {
    if (loading || user) return;
    router.replace(
      hadUser ? "/" : { pathname: "/login", query: { next: "/profile" } },
    );
  }, [loading, user, hadUser, router]);

  if (user && profile.isError) {
    // Never leave the user stuck on a loading text: explain and offer a way out.
    return (
      <PageShell title={t("title")}>
        <p role="alert">{t("loadError")}</p>
        <Button
          variant="outline"
          className="h-11 self-start px-6"
          onClick={() => getSupabase().auth.signOut({ scope: "local" })}
        >
          {tAuth("signOut")}
        </Button>
      </PageShell>
    );
  }
  if (!user || !profile.data) {
    return (
      <PageShell title={t("title")}>
        <p className="text-muted-foreground">{tLoading("loading")}</p>
      </PageShell>
    );
  }
  // The form starts from the loaded profile (key resets it if the profile changes elsewhere).
  return (
    <ProfileForm key={profile.data.id} user={user} profile={profile.data} />
  );
}

function ProfileForm({ user, profile }: { user: User; profile: Profile }) {
  const t = useTranslations("Profile");
  const tModeration = useTranslations("Moderation");
  const tAuth = useTranslations("Auth");
  const tStatus = useTranslations("Status");
  const tLocale = useTranslations("LocaleSwitcher");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const myPlaces = useQuery({
    queryKey: ["my-places", user.id],
    queryFn: () => fetchMyPlaces(user.id),
  });

  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [preferredLocale, setPreferredLocale] = useState(
    profile.preferred_locale,
  );
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(
    "idle",
  );

  const fallback = t("volunteerName", { number: volunteerNumber(user.id) });
  const nameInvalid =
    displayName.trim().length > 60 || containsLink(displayName);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (nameInvalid) return;
    setStatus("saving");
    const { error } = await getSupabase()
      .from("profiles")
      .update({
        display_name: displayName.trim() === "" ? null : displayName.trim(),
        preferred_locale: preferredLocale,
      })
      .eq("id", user.id);
    if (error) {
      setStatus("error");
      return;
    }
    setStatus("saved");
    await queryClient.invalidateQueries({ queryKey: ["profile", user.id] });
  }

  async function signOut() {
    // ProfileScreen then sees "no user" and goes back to the map.
    await getSupabase().auth.signOut();
  }

  return (
    <PageShell title={t("title")}>
      {profile.display_name === null && <p>{t("welcome")}</p>}

      <dl className="text-sm">
        <dt className="text-muted-foreground">{t("email")}</dt>
        <dd className="font-medium break-all">{user.email}</dd>
      </dl>

      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="display-name" className="text-sm font-medium">
            {t("displayName")}
          </label>
          <input
            id="display-name"
            value={displayName}
            maxLength={80}
            onChange={(e) => {
              setDisplayName(e.target.value);
              setStatus("idle");
            }}
            placeholder={fallback}
            aria-invalid={nameInvalid || undefined}
            aria-describedby="display-name-hint"
            className={fieldClass}
          />
          <p id="display-name-hint" className="text-xs text-muted-foreground">
            {nameInvalid
              ? t("displayNameInvalid")
              : t("displayNameHint", { fallback })}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="preferred-locale" className="text-sm font-medium">
            {t("language")}
          </label>
          <select
            id="preferred-locale"
            value={preferredLocale}
            onChange={(e) => {
              setPreferredLocale(e.target.value as Profile["preferred_locale"]);
              setStatus("idle");
            }}
            className={fieldClass}
          >
            {routing.locales.map((l) => (
              <option key={l} value={l} lang={l}>
                {tLocale(`names.${l}`)}
              </option>
            ))}
          </select>
        </div>

        <Button
          type="submit"
          className="h-11 self-start px-6"
          disabled={status === "saving" || nameInvalid}
        >
          {status === "saving" ? t("saving") : t("save")}
        </Button>
        <p aria-live="polite" className="text-sm">
          {status === "saved" && t("saved")}
          {status === "error" && (
            <span className="text-destructive">{t("saveError")}</span>
          )}
        </p>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("myPlaces")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("contributions", { count: profile.accepted_contributions })}
        </p>
        {myPlaces.data && myPlaces.data.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("noPlaces")}</p>
        )}
        {myPlaces.data && myPlaces.data.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {myPlaces.data.map((place) => (
              <li key={place.id}>
                <a
                  href={`/${locale}${placePath(place)}`}
                  className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 hover:bg-muted/60"
                >
                  <span className="truncate font-medium">{place.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {tStatus(place.status)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(profile.role === "moderator" || profile.role === "admin") && (
        <Link
          href="/moderation"
          className={cn(buttonVariants(), "h-11 self-start px-4")}
        >
          {tModeration("link")}
        </Link>
      )}

      <MyDataSection />

      <Button
        variant="outline"
        className="h-11 self-start px-6"
        onClick={signOut}
      >
        {tAuth("signOut")}
      </Button>
    </PageShell>
  );
}
