import { getSupabase } from "@/lib/supabase/client";
import { processPhoto } from "./process";

export const PENDING_BUCKET = "photos-pending";
export const PUBLIC_BUCKET = "photos-public";

export type PhotoErrorKey =
  "unsupported" | "rate_limited" | "muted" | "generic";

export class PhotoError extends Error {
  constructor(public readonly key: PhotoErrorKey) {
    super(key);
  }
}

/** Public URL of an approved photo (served by Supabase Storage, cacheable). */
export function publicPhotoUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/storage/v1/object/public/${PUBLIC_BUCKET}/${path}`;
}

/**
 * Resizes and cleans the photo on the device, uploads it to the private pending
 * bucket and records it as "pending". A moderator approves it later (SPEC 7).
 */
export async function uploadPlacePhoto(
  placeId: string,
  userId: string,
  file: Blob,
) {
  let processed;
  try {
    processed = await processPhoto(file);
  } catch {
    throw new PhotoError("unsupported");
  }

  const supabase = getSupabase();
  const id = crypto.randomUUID();
  const folder = `${placeId}/${userId}`;
  const mainPath = `${folder}/${id}.${processed.extension}`;
  const thumbPath = `${folder}/${id}_thumb.${processed.extension}`;
  const bucket = supabase.storage.from(PENDING_BUCKET);

  const uploads = await Promise.all([
    bucket.upload(mainPath, processed.main, {
      contentType: processed.main.type,
      upsert: false,
    }),
    bucket.upload(thumbPath, processed.thumb, {
      contentType: processed.thumb.type,
      upsert: false,
    }),
  ]);
  if (uploads.some((u) => u.error)) {
    await bucket.remove([mainPath, thumbPath]);
    throw new PhotoError("generic");
  }

  const { error } = await supabase.from("photos").insert({
    id,
    place_id: placeId,
    user_id: userId,
    storage_path: mainPath,
    thumb_path: thumbPath,
    width: processed.width,
    height: processed.height,
  });
  if (error) {
    await bucket.remove([mainPath, thumbPath]);
    const key =
      error.message === "rate_limited" || error.message === "muted"
        ? error.message
        : "generic";
    throw new PhotoError(key);
  }
  return id;
}
