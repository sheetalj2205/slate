import type { Platform } from "@/contracts";

export const PLATFORM: Record<Platform, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" };

/** "2027-02-15" -> "Feb 15". Dates have no time zone, so read them as UTC. */
export function shortDate(iso: string | null): string {
  if (!iso) return "Not set";
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}
