import { z } from "zod";
import { PENDING_BUCKET } from "@/lib/photos/upload";
import { PLACE_CATEGORIES, type PlaceStatus } from "@/lib/places/schema";
import { getSupabase } from "@/lib/supabase/client";

export const MODERATION_TABS = [
  "photos",
  "reports",
  "suggestions",
  "unverified",
  "maybe_closed",
] as const;
export type ModerationTab = (typeof MODERATION_TABS)[number];

export const MODERATION_ERROR_KEYS = [
  "not_allowed",
  "not_found",
  "too_many_photos",
  "cannot_revert",
] as const;
export type ModerationErrorKey =
  (typeof MODERATION_ERROR_KEYS)[number] | "generic";

export class ModerationError extends Error {
  constructor(public readonly key: ModerationErrorKey) {
    super(key);
  }
}

export function toModerationErrorKey(
  message: string | undefined,
): ModerationErrorKey {
  return (MODERATION_ERROR_KEYS as readonly string[]).includes(message ?? "")
    ? (message as ModerationErrorKey)
    : "generic";
}

async function call<T>(
  fn: string,
  args: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args);
  if (error) throw new ModerationError(toModerationErrorKey(error.message));
  return schema.parse(data);
}

const nothing = z.null().or(z.literal("")).or(z.undefined());

const base = {
  id: z.uuid(),
  place_id: z.uuid(),
  place_name: z.string(),
  place_slug: z.string(),
  author_id: z.uuid().nullable(),
  author_name: z.string().nullable(),
  created_at: z.string(),
};

export const photoItemSchema = z.object({
  ...base,
  storage_path: z.string(),
  thumb_path: z.string().nullable(),
});
export const reportItemSchema = z.object({
  ...base,
  place_status: z.string(),
  reason: z.string(),
  details: z.string().nullable(),
});
export const suggestionItemSchema = z.discriminatedUnion("kind", [
  z.object({
    ...base,
    kind: z.literal("suggestion"),
    changes: z.record(z.string(), z.unknown()),
  }),
  z.object({
    ...base,
    kind: z.literal("revision"),
    source: z.string(),
    before: z.record(z.string(), z.unknown()).nullable(),
    after: z.record(z.string(), z.unknown()).nullable(),
  }),
]);
export const placeItemSchema = z.object({
  ...base,
  category: z.enum(PLACE_CATEGORIES),
  city: z.string().nullable(),
  status: z.string(),
  confirm_count: z.number(),
});

export type PhotoItem = z.infer<typeof photoItemSchema>;
export type ReportItem = z.infer<typeof reportItemSchema>;
export type SuggestionItem = z.infer<typeof suggestionItemSchema>;
export type PlaceItem = z.infer<typeof placeItemSchema>;

export const fetchCounts = () =>
  call("moderation_counts", {}, z.record(z.enum(MODERATION_TABS), z.number()));

export const fetchPhotos = () =>
  call("moderation_queue", { tab: "photos" }, z.array(photoItemSchema));
export const fetchReports = () =>
  call("moderation_queue", { tab: "reports" }, z.array(reportItemSchema));
export const fetchSuggestions = () =>
  call(
    "moderation_queue",
    { tab: "suggestions" },
    z.array(suggestionItemSchema),
  );
export const fetchPlaces = (tab: "unverified" | "maybe_closed") =>
  call("moderation_queue", { tab }, z.array(placeItemSchema));

/** Short-lived link to a pending (private) photo, readable by regional moderators. */
export async function pendingPhotoUrl(path: string): Promise<string> {
  const { data, error } = await getSupabase()
    .storage.from(PENDING_BUCKET)
    .createSignedUrl(path, 600);
  if (error || !data) throw new ModerationError("generic");
  return data.signedUrl;
}

/** Approve/reject goes through the photo-review Edge Function (moves the files). */
export async function reviewPhoto(
  photoId: string,
  approve: boolean,
  reason?: string,
) {
  const { data, error } = await getSupabase().functions.invoke("photo-review", {
    body: { photo_id: photoId, action: approve ? "approve" : "reject", reason },
  });
  if (error) {
    let key: ModerationErrorKey = "generic";
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === "function") {
      try {
        const body = (await context.json()) as { error?: string };
        key = toModerationErrorKey(body.error);
      } catch {
        // keep generic
      }
    }
    throw new ModerationError(key);
  }
  return z.object({ status: z.enum(["approved", "rejected"]) }).parse(data);
}

export const setPlaceStatus = (placeId: string, status: PlaceStatus) =>
  call(
    "set_place_status",
    { target_place_id: placeId, new_status: status },
    nothing,
  );
export const resolveReport = (reportId: string, accept: boolean) =>
  call("resolve_report", { target_report_id: reportId, accept }, nothing);
export const revertRevision = (revisionId: string) =>
  call("revert_revision", { target_revision_id: revisionId }, nothing);
export const muteUser = (userId: string, days = 7) =>
  call("mute_user", { target_user_id: userId, days }, nothing);
export const setCoverPhoto = (photoId: string) =>
  call("set_cover_photo", { target_photo_id: photoId }, nothing);
export const moderateSuggestion = (suggestionId: string, approve: boolean) =>
  call(
    "review_suggestion",
    { target_suggestion_id: suggestionId, approve },
    z.string(),
  );
export const movePhoto = (photoId: string, direction: -1 | 1) =>
  call("move_photo", { target_photo_id: photoId, direction }, nothing);
