"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth/auth-provider";
import {
  CommunityError,
  pendingSuggestions,
  reviewSuggestion,
  type CommunityErrorKey,
  type Suggestion,
} from "@/lib/places/community";
import type { PlaceDetail } from "@/lib/places/schema";

const ENUM_NAMESPACES = {
  category: "Categories",
} as const;

export function useChangeLines() {
  const t = useTranslations("Community");
  const tCat = useTranslations("Categories");
  const tOpen = useTranslations("Open");
  const tAdd = useTranslations("Add");

  const enumLabel = (field: keyof typeof ENUM_NAMESPACES, value: string) => {
    const translate = {
      category: tCat,
    }[field];
    return (translate as (key: string) => string)(value);
  };

  return (changes: Suggestion["changes"]) => {
    const lines: { label: string; value: string }[] = [];
    for (const [field, value] of Object.entries(changes)) {
      if (field === "lat") continue;
      if (field === "lng") {
        lines.push({
          label: t("fields.location"),
          value: t("locationChanged"),
        });
      } else if (field === "hours") {
        lines.push({ label: t("fields.hours"), value: t("hoursChanged") });
      } else if (field in ENUM_NAMESPACES && typeof value === "string") {
        lines.push({
          label: t(`fields.${field}` as "fields.name"),
          value: enumLabel(field as keyof typeof ENUM_NAMESPACES, value),
        });
      } else if (field === "hours_type" && typeof value === "string") {
        const label =
          value === "always"
            ? tOpen("always")
            : value === "custom"
              ? tAdd("hours.custom")
              : tAdd("contact.unknown");
        lines.push({ label: t("fields.hours_type"), value: label });
      } else if (field === "delivery" && typeof value === "boolean") {
        lines.push({
          label: t("fields.delivery"),
          value: value ? t("yes") : t("no"),
        });
      } else if (field === "directions" && value && typeof value === "object") {
        const text = Object.values(value as Record<string, string | null>)
          .filter(Boolean)
          .join(" / ");
        lines.push({
          label: t("fields.directions"),
          value: text || t("emptyValue"),
        });
      } else if (
        field in
        {
          name: 1,
          address: 1,
          bairro: 1,
          cep: 1,
          city: 1,
          notes: 1,
          whatsapp: 1,
          telefone: 1,
          instagram: 1,
          website: 1,
          cnpj: 1,
          faixa_preco: 1,
        }
      ) {
        lines.push({
          label: t(`fields.${field}` as "fields.name"),
          value: typeof value === "string" && value ? value : t("emptyValue"),
        });
      }
    }
    return lines;
  };
}

/**
 * Members' edit suggestions, shown to trusted members who confirmed this place
 * and to regional moderators (SPEC 6.5). Two trusted approvals apply a change.
 */
export function PendingSuggestions({ place }: { place: PlaceDetail }) {
  const t = useTranslations("Community");
  const tErr = useTranslations("CommunityErrors");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const describe = useChangeLines();
  const suggestions = useQuery({
    queryKey: ["suggestions", place.id, user?.id],
    queryFn: () => pendingSuggestions(place.id),
    enabled: Boolean(user),
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<CommunityErrorKey | null>(null);
  const [voted, setVoted] = useState(false);

  if (!suggestions.data || suggestions.data.length === 0) {
    return voted ? (
      <p role="status" className="text-sm text-primary">
        {t("voteRecorded")}
      </p>
    ) : null;
  }

  async function vote(id: string, approve: boolean) {
    setBusyId(id);
    setError(null);
    try {
      await reviewSuggestion(id, approve);
      setVoted(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["suggestions", place.id] }),
        queryClient.invalidateQueries({ queryKey: ["place", place.id] }),
      ]);
    } catch (e) {
      setError(e instanceof CommunityError ? e.key : "generic");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-primary/30 p-3">
      <h3 className="font-semibold">{t("suggestionsTitle")}</h3>
      <p className="text-sm text-muted-foreground">{t("suggestionsIntro")}</p>
      {suggestions.data.map((s) => (
        <article key={s.id} className="flex flex-col gap-2 border-t pt-3">
          {s.author_name && (
            <p className="text-xs text-muted-foreground">
              {t("suggestedBy", { name: s.author_name })}
            </p>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {describe(s.changes).map((line) => (
              <div key={line.label} className="contents">
                <dt className="text-muted-foreground">{line.label}</dt>
                <dd className="break-words">{line.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex gap-2">
            <Button
              className="h-11 flex-1"
              disabled={busyId !== null}
              onClick={() => vote(s.id, true)}
            >
              {t("approve")}
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1"
              disabled={busyId !== null}
              onClick={() => vote(s.id, false)}
            >
              {t("reject")}
            </Button>
          </div>
        </article>
      ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {tErr(error)}
        </p>
      )}
    </section>
  );
}
