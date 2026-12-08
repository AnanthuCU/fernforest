import { createCrop, listCrops } from "@/lib/server/grow";
import { handleGrow, parseCrop } from "@/lib/server/growInput";
import { readJson } from "@/lib/server/accountInput";

// Always read fresh data (never cached at build time).
export const dynamic = "force-dynamic";

// Admin only (middleware.ts). GET lists crops; POST adds one.
export async function GET() {
  return handleGrow("load crops", async () => Response.json({ success: true, crops: await listCrops() }));
}

export async function POST(request: Request) {
  return handleGrow("add the crop", async () => {
    const crop = await createCrop(parseCrop(await readJson(request), false));
    return Response.json({ success: true, crop }, { status: 201 });
  });
}
