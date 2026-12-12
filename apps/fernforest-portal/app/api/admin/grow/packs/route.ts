import { createPack, listPacks } from "@/lib/server/grow";
import { handleGrow, parsePack } from "@/lib/server/growInput";
import { readJson } from "@/lib/server/accountInput";

// Always read fresh data (never cached at build time).
export const dynamic = "force-dynamic";

// Admin only (middleware.ts). GET lists recent packing records; POST adds one.
export async function GET() {
  return handleGrow("load the packing log", async () => Response.json({ success: true, packs: await listPacks() }));
}

export async function POST(request: Request) {
  return handleGrow("save the packing record", async () => {
    const pack = await createPack(parsePack(await readJson(request)));
    return Response.json({ success: true, pack }, { status: 201 });
  });
}
