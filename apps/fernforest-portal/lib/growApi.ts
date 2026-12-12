import type {
  GrowCrop,
  GrowItemUpdate,
  GrowPack,
  GrowPlan,
  NewGrowCrop,
  NewGrowHarvest,
  NewGrowPack,
  NewGrowPlan,
} from "@fernforest/shared-types";
import { requestJson } from "./api";

// Browser calls for the admin grow planner (/api/admin/grow/*).

const BASE = "/api/admin/grow";

export async function fetchCrops(): Promise<GrowCrop[]> {
  return (await requestJson("GET", `${BASE}/crops`)).crops;
}

export async function addCrop(crop: NewGrowCrop): Promise<GrowCrop> {
  return (await requestJson("POST", `${BASE}/crops`, crop)).crop;
}

export async function editCrop(id: number, update: Partial<NewGrowCrop> & { active?: boolean }): Promise<GrowCrop> {
  return (await requestJson("PATCH", `${BASE}/crops/${id}`, update)).crop;
}

export async function fetchPlans(): Promise<GrowPlan[]> {
  return (await requestJson("GET", `${BASE}/plans`)).plans;
}

export async function addPlan(plan: NewGrowPlan): Promise<GrowPlan> {
  return (await requestJson("POST", `${BASE}/plans`, plan)).plan;
}

export async function editPlan(id: number, update: { marketDate?: string; notes?: string | null }): Promise<GrowPlan> {
  return (await requestJson("PATCH", `${BASE}/plans/${id}`, update)).plan;
}

export async function removePlan(id: number): Promise<void> {
  await requestJson("DELETE", `${BASE}/plans/${id}`);
}

export async function addPlanItem(planId: number, cropId: number, trays: number): Promise<GrowPlan> {
  return (await requestJson("POST", `${BASE}/plans/${planId}/items`, { cropId, trays })).plan;
}

export async function editPlanItem(id: number, update: GrowItemUpdate): Promise<GrowPlan> {
  return (await requestJson("PATCH", `${BASE}/items/${id}`, update)).plan;
}

export async function removePlanItem(id: number): Promise<GrowPlan> {
  return (await requestJson("DELETE", `${BASE}/items/${id}`)).plan;
}

export async function addHarvest(itemId: number, harvest: NewGrowHarvest): Promise<GrowPlan> {
  return (await requestJson("POST", `${BASE}/items/${itemId}/harvests`, harvest)).plan;
}

export async function removeHarvest(id: number): Promise<GrowPlan> {
  return (await requestJson("DELETE", `${BASE}/harvests/${id}`)).plan;
}

export async function fetchPacks(): Promise<GrowPack[]> {
  return (await requestJson("GET", `${BASE}/packs`)).packs;
}

export async function addPack(pack: NewGrowPack): Promise<GrowPack> {
  return (await requestJson("POST", `${BASE}/packs`, pack)).pack;
}

export async function removePack(id: number): Promise<void> {
  await requestJson("DELETE", `${BASE}/packs/${id}`);
}
