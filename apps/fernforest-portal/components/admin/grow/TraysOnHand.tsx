"use client";

import { useState } from "react";
import type { GrowItemUpdate, GrowPlan, GrowPlanItem } from "@fernforest/shared-types";
import { ChevronDown, Layers } from "lucide-react";
import { daysBetween, formatDate, formatGrams, isOnHand } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { HarvestPanel } from "./HarvestPanel";

/**
 * Trays that are ready or being picked, whatever their market date. They stay
 * here (carried forward) until they're marked cleared, so trays kept for weeks
 * after market day can still be picked little by little.
 */
export function TraysOnHand({
  plans,
  today,
  busyItemId,
  onChange,
  onAdvance,
}: {
  plans: GrowPlan[];
  today: string;
  busyItemId: number | null;
  onChange: (plan: GrowPlan) => void;
  onAdvance: (itemId: number, update: GrowItemUpdate) => void;
}) {
  const [openItemId, setOpenItemId] = useState<number | null>(null);
  const currentYear = Number(today.slice(0, 4));

  const rows = plans
    .flatMap((plan) => plan.items.filter((item) => isOnHand(item, today)).map((item) => ({ plan, item })))
    .sort((a, b) => a.item.readyDate.localeCompare(b.item.readyDate) || a.item.cropName.localeCompare(b.item.cropName));

  const clear = (item: GrowPlanItem) => {
    const picked = item.harvestedGrams > 0 ? ` (${formatGrams(item.harvestedGrams)} picked)` : "";
    if (window.confirm(`Mark ${item.trays} tray${item.trays === 1 ? "" : "s"} of ${item.cropName} as cleared${picked}?`)) {
      onAdvance(item.id, { status: "harvested" });
    }
  };

  return (
    <section className="rounded-3xl border border-parchment bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center gap-2">
        <Layers className="h-5 w-5 text-sage" />
        <h2 className="font-serif text-2xl">Trays on hand</h2>
      </div>
      <p className="mb-5 text-sm text-gray-500">
        Ready trays stay here after market day until you mark them cleared. Log each picking, or pack boxes from them
        in the packing log.
      </p>

      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">No trays ready to pick right now.</p>
      ) : (
        <ul className="divide-y divide-parchment rounded-2xl border border-parchment">
          {rows.map(({ plan, item }) => {
            const age = daysBetween(item.sowDate, today);
            const sinceReady = daysBetween(item.readyDate, today);
            const open = openItemId === item.id;
            return (
              <li key={item.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {item.cropName} · {item.trays} tray{item.trays === 1 ? "" : "s"}
                      {item.status === "harvesting" && (
                        <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold text-bark">
                          Harvesting
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500">
                      Sown {formatDate(item.sowDate, currentYear)} · day {age} ·{" "}
                      {sinceReady === 0 ? "ready today" : `ready ${sinceReady} day${sinceReady === 1 ? "" : "s"} ago`} ·
                      for market {formatDate(plan.marketDate, currentYear)}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenItemId(open ? null : item.id)}
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm hover:bg-cream"
                  >
                    <span className="font-semibold">
                      {item.harvestedGrams > 0 ? formatGrams(item.harvestedGrams) : "Nothing"} picked
                    </span>
                    <ChevronDown className={cn("h-4 w-4 text-gray-400 transition-transform", open && "rotate-180")} />
                  </button>
                  <button
                    type="button"
                    disabled={busyItemId === item.id}
                    onClick={() => clear(item)}
                    className="rounded-full border border-sage/40 px-3 py-1.5 text-xs font-semibold text-leaf hover:bg-sage/10 disabled:opacity-50"
                  >
                    Mark cleared
                  </button>
                </div>
                {open && (
                  <div className="mt-3">
                    <HarvestPanel item={item} today={today} onChange={onChange} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
