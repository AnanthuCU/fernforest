import { updateCrop } from "@/lib/server/grow";
import { handleGrow, parseCrop, parseId } from "@/lib/server/growInput";
import { jsonError, readJson } from "@/lib/server/accountInput";

type Context = { params: { id: string } };

// Admin only (middleware.ts). Edit a crop's defaults or switch it on/off.
// Existing plan lines keep the values they were created with.
export async function PATCH(request: Request, { params }: Context) {
  const id = parseId(params.id);
  if (!id) return jsonError("Crop not found", 404);

  return handleGrow("update the crop", async () => {
    const crop = await updateCrop(id, parseCrop(await readJson(request), true));
    return crop ? Response.json({ success: true, crop }) : jsonError("Crop not found", 404);
  });
}
