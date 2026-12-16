import type { GrowStatus, Watering } from "@fernforest/shared-types";

// Grow planner helpers shared by the admin page and the admin API.
// Dates are "YYYY-MM-DD" strings and the arithmetic is done in UTC, so a
// date never shifts by a day because of the browser's or server's time zone.

export const GROW_STATUSES: readonly GrowStatus[] = ["planned", "soaked", "sown", "harvesting", "harvested"];

export const STATUS_LABELS: Record<GrowStatus, string> = {
  planned: "Planned",
  soaked: "Soaked",
  sown: "Sown",
  harvesting: "Harvesting",
  harvested: "Cleared",
};

export const GROW_LIMITS = {
  cropName: 60,
  notes: 500,
  growDays: 90,
  soakHours: 48,
  seedGrams: 5000,
  seedTbsp: 100,
  waterMl: 5000,
  waterings: 6,
  trays: 1000,
  yieldGrams: 1_000_000,
  linesPerPlan: 50,
  packLabel: 60,
  boxes: 10_000,
  gramsPerBox: 5000,
  sourcesPerPack: 20,
} as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/** The Monday on or before `isoDate`. */
export function startOfWeek(isoDate: string): string {
  const weekday = new Date(`${isoDate}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(isoDate, -((weekday + 6) % 7));
}

/** Today's date in the browser's own time zone, as "YYYY-MM-DD". */
export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** e.g. "Fri, 12 Dec". Adds the year when it isn't `currentYear`. */
export function formatDate(isoDate: string, currentYear?: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const showYear = currentYear !== undefined && date.getUTCFullYear() !== currentYear;
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(showYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/** "today", "tomorrow", "in 3 days", "2 days ago". */
export function relativeDay(isoDate: string, today: string): string {
  const diff = daysBetween(today, isoDate);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

/**
 * How a chosen harvest date sits against the optimal one (sow date + grow days):
 * "2 days early", "1 day late", or null when they're the same day.
 */
export function harvestOffset(harvestDate: string, readyDate: string): string | null {
  const diff = daysBetween(readyDate, harvestDate);
  if (diff === 0) return null;
  const days = `${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"}`;
  return diff < 0 ? `${days} early` : `${days} late`;
}

/** "2 tbsp", "2.5 tbsp", "0.25 tbsp". */
export function formatTbsp(tbsp: number): string {
  return `${Number(tbsp.toFixed(2))} tbsp`;
}

/** Seed for `trays` trays, e.g. "100 g · 4 tbsp"; empty when neither is set. */
export function formatSeed(trays: number, gramsPerTray: number, tbspPerTray: number): string {
  const parts: string[] = [];
  if (gramsPerTray > 0) parts.push(formatGrams(trays * gramsPerTray));
  if (tbspPerTray > 0) parts.push(formatTbsp(trays * tbspPerTray));
  return parts.join(" · ");
}

export const WATERING_CONDITIONS = [
  { label: "Cool / humid", short: "cool", times: "wateringsCool", ml: "waterMlCool" },
  { label: "Normal", short: "normal", times: "wateringsNormal", ml: "waterMlNormal" },
  { label: "Hot / dry", short: "hot", times: "wateringsHot", ml: "waterMlHot" },
] as const;

/** e.g. "Water per tray: cool 1×350 ml · normal 2×250 ml · hot 3×150 ml". */
export function describeWatering(w: Watering): string {
  const parts = WATERING_CONDITIONS.map(({ short, times, ml }) =>
    w[ml] > 0 ? `${short} ${w[times]}×${w[ml]} ml` : `${short} ${w[times]}×`
  );
  return `Water per tray: ${parts.join(" · ")}`;
}

/** Trays still in the grow room to pick from: sown and ready, or being picked. */
export function isOnHand(item: { status: GrowStatus; readyDate: string }, today: string): boolean {
  return item.status === "harvesting" || (item.status === "sown" && item.readyDate <= today);
}

export function formatGrams(grams: number): string {
  if (grams >= 1000) return `${(grams / 1000).toFixed(grams % 1000 === 0 ? 0 : 2)} kg`;
  return `${Number.isInteger(grams) ? grams : grams.toFixed(1)} g`;
}
