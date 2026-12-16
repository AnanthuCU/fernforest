import type {
  GrowCrop,
  GrowHarvest,
  GrowItemUpdate,
  GrowPack,
  GrowPlan,
  GrowPlanItem,
  NewGrowCrop,
  NewGrowHarvest,
  NewGrowPack,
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
  (p.market_date - i.grow_days)::text AS "plannedSowDate",
  COALESCE(i.sow_date, p.market_date - i.grow_days)::text AS "sowDate",
  (i.sow_date IS NOT NULL) AS "sowDateSet",
  (COALESCE(i.sow_date, p.market_date - i.grow_days) + i.grow_days)::text AS "readyDate",
  COALESCE(i.harvest_date, COALESCE(i.sow_date, p.market_date - i.grow_days) + i.grow_days)::text AS "harvestDate",
  (i.harvest_date IS NOT NULL) AS "harvestDateSet",
  i.status`;

const ITEM_FROM = `
  FROM grow_plan_items i
  JOIN grow_plans p ON p.id = i.plan_id
  JOIN grow_crops c ON c.id = i.crop_id`;

type Db = Pick<PoolClient, "query">;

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
  return attachItems(plans, await loadItems(pool, "", []));
}

export async function getPlan(id: number, client?: Db): Promise<GrowPlan | null> {
  const db = client ?? getPool();
  const { rows: plans } = await db.query(
    `SELECT id, market_date::text AS "marketDate", notes FROM grow_plans WHERE id = $1`,
    [id]
  );
  if (plans.length === 0) return null;
  return attachItems(plans, await loadItems(db, "WHERE i.plan_id = $1", [id]))[0];
}

/** Plan lines with their pickings (oldest first). */
async function loadItems(db: Db, where: string, params: unknown[]): Promise<GrowPlanItem[]> {
  const { rows: items } = await db.query(
    `SELECT ${ITEM_COLUMNS} ${ITEM_FROM} ${where} ORDER BY "sowDate", c.name`,
    params
  );
  if (items.length === 0) return [];

  const { rows: harvests } = await db.query(
    `SELECT h.id, h.item_id AS "itemId", h.harvested_on::text AS "harvestedOn",
            h.grams::float8 AS grams, h.pack_id AS "packId",
            CASE WHEN k.id IS NULL THEN NULL ELSE k.boxes || ' × ' || k.label END AS "packLabel"
     FROM grow_harvests h
     LEFT JOIN grow_packs k ON k.id = h.pack_id
     WHERE h.item_id = ANY($1::int[])
     ORDER BY h.harvested_on, h.id`,
    [items.map((item: GrowPlanItem) => item.id)]
  );

  const byItem = new Map<number, GrowPlanItem>(
    items.map((item: GrowPlanItem) => [item.id, { ...item, harvests: [], harvestedGrams: 0 }])
  );
  for (const harvest of harvests as GrowHarvest[]) {
    const item = byItem.get(harvest.itemId);
    if (!item) continue;
    item.harvests.push(harvest);
    item.harvestedGrams = Math.round((item.harvestedGrams + (harvest.grams ?? 0)) * 100) / 100;
  }
  return Array.from(byItem.values());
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
    sow_date: update.sowDate,
    harvest_date: update.harvestDate,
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

// ── Pickings ──────────────────────────────────────────────────────────

/** Picking from a tray means it's ready: lines not yet harvesting become "harvesting". */
async function markHarvesting(db: Db, itemIds: number[]) {
  await db.query(
    `UPDATE grow_plan_items SET status = 'harvesting', updated_at = NOW()
     WHERE id = ANY($1::int[]) AND status IN ('planned', 'soaked', 'sown')`,
    [itemIds]
  );
}

export async function addHarvest(itemId: number, harvest: NewGrowHarvest): Promise<GrowPlan | null> {
  return inTransaction(async (client) => {
    const { rows } = await client.query(`SELECT plan_id AS "planId" FROM grow_plan_items WHERE id = $1`, [itemId]);
    if (!rows[0]) return null;
    await client.query(
      `INSERT INTO grow_harvests (item_id, harvested_on, grams) VALUES ($1, $2, $3)`,
      [itemId, harvest.harvestedOn, harvest.grams]
    );
    await markHarvesting(client, [itemId]);
    return getPlan(rows[0].planId, client);
  });
}

/** Removes a single picking. Pickings that belong to a packing record go with that record. */
export async function deleteHarvest(id: number): Promise<GrowPlan | null> {
  const { rows } = await getPool().query(
    `SELECT h.pack_id AS "packId", i.plan_id AS "planId"
     FROM grow_harvests h JOIN grow_plan_items i ON i.id = h.item_id WHERE h.id = $1`,
    [id]
  );
  if (!rows[0]) return null;
  if (rows[0].packId) {
    throw new GrowInputError("This picking is part of a packing record. Delete it from the packing log instead.");
  }
  await getPool().query(`DELETE FROM grow_harvests WHERE id = $1`, [id]);
  return getPlan(rows[0].planId);
}

// ── Packing log ───────────────────────────────────────────────────────

const PACK_LIMIT = 200;

export async function listPacks(): Promise<GrowPack[]> {
  const pool = getPool();
  const { rows: packs } = await pool.query(
    `SELECT id, packed_on::text AS "packedOn", label, boxes,
            grams_per_box::float8 AS "gramsPerBox", notes
     FROM grow_packs ORDER BY packed_on DESC, id DESC LIMIT ${PACK_LIMIT}`
  );
  return attachSources(pool, packs);
}

async function getPack(db: Db, id: number): Promise<GrowPack | null> {
  const { rows } = await db.query(
    `SELECT id, packed_on::text AS "packedOn", label, boxes,
            grams_per_box::float8 AS "gramsPerBox", notes
     FROM grow_packs WHERE id = $1`,
    [id]
  );
  return (await attachSources(db, rows))[0] ?? null;
}

async function attachSources(db: Db, packs: Omit<GrowPack, "sources">[]): Promise<GrowPack[]> {
  if (packs.length === 0) return [];
  const { rows: sources } = await db.query(
    `SELECT h.pack_id AS "packId", h.id AS "harvestId", h.item_id AS "itemId", c.name AS "cropName",
            p.market_date::text AS "marketDate", h.grams::float8 AS grams
     FROM grow_harvests h
     JOIN grow_plan_items i ON i.id = h.item_id
     JOIN grow_plans p ON p.id = i.plan_id
     JOIN grow_crops c ON c.id = i.crop_id
     WHERE h.pack_id = ANY($1::int[])
     ORDER BY c.name, h.id`,
    [packs.map((pack) => pack.id)]
  );
  const byId = new Map<number, GrowPack>(packs.map((pack) => [pack.id, { ...pack, sources: [] }]));
  for (const { packId, ...source } of sources) byId.get(packId)?.sources.push(source);
  return Array.from(byId.values());
}

export async function createPack(pack: NewGrowPack): Promise<GrowPack> {
  return inTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO grow_packs (packed_on, label, boxes, grams_per_box, notes)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [pack.packedOn, pack.label, pack.boxes, pack.gramsPerBox ?? null, pack.notes || null]
    );
    const packId: number = rows[0].id;
    for (const source of pack.sources) {
      const { rowCount } = await client.query(
        `INSERT INTO grow_harvests (item_id, pack_id, harvested_on, grams)
         SELECT id, $2, $3, $4 FROM grow_plan_items WHERE id = $1`,
        [source.itemId, packId, pack.packedOn, source.grams]
      );
      if (!rowCount) throw new GrowInputError("One of the trays no longer exists. Reload and try again.");
    }
    await markHarvesting(client, pack.sources.map((source) => source.itemId));
    return (await getPack(client, packId))!;
  });
}

export async function deletePack(id: number): Promise<boolean> {
  const { rowCount } = await getPool().query(`DELETE FROM grow_packs WHERE id = $1`, [id]);
  return Boolean(rowCount);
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
