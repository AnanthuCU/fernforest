import { createPlan, listPlans } from "@/lib/server/grow";
import { handleGrow, parsePlan } from "@/lib/server/growInput";
import { readJson } from "@/lib/server/accountInput";

// Always read fresh data (never cached at build time).
export const dynamic = "force-dynamic";

// Admin only (middleware.ts). GET lists every plan with its lines; POST creates one.
export async function GET() {
  return handleGrow("load grow plans", async () => Response.json({ success: true, plans: await listPlans() }));
}

export async function POST(request: Request) {
  return handleGrow("create the plan", async () => {
    const plan = await createPlan(parsePlan(await readJson(request)));
    return Response.json({ success: true, plan }, { status: 201 });
  });
}
