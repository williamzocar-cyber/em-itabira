"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  BasicsFields,
  DetailsFields,
  ContactFields,
  LocationFields,
} from "@/components/add/place-fields";
import { PageShell } from "@/components/page-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { useAuth, useProfile } from "@/lib/auth/auth-provider";
import { fetchPlaceDetail, placePath } from "@/lib/places/api";
import {
  CommunityError,
  detailToDraft,
  diffDraft,
  editPlace,
  type CommunityErrorKey,
} from "@/lib/places/community";
import { draftSchema, type PlaceDraft } from "@/lib/places/create";
import type { PlaceDetail } from "@/lib/places/schema";
import { cn } from "@/lib/utils";
import { ModeratorTools } from "./moderator-tools";

/** /{locale}/place/{id}/edit (SPEC 8.1, 6.5). */
export function EditPlaceScreen({ id }: { id: string }) {
  const t = useTranslations("Edit");
  const tAuth = useTranslations("Auth");
  const tDetail = useTranslations("PlaceDetail");
  const { user, loading } = useAuth();
  const place = useQuery({
    queryKey: ["place", id],
    queryFn: () => fetchPlaceDetail(id),
  });

  if (loading || place.isPending) {
    return (
      <PageShell title={t("title")}>
        <p className="text-muted-foreground">{tDetail("loading")}</p>
      </PageShell>
    );
  }
  if (!place.data) {
    return (
      <PageShell title={t("title")}>
        <p>{place.isError ? tDetail("error") : tDetail("notFound")}</p>
      </PageShell>
    );
  }
  if (!user) {
    return (
      <PageShell title={t("title")}>
        <p>{tAuth("requiredToAdd")}</p>
        <Link
          href={{ pathname: "/login", query: { next: `/place/${id}/edit` } }}
          className={cn(buttonVariants(), "h-11 self-start px-6")}
        >
          {tAuth("title")}
        </Link>
      </PageShell>
    );
  }
  // key: a fresh form for each place
  return <EditForm key={place.data.id} place={place.data} />;
}

function EditForm({ place }: { place: PlaceDetail }) {
  const t = useTranslations("Edit");
  const tErr = useTranslations("CommunityErrors");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const profile = useProfile();
  const [original] = useState(() => detailToDraft(place));
  const form = useForm<PlaceDraft>({
    resolver: zodResolver(draftSchema),
    defaultValues: original,
    mode: "onTouched",
  });
  const [result, setResult] = useState<"applied" | "suggested" | null>(null);
  const [error, setError] = useState<CommunityErrorKey | null>(null);

  const trusted = ["trusted", "moderator", "admin"].includes(
    profile.data?.role ?? "member",
  );
  const placeHref = `/${locale}${placePath(place)}`;

  const submit = form.handleSubmit(async (values) => {
    setError(null);
    const changes = diffDraft(original, values);
    if (Object.keys(changes).length === 0) {
      setError("no_changes");
      return;
    }
    try {
      const outcome = await editPlace(place.id, changes);
      setResult(outcome);
      if (outcome === "applied") {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
          queryClient.invalidateQueries({ queryKey: ["places"] }),
        ]);
      }
    } catch (e) {
      setError(e instanceof CommunityError ? e.key : "generic");
    }
  });

  if (result) {
    return (
      <PageShell>
        <div className="flex flex-col items-start gap-4 py-6">
          <CircleCheck aria-hidden="true" className="size-12 text-primary" />
          <h1 className="text-2xl font-semibold">
            {result === "applied" ? t("applied") : t("suggested")}
          </h1>
          <a href={placeHref} className={cn(buttonVariants(), "h-11 px-4")}>
            {t("backToPlace")}
          </a>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell title={t("title")}>
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">
        {trusted ? t("introTrusted") : t("introMember")}
      </p>
      <ModeratorTools place={place} />
      <form onSubmit={submit} noValidate className="flex flex-col gap-8 pb-24">
        <BasicsFields form={form} showPrivateHome={false} />
        <LocationFields
          form={form}
          help={t("moveMap")}
          autoLocate={false}
          onAddressEdited={() => {}}
        />
        <ContactFields form={form} />
        <DetailsFields form={form}>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {tErr(error)}
            </p>
          )}
        </DetailsFields>

        <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-background/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mx-auto flex max-w-xl gap-2">
            <a
              href={placeHref}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-12 flex-1",
              )}
            >
              {t("backToPlace")}
            </a>
            <Button
              type="submit"
              className="h-12 flex-1"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting ? t("saving") : t("save")}
            </Button>
          </div>
        </div>
      </form>
    </PageShell>
  );
}
