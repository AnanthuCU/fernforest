import type {
  GrowCrop,
  GrowItemUpdate,
  GrowPlan,
  GrowPlanItem,
  NewGrowCrop,
  NewGrowPlan,
} from "@fernforest/shared-types";
import type { PoolClient } from "pg";
import { getPool } from "./db";

// Grow planner storage. Admin only: access is checked by middleware.ts.

export class GrowInputError extends Error {}

const WATERING_COLUMNS = (table: string) => `
  ${table}.waterings_cool AS "wateringsCool", ${table}.water_ml_cool AS "waterMlCool",
  ${table}.waterings_normal AS "wateringsNormal", ${table}.water_ml_normal AS "waterMlNormal",
  ${table}.waterings_hot AS "wateringsHot", ${table}.water_ml_hot AS "waterMlHot"`;

const CROP_COLUMNS = `
  id, name, grow_days AS "growDays", soak_hours AS "soakHours",
  seed_grams_per_tray::float8 AS "seedGramsPerTray",
  seed_tbsp_per_tray::float8 AS "seedTbspPerTray",
  ${WATERING_COLUMNS("grow_crops")}, active`;

const ITEM_COLUMNS = `
  i.id, i.plan_id AS "planId", i.crop_id AS "cropId", c.name AS "cropName",
  i.trays, i.grow_days AS "growDays", i.soak_hours AS "soakHours",
  i.seed_grams_per_tray::float8 AS "seedGramsPerTray",
  i.seed_tbsp_per_tray::float8 AS "seedTbspPerTray",
  ${WATERING_COLUMNS("c")},
  (p.market_date - i.grow_days)::text AS "sowDate",
  i.status, i.yield_grams::float8 AS "yieldGrams"`;

// ── Crops ─────────────────────────────────────────────────────────────

export async function listCrops(): Promise<GrowCrop[]> {
  const { rows } = await getPool().query(
    `SELECT ${CROP_COLUMNS} FROM grow_crops ORDER BY active DESC, name`
  );
  return rows;
}

export async function createCrop(crop: NewGrowCrop): Promise<GrowCrop> {
  try {
    const { rows } = await getPool().query(
      `INSERT INTO grow_crops (name, grow_days, soak_hours, seed_grams_per_tray, seed_tbsp_per_tray,
                               waterings_cool, water_ml_cool, waterings_normal, water_ml_normal,
                               waterings_hot, water_ml_hot)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING ${CROP_COLUMNS}`,
      [
        crop.name,
        crop.growDays,
        crop.soakHours,
        crop.seedGramsPerTray,
        crop.seedTbspPerTray,
        crop.wateringsCool,
        crop.waterMlCool,
        crop.wateringsNormal,
        crop.waterMlNormal,
        crop.wateringsHot,
        crop.waterMlHot,
      ]
    );
    return rows[0];
  } catch (error) {
    throw duplicateNameError(error) ?? error;
  }
}

export async function updateCrop(
  id: number,
  update: Partial<NewGrowCrop> & { active?: boolean }
): Promise<GrowCrop | null> {
  const columns: Record<string, unknown> = {
    name: update.name,
    grow_days: update.growDays,
    soak_hours: update.soakHours,
    seed_grams_per_tray: update.seedGramsPerTray,
    seed_tbsp_per_tray: update.seedTbspPerTray,
    waterings_cool: update.wateringsCool,
    water_ml_cool: update.waterMlCool,
    waterings_normal: update.wateringsNormal,
    water_ml_normal: update.waterMlNormal,
    waterings_hot: update.wateringsHot,
    water_ml_hot: update.waterMlHot,
    active: update.active,
  };
  const entries = Object.entries(columns).filter(([, value]) => value !== undefined);
  if (entries.length === 0) {
    const { rows } = await getPool().query(`SELECT ${CROP_COLUMNS} FROM grow_crops WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  const sets = entries.map(([column], index) => `${column} = $${index + 2}`).join(", ");
  try {
    const { rows } = await getPool().query(
      `UPDATE grow_crops SET ${sets} WHERE id = $1 RETURNING ${CROP_COLUMNS}`,
      [id, ...entries.map(([, value]) => value)]
    );
    return rows[0] ?? null;
  } catch (error) {
    throw duplicateNameError(error) ?? error;
  }
}

function duplicateNameError(error: unknown): GrowInputError | null {
  const code = (error as { code?: string })?.code;
  return code === "23505" ? new GrowInputError("A crop with this name already exists") : null;
}

// ── Plans ─────────────────────────────────────────────────────────────

export async function listPlans(): Promise<GrowPlan[]> {
  const pool = getPool();
  const { rows: plans } = await pool.query(
    `SELECT id, market_date::text AS "marketDate", notes
     FROM grow_plans ORDER BY market_date, id`
  );
  if (plans.length === 0) return [];

  const { rows: items } = await pool.query(
    `SELECT ${ITEM_COLUMNS}
     FROM grow_plan_items i
     JOIN grow_plans p ON p.id = i.plan_id
     JOIN grow_crops c ON c.id = i.crop_id
     ORDER BY "sowDate", c.name`
  );
  return attachItems(plans, items);
}

export async function getPlan(id: number, client?: PoolClient): Promise<GrowPlan | null> {
  const db = client ?? getPool();
  const { rows: plans } = await db.query(
    `SELECT id, market_date::text AS "marketDate", notes FROM grow_plans WHERE id = $1`,
    [id]
  );
  if (plans.length === 0) return null;

  const { rows: items } = await db.query(
    `SELECT ${ITEM_COLUMNS}
     FROM grow_plan_items i
     JOIN grow_plans p ON p.id = i.plan_id
     JOIN grow_crops c ON c.id = i.crop_id
     WHERE i.plan_id = $1
     ORDER BY "sowDate", c.name`,
    [id]
  );
  return attachItems(plans, items)[0];
}

function attachItems(
  plans: Omit<GrowPlan, "items">[],
  items: GrowPlanItem[]
): GrowPlan[] {
  const byId = new Map<number, GrowPlan>(plans.map((plan) => [plan.id, { ...plan, items: [] }]));
  for (const item of items) byId.get(item.planId)?.items.push(item);
  return Array.from(byId.values());
}

export async function createPlan(plan: NewGrowPlan): Promise<GrowPlan> {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO grow_plans (market_date, notes) VALUES ($1, $2) RETURNING id`,
      [plan.marketDate, plan.notes || null]
    );
    const planId: number = rows[0].id;
    for (const item of plan.items) {
      await insertItem(client, planId, item.cropId, item.trays);
    }
    return (await getPlan(planId, client))!;
  });
}

export async function updatePlan(
  id: number,
  update: { marketDate?: string; notes?: string | null }
): Promise<GrowPlan | null> {
  const { rowCount } = await getPool().query(
    `UPDATE grow_plans
     SET market_date = COALESCE($2::date, market_date),
         notes = CASE WHEN $3::boolean THEN $4 ELSE notes END
     WHERE id = $1`,
    [id, update.marketDate ?? null, update.notes !== undefined, update.notes || null]
  );
  return rowCount ? getPlan(id) : null;
}

export async function deletePlan(id: number): Promise<boolean> {
  const { rowCount } = await getPool().query(`DELETE FROM grow_plans WHERE id = $1`, [id]);
  return Boolean(rowCount);
}

// ── Plan lines ────────────────────────────────────────────────────────

/** Adds trays of a crop to a plan; a crop already in the plan gets the trays added on. */
export async function addItem(planId: number, cropId: number, trays: number): Promise<GrowPlan | null> {
  return inTransaction(async (client) => {
    const { rowCount } = await client.query(`SELECT 1 FROM grow_plans WHERE id = $1`, [planId]);
    if (!rowCount) return null;
    await insertItem(client, planId, cropId, trays);
    return getPlan(planId, client);
  });
}

async function insertItem(client: PoolClient, planId: number, cropId: number, trays: number) {
  // Copies the crop's current settings onto the line.
  const { rowCount } = await client.query(
    `INSERT INTO grow_plan_items (plan_id, crop_id, trays, grow_days, soak_hours, seed_grams_per_tray, seed_tbsp_per_tray)
     SELECT $1, id, $3, grow_days, soak_hours, seed_grams_per_tray, seed_tbsp_per_tray
     FROM grow_crops WHERE id = $2 AND active
     ON CONFLICT (plan_id, crop_id)
     DO UPDATE SET trays = grow_plan_items.trays + EXCLUDED.trays, updated_at = NOW()`,
    [planId, cropId, trays]
  );
  if (!rowCount) throw new GrowInputError("That crop doesn't exist or is switched off");
}

export async function updateItem(id: number, update: GrowItemUpdate): Promise<GrowPlan | null> {
  const columns: Record<string, unknown> = {
    trays: update.trays,
    status: update.status,
    yield_grams: update.yieldGrams,
  };
  const entries = Object.entries(columns).filter(([, value]) => value !== undefined);
  const sets = [...entries.map(([column], index) => `${column} = $${index + 2}`), "updated_at = NOW()"];

  const { rows } = await getPool().query(
    `UPDATE grow_plan_items SET ${sets.join(", ")} WHERE id = $1 RETURNING plan_id AS "planId"`,
    [id, ...entries.map(([, value]) => value)]
  );
  return rows[0] ? getPlan(rows[0].planId) : null;
}

export async function deleteItem(id: number): Promise<GrowPlan | null> {
  const { rows } = await getPool().query(
    `DELETE FROM grow_plan_items WHERE id = $1 RETURNING plan_id AS "planId"`,
    [id]
  );
  return rows[0] ? getPlan(rows[0].planId) : null;
}

async function inTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
