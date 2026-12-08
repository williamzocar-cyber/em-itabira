import { z } from "zod";
import { isNetworkError } from "@/lib/offline/store";
import { getSupabase } from "@/lib/supabase/client";
import { emptyDraft, toCreatePayload, type PlaceDraft } from "./create";
import { PLACE_STATUSES, type PlaceDetail } from "./schema";

/** Error keys raised by the Phase 3 RPCs (supabase/migrations/*_community.sql). */
export const COMMUNITY_ERROR_KEYS = [
  "already_confirmed",
  "own_place",
  "rate_limited",
  "muted",
  "not_authenticated",
  "not_found",
  "no_changes",
  "contains_link",
  "already_reported",
  "not_allowed",
] as const;
export type CommunityErrorKey =
  (typeof COMMUNITY_ERROR_KEYS)[number] | "offline" | "generic";

export class CommunityError extends Error {
  constructor(public readonly key: CommunityErrorKey) {
    super(key);
  }
}

export function toCommunityErrorKey(
  message: string | undefined,
): CommunityErrorKey {
  return (COMMUNITY_ERROR_KEYS as readonly string[]).includes(message ?? "")
    ? (message as CommunityErrorKey)
    : "generic";
}

async function rpc<T>(
  fn: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
) {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) {
    throw new CommunityError(
      isNetworkError(error) ? "offline" : toCommunityErrorKey(error.message),
    );
  }
  return schema.parse(data);
}

// --- Confirmations (SPEC 6.4) ------------------------------------------------

export function confirmPlace(placeId: string, isStillValid: boolean) {
  return rpc(
    "confirm_place",
    { target_place_id: placeId, is_still_valid: isStillValid },
    z.object({ status: z.enum(PLACE_STATUSES), confirm_count: z.number() }),
  );
}

export async function myConfirmation(placeId: string) {
  const rows = await rpc(
    "my_confirmation",
    { target_place_id: placeId },
    z.array(z.object({ is_still_valid: z.boolean(), created_at: z.string() })),
  );
  return rows[0] ?? null;
}

// --- Ratings -----------------------------------------------------------------

export const ratingSchema = z.object({
  cleanliness: z.number().int().min(1).max(5),
  accessibility: z.number().int().min(1).max(5),
  safety: z.number().int().min(1).max(5),
});
export type Rating = z.infer<typeof ratingSchema>;

export async function myRating(
  placeId: string,
  userId: string,
): Promise<Rating | null> {
  const { data, error } = await getSupabase()
    .from("ratings")
    .select("cleanliness, accessibility, safety")
    .eq("place_id", placeId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new CommunityError("generic");
  return data ? ratingSchema.parse(data) : null;
}

export async function saveRating(
  placeId: string,
  userId: string,
  rating: Rating,
) {
  const { error } = await getSupabase()
    .from("ratings")
    .upsert({
      place_id: placeId,
      user_id: userId,
      ...ratingSchema.parse(rating),
    });
  if (error) {
    throw new CommunityError(
      isNetworkError(error) ? "offline" : toCommunityErrorKey(error.message),
    );
  }
}

// --- Reports -------------------------------------------------------------------

export const REPORT_REASONS = [
  "closed_permanently",
  "wrong_location",
  "wrong_info",
  "private_home",
  "inappropriate_photo",
  "spam",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function reportPlace(
  placeId: string,
  reason: ReportReason,
  details: string,
) {
  return rpc(
    "report_place",
    { target_place_id: placeId, reason, details: details.trim() || null },
    z.null().or(z.literal("")).or(z.undefined()),
  );
}

// --- Edits (SPEC 6.5) ----------------------------------------------------------

/** Turns a loaded place into form values for the edit page. */
export function detailToDraft(place: PlaceDetail): PlaceDraft {
  const base = emptyDraft();
  return {
    ...base,
    lng: place.lng,
    lat: place.lat,
    address: place.address ?? "",
    bairro: place.bairro ?? "",
    cep: place.cep ?? "",
    city: place.city ?? "",
    country_code: place.country_code ?? "",
    name: place.name,
    category: place.category,
    not_private_home: true, // already checked when the place was added
    whatsapp: place.whatsapp ?? "",
    telefone: place.telefone ?? "",
    instagram: place.instagram ?? "",
    website: place.website ?? "",
    delivery: place.delivery,
    cnpj: place.cnpj ?? "",
    faixa_preco: place.faixa_preco ?? "unknown",
    hours_type: place.hours_type,
    hours: place.hours_type === "custom" ? place.hours : base.hours,
    directions: {
      "pt-BR": place.directions?.["pt-BR"] ?? "",
      fr: place.directions?.fr ?? "",
      tr: place.directions?.tr ?? "",
      en: place.directions?.en ?? "",
    },
    notes: place.notes ?? "",
  };
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Only the fields that really changed, in the shape edit_place expects.
 * Moving the pin by less than ~1 m is ignored.
 */
export function diffDraft(
  original: PlaceDraft,
  edited: PlaceDraft,
): Record<string, unknown> {
  const before = toCreatePayload(original);
  const after = toCreatePayload(edited);
  const changes: Record<string, unknown> = {};
  const fields = [
    "name",
    "category",
    "address",
    "bairro",
    "cep",
    "city",
    "whatsapp",
    "telefone",
    "instagram",
    "website",
    "delivery",
    "cnpj",
    "faixa_preco",
    "hours_type",
    "directions",
    "notes",
  ] as const;
  for (const field of fields) {
    if (!sameJson(before[field], after[field])) changes[field] = after[field];
  }
  const moved =
    Math.abs(before.lng - after.lng) > 0.00001 ||
    Math.abs(before.lat - after.lat) > 0.00001;
  if (moved) {
    changes.lng = after.lng;
    changes.lat = after.lat;
  }
  const hoursBefore = before.hours_type === "custom" ? before.hours : [];
  const hoursAfter = after.hours_type === "custom" ? after.hours : [];
  const sortHours = (h: typeof hoursAfter) =>
    [...h].sort(
      (a, b) => a.weekday - b.weekday || a.opens.localeCompare(b.opens),
    );
  if (!sameJson(sortHours(hoursBefore), sortHours(hoursAfter)))
    changes.hours = hoursAfter;
  return changes;
}

export function editPlace(placeId: string, changes: Record<string, unknown>) {
  return rpc(
    "edit_place",
    { target_place_id: placeId, changes },
    z.enum(["applied", "suggested"]),
  );
}

export const suggestionSchema = z.object({
  id: z.uuid(),
  changes: z.record(z.string(), z.unknown()),
  created_at: z.string(),
  author_name: z.string().nullable(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;

export function pendingSuggestions(placeId: string) {
  return rpc(
    "pending_suggestions",
    { target_place_id: placeId },
    z.array(suggestionSchema),
  );
}

export function reviewSuggestion(suggestionId: string, approve: boolean) {
  return rpc(
    "review_suggestion",
    { target_suggestion_id: suggestionId, approve },
    z.enum(["pending", "approved", "rejected"]),
  );
}

// --- GDPR (SPEC 8.6) -----------------------------------------------------------

export function exportMyData() {
  return rpc("export_my_data", {}, z.record(z.string(), z.unknown()));
}

export function deleteMyAccount() {
  return rpc(
    "delete_my_account",
    {},
    z.null().or(z.literal("")).or(z.undefined()),
  );
}
