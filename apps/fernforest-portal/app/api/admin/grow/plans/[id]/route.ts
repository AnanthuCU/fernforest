import { deletePlan, updatePlan } from "@/lib/server/grow";
import { handleGrow, parseId, parsePlanUpdate } from "@/lib/server/growInput";
import { jsonError, readJson } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Change the market date or notes.
export async function PATCH(request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Plan not found", 404);

  return handleGrow("update the plan", async () => {
    const plan = await updatePlan(id, parsePlanUpdate(await readJson(request)));
    return plan ? Response.json({ success: true, plan }) : jsonError("Plan not found", 404);
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Plan not found", 404);

  return handleGrow("delete the plan", async () =>
    (await deletePlan(id)) ? Response.json({ success: true }) : jsonError("Plan not found", 404)
  );
}
