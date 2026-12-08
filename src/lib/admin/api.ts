import { z } from "zod";
import type { ImportRow } from "@/lib/import/csv";
import { getSupabase } from "@/lib/supabase/client";

export const ADMIN_ERROR_KEYS = [
  "not_found",
  "is_admin",
  "not_allowed",
  "invalid_rows",
  "too_many_rows",
] as const;
export type AdminErrorKey = (typeof ADMIN_ERROR_KEYS)[number] | "generic";

export class AdminError extends Error {
  constructor(public readonly key: AdminErrorKey) {
    super(key);
  }
}

export function toAdminErrorKey(message: string | undefined): AdminErrorKey {
  return (ADMIN_ERROR_KEYS as readonly string[]).includes(message ?? "")
    ? (message as AdminErrorKey)
    : "generic";
}

export const moderatorSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  display_name: z.string().nullable(),
  role: z.enum(["moderator", "admin"]),
  regions: z.array(z.string()),
});
export type Moderator = z.infer<typeof moderatorSchema>;

export async function fetchModerators(): Promise<Moderator[]> {
  const { data, error } = await getSupabase().rpc("admin_list_moderators");
  if (error) throw new AdminError(toAdminErrorKey(error.message));
  return z.array(moderatorSchema).parse(data);
}

/** Gives or removes the moderator role. Moderators work everywhere (SPEC 3). */
export async function setModerator(email: string, makeModerator: boolean) {
  const { error } = await getSupabase().rpc("admin_set_moderator", {
    target_email: email,
    make_moderator: makeModerator,
  });
  if (error) throw new AdminError(toAdminErrorKey(error.message));
}

export const IMPORT_REASONS = [
  "invalid_name",
  "invalid_category",
  "invalid_location",
  "invalid_osm_ref",
  "contains_link",
  "invalid_value",
] as const;
export type ImportReason = (typeof IMPORT_REASONS)[number];

export const importResultSchema = z.object({
  row: z.number().int(),
  outcome: z.enum(["added", "exists", "duplicate", "invalid"]),
  // Unknown database messages are shown as a generic "invalid value".
  reason: z
    .string()
    .optional()
    .transform((r): ImportReason | undefined =>
      r === undefined
        ? undefined
        : (IMPORT_REASONS as readonly string[]).includes(r)
          ? (r as ImportReason)
          : "invalid_value",
    ),
  match: z.string().optional(),
  id: z.uuid().optional(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/**
 * Bulk import (SPEC 14, Faz 8). With dryRun nothing is saved: the results show
 * what a real run would do, row by row.
 */
export async function importPlaces(
  rows: ImportRow[],
  dryRun: boolean,
): Promise<ImportResult[]> {
  const { data, error } = await getSupabase().rpc("admin_import_places", {
    rows,
    dry_run: dryRun,
  });
  if (error) throw new AdminError(toAdminErrorKey(error.message));
  return z.array(importResultSchema).parse(data);
}

export function countOutcomes(results: ImportResult[]) {
  const counts = { added: 0, exists: 0, duplicate: 0, invalid: 0 };
  for (const r of results) counts[r.outcome]++;
  return counts;
}
