import type { GrowItemUpdate, GrowStatus, NewGrowCrop, NewGrowPlan } from "@fernforest/shared-types";
import { GROW_LIMITS, GROW_STATUSES, isIsoDate } from "@/lib/grow";
import { jsonError } from "./accountInput";
import { GrowInputError } from "./grow";

// Request parsing for the /api/admin/grow/* routes. Each parser throws
// GrowInputError with a message that can be shown to the admin as-is.

export function parseId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function integer(value: unknown, label: string, min: number, max: number): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max) {
    throw new GrowInputError(`${label} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

function decimal(value: unknown, label: string, max: number): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) {
    throw new GrowInputError(`${label} must be a number from 0 to ${max}`);
  }
  return Math.round(n * 100) / 100;
}

function trays(value: unknown): number {
  return integer(value, "Trays", 1, GROW_LIMITS.trays);
}

export function parseCrop(body: Record<string, unknown>, partial: false): NewGrowCrop;
export function parseCrop(
  body: Record<string, unknown>,
  partial: true
): Partial<NewGrowCrop> & { active?: boolean };
export function parseCrop(body: Record<string, unknown>, partial: boolean) {
  const crop: Partial<NewGrowCrop> & { active?: boolean } = {};
  const present = (key: string) => !partial || body[key] !== undefined;

  if (present("name")) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) throw new GrowInputError("Crop name is required");
    if (name.length > GROW_LIMITS.cropName) throw new GrowInputError("Crop name is too long");
    crop.name = name;
  }
  if (present("growDays")) crop.growDays = integer(body.growDays, "Grow days", 1, GROW_LIMITS.growDays);
  if (!partial || body.soakHours !== undefined) {
    crop.soakHours = integer(body.soakHours ?? 0, "Soak hours", 0, GROW_LIMITS.soakHours);
  }
  if (!partial || body.seedGramsPerTray !== undefined) {
    crop.seedGramsPerTray = decimal(body.seedGramsPerTray ?? 0, "Seed grams per tray", GROW_LIMITS.seedGrams);
  }
  if (!partial || body.seedTbspPerTray !== undefined) {
    crop.seedTbspPerTray = decimal(body.seedTbspPerTray ?? 0, "Seed tablespoons per tray", GROW_LIMITS.seedTbsp);
  }
  const watering = [
    ["wateringsCool", "Cool / humid waterings", 1, GROW_LIMITS.waterings],
    ["waterMlCool", "Cool / humid water (ml)", 0, GROW_LIMITS.waterMl],
    ["wateringsNormal", "Normal waterings", 2, GROW_LIMITS.waterings],
    ["waterMlNormal", "Normal water (ml)", 0, GROW_LIMITS.waterMl],
    ["wateringsHot", "Hot / dry waterings", 3, GROW_LIMITS.waterings],
    ["waterMlHot", "Hot / dry water (ml)", 0, GROW_LIMITS.waterMl],
  ] as const;
  for (const [key, label, fallback, max] of watering) {
    if (!partial || body[key] !== undefined) {
      crop[key] = integer(body[key] ?? fallback, label, 0, max);
    }
  }
  if (partial && body.active !== undefined) crop.active = body.active === true;
  return crop;
}

function notes(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new GrowInputError("Notes must be text");
  const trimmed = value.trim();
  if (trimmed.length > GROW_LIMITS.notes) throw new GrowInputError("Notes are too long");
  return trimmed || null;
}

function marketDate(value: unknown): string {
  if (!isIsoDate(value)) throw new GrowInputError("Choose a valid market date");
  return value;
}

export function parsePlan(body: Record<string, unknown>): NewGrowPlan {
  if (!Array.isArray(body.items) || body.items.length === 0) {
    throw new GrowInputError("Add at least one crop to the plan");
  }
  if (body.items.length > GROW_LIMITS.linesPerPlan) throw new GrowInputError("Too many crops in one plan");

  // The same crop twice becomes one line with the trays added up.
  const traysByCrop = new Map<number, number>();
  for (const raw of body.items as Record<string, unknown>[]) {
    const cropId = parseId(String(raw?.cropId ?? ""));
    if (!cropId) throw new GrowInputError("Choose a crop for every line");
    traysByCrop.set(cropId, (traysByCrop.get(cropId) ?? 0) + trays(raw.trays));
  }

  return {
    marketDate: marketDate(body.marketDate),
    notes: notes(body.notes) ?? undefined,
    items: Array.from(traysByCrop, ([cropId, count]) => ({ cropId, trays: Math.min(count, GROW_LIMITS.trays) })),
  };
}

export function parsePlanUpdate(body: Record<string, unknown>) {
  return {
    marketDate: body.marketDate === undefined ? undefined : marketDate(body.marketDate),
    notes: body.notes === undefined ? undefined : notes(body.notes),
  };
}

export function parseNewItem(body: Record<string, unknown>) {
  const cropId = parseId(String(body.cropId ?? ""));
  if (!cropId) throw new GrowInputError("Choose a crop");
  return { cropId, trays: trays(body.trays) };
}

export function parseItemUpdate(body: Record<string, unknown>): GrowItemUpdate {
  const update: GrowItemUpdate = {};
  if (body.trays !== undefined) update.trays = trays(body.trays);
  if (body.status !== undefined) {
    if (!GROW_STATUSES.includes(body.status as GrowStatus)) throw new GrowInputError("Unknown status");
    update.status = body.status as GrowStatus;
  }
  if (body.yieldGrams !== undefined) {
    update.yieldGrams =
      body.yieldGrams === null || body.yieldGrams === ""
        ? null
        : decimal(body.yieldGrams, "Harvest yield", GROW_LIMITS.yieldGrams);
  }
  return update;
}

/** Runs a route body; input errors become 400s, anything else a logged 500. */
export async function handleGrow(action: string, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GrowInputError) return jsonError(error.message, 400);
    console.error(`Grow planner: could not ${action}:`, error);
    return jsonError(`Could not ${action} right now. Please try again.`, 500);
  }
}
