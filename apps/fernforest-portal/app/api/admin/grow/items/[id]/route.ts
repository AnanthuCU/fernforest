import { deleteItem, updateItem } from "@/lib/server/grow";
import { handleGrow, parseId, parseItemUpdate } from "@/lib/server/growInput";
import { jsonError, readJson } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Change trays, status, sow date or harvest date of one plan line.
// Both return the whole updated plan.
export async function PATCH(request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Line not found", 404);

  return handleGrow("update the line", async () => {
    const plan = await updateItem(id, parseItemUpdate(await readJson(request)));
    return plan ? Response.json({ success: true, plan }) : jsonError("Line not found", 404);
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Line not found", 404);

  return handleGrow("remove the line", async () => {
    const plan = await deleteItem(id);
    return plan ? Response.json({ success: true, plan }) : jsonError("Line not found", 404);
  });
}
