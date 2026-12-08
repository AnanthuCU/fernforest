import type { Metadata } from "next";
import { GrowPlanner } from "@/components/admin/grow/GrowPlanner";

// Admin only: /admin/* is behind the password check in middleware.ts.
export const metadata: Metadata = {
  title: "Grow planner – Fern Forest admin",
  robots: { index: false, follow: false },
};

export default function GrowPlannerPage() {
  return <GrowPlanner />;
}
