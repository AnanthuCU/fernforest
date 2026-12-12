"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { GrowCrop, GrowItemUpdate, GrowPack, GrowPlan } from "@fernforest/shared-types";
import { ArrowLeft, Plus, Sprout } from "lucide-react";
import toast from "react-hot-toast";
import { editPlanItem, fetchCrops, fetchPacks, fetchPlans } from "@/lib/growApi";
import { todayIso } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { CropSettings } from "./CropSettings";
import { buttonClass, errorMessage } from "./fields";
import { PackingLog } from "./PackingLog";
import { PlanCard } from "./PlanCard";
import { PlanForm } from "./PlanForm";
import { SowSchedule } from "./SowSchedule";
import { TraysOnHand } from "./TraysOnHand";

const byMarketDate = (a: GrowPlan, b: GrowPlan) => a.marketDate.localeCompare(b.marketDate) || a.id - b.id;
const byName = (a: GrowCrop, b: GrowCrop) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name);

export function GrowPlanner() {
  // "Today" comes from the browser's clock, so it's only known after mounting.
  const [today, setToday] = useState<string | null>(null);
  const [crops, setCrops] = useState<GrowCrop[] | null>(null);
  const [plans, setPlans] = useState<GrowPlan[] | null>(null);
  const [packs, setPacks] = useState<GrowPack[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");
  const [busyItemId, setBusyItemId] = useState<number | null>(null);

  const load = () => {
    setLoadError(null);
    Promise.all([fetchCrops(), fetchPlans(), fetchPacks()])
      .then(([cropList, planList, packList]) => {
        setCrops(cropList);
        setPlans(planList);
        setPacks(packList);
      })
      .catch((error) => setLoadError(error instanceof Error ? error.message : "Could not load the grow planner"));
  };

  useEffect(() => {
    setToday(todayIso());
    load();
  }, []);

  const replacePlan = (plan: GrowPlan) =>
    setPlans((prev) => (prev ?? []).map((p) => (p.id === plan.id ? plan : p)).sort(byMarketDate));

  const replaceCrop = (crop: GrowCrop) => {
    setCrops((prev) => (prev ?? []).map((c) => (c.id === crop.id ? crop : c)).sort(byName));
    // Keep a renamed crop's name in step on plans already on screen.
    setPlans((prev) =>
      (prev ?? []).map((plan) => ({
        ...plan,
        items: plan.items.map((item) => (item.cropId === crop.id ? { ...item, cropName: crop.name } : item)),
      }))
    );
  };

  const advance = async (itemId: number, update: GrowItemUpdate) => {
    setBusyItemId(itemId);
    try {
      replacePlan(await editPlanItem(itemId, update));
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the status"));
    } finally {
      setBusyItemId(null);
    }
  };

  // Packing adds or removes pickings on trays, so fetch the plans again to show them.
  const refreshPlans = () =>
    fetchPlans()
      .then(setPlans)
      .catch(() => toast.error("Saved, but couldn't refresh the trays. Reload the page to see the new totals."));

  const loading = !today || (!crops && !loadError);
  // A plan stays current after market day while any of its trays are still growing or being picked.
  const isCurrent = (plan: GrowPlan) =>
    plan.marketDate >= today! || plan.items.some((item) => item.status === "sown" || item.status === "harvesting");
  const upcoming = today && plans ? plans.filter(isCurrent) : [];
  const past = today && plans ? plans.filter((plan) => !isCurrent(plan)).reverse() : [];
  const shown = tab === "upcoming" ? upcoming : past;

  return (
    <main className="min-h-screen bg-cream px-4 py-20 text-forest">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-forest">
              <ArrowLeft className="h-4 w-4" /> Admin dashboard
            </Link>
            <p className="mt-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.2em] text-sage">
              <Sprout className="h-4 w-4" /> Admin
            </p>
            <h1 className="mt-2 font-serif text-4xl">Grow planner</h1>
            <p className="mt-2 max-w-2xl text-gray-600">
              Pick a market date and the trays you need. Sow dates are worked out from each crop&apos;s grow days.
            </p>
          </div>
          {!loading && !loadError && !showForm && (
            <button type="button" onClick={() => setShowForm(true)} className={buttonClass}>
              <Plus className="h-4 w-4" /> New plan
            </button>
          )}
        </div>

        {loadError ? (
          <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-red-700">
            <p className="font-semibold">Couldn&apos;t load the grow planner.</p>
            <p className="mt-1 text-sm">{loadError}</p>
            <button type="button" onClick={load} className={cn(buttonClass, "mt-4")}>
              Try again
            </button>
          </div>
        ) : loading || !crops || !plans || !packs || !today ? (
          <div className="flex items-center gap-3 text-gray-600" aria-busy="true">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-sage border-t-transparent" />
            Loading grow plans…
          </div>
        ) : (
          <>
            {showForm && (
              <PlanForm
                crops={crops}
                today={today}
                onCancel={() => setShowForm(false)}
                onCreated={(plan) => {
                  setPlans((prev) => [...(prev ?? []), plan].sort(byMarketDate));
                  setShowForm(false);
                  setTab("upcoming");
                }}
              />
            )}

            <SowSchedule plans={plans} today={today} onAdvance={advance} busyItemId={busyItemId} />

            <TraysOnHand
              plans={plans}
              today={today}
              busyItemId={busyItemId}
              onChange={replacePlan}
              onAdvance={advance}
            />

            <PackingLog
              plans={plans}
              packs={packs}
              today={today}
              onSaved={(pack) => {
                setPacks((prev) =>
                  [pack, ...(prev ?? [])].sort((a, b) => b.packedOn.localeCompare(a.packedOn) || b.id - a.id)
                );
                refreshPlans();
              }}
              onDeleted={(packId) => {
                setPacks((prev) => (prev ?? []).filter((pack) => pack.id !== packId));
                refreshPlans();
              }}
            />

            <section className="space-y-4">
              <div className="flex gap-2" role="tablist">
                {(["upcoming", "past"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={cn(
                      "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                      tab === key ? "bg-forest text-white" : "bg-white text-forest hover:bg-parchment"
                    )}
                  >
                    {key === "upcoming" ? "Current plans" : "Past plans"} (
                    {key === "upcoming" ? upcoming.length : past.length})
                  </button>
                ))}
              </div>

              {shown.length === 0 ? (
                <p className="rounded-3xl border border-dashed border-parchment bg-white p-8 text-center text-gray-500">
                  {tab === "upcoming" ? "No current plans. Click “New plan” to add one." : "No past plans yet."}
                </p>
              ) : (
                shown.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    plan={plan}
                    crops={crops}
                    today={today}
                    onChange={replacePlan}
                    onDelete={(id) => setPlans((prev) => (prev ?? []).filter((p) => p.id !== id))}
                  />
                ))
              )}
            </section>

            <CropSettings
              crops={crops}
              onChange={replaceCrop}
              onAdd={(crop) => setCrops((prev) => [...(prev ?? []), crop].sort(byName))}
            />
          </>
        )}
      </div>
    </main>
  );
}
