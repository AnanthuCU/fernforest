import { addHarvest } from "@/lib/server/grow";
import { handleGrow, parseHarvest, parseId } from "@/lib/server/growInput";
import { jsonError, readJson } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Records a picking from one plan line; returns the updated plan.
export async function POST(request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Line not found", 404);

  return handleGrow("record the picking", async () => {
    const plan = await addHarvest(id, parseHarvest(await readJson(request)));
    return plan ? Response.json({ success: true, plan }, { status: 201 }) : jsonError("Line not found", 404);
  });
}
