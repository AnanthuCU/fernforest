import { deleteHarvest } from "@/lib/server/grow";
import { handleGrow, parseId } from "@/lib/server/growInput";
import { jsonError } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Deletes one picking; returns the updated plan.
export async function DELETE(_request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Picking not found", 404);

  return handleGrow("delete the picking", async () => {
    const plan = await deleteHarvest(id);
    return plan ? Response.json({ success: true, plan }) : jsonError("Picking not found", 404);
  });
}
