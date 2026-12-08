import type { PlaceStatus } from "./schema";

/** Pin colours (SPEC 8.2, 13). Shared by the map layers and the list dots. */
export const STATUS_COLORS: Record<PlaceStatus, string> = {
  verified: "#0f766e",
  unverified: "#6b7280",
  maybe_closed: "#ea580c",
  closed: "#374151",
  hidden: "#374151",
};

export type StatusTone = "verified" | "unverified" | "warning" | "closed";

export function statusTone(status: PlaceStatus, isStale: boolean): StatusTone {
  if (status === "maybe_closed") return "warning";
  if (status === "closed" || status === "hidden") return "closed";
  if (status === "verified" && !isStale) return "verified";
  return "unverified";
}
