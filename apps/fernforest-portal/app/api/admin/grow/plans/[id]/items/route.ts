import { addItem } from "@/lib/server/grow";
import { handleGrow, parseId, parseNewItem } from "@/lib/server/growInput";
import { jsonError, readJson } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Add trays of a crop to an existing plan.
export async function POST(request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Plan not found", 404);

  return handleGrow("add the crop to the plan", async () => {
    const { cropId, trays } = parseNewItem(await readJson(request));
    const plan = await addItem(id, cropId, trays);
    return plan ? Response.json({ success: true, plan }) : jsonError("Plan not found", 404);
  });
}
