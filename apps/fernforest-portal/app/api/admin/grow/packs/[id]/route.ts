import { deletePack } from "@/lib/server/grow";
import { handleGrow, parseId } from "@/lib/server/growInput";
import { jsonError } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Deletes a packing record and the pickings it recorded.
export async function DELETE(_request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Record not found", 404);

  return handleGrow("delete the packing record", async () =>
    (await deletePack(id)) ? Response.json({ success: true }) : jsonError("Record not found", 404)
  );
}
