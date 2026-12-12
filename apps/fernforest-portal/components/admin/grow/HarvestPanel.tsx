"use client";

import { useState } from "react";
import type { GrowPlan, GrowPlanItem } from "@fernforest/shared-types";
import { Package, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import { addHarvest, removeHarvest } from "@/lib/growApi";
import { formatDate, formatGrams, GROW_LIMITS, isIsoDate } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { errorMessage, ghostButtonClass, inputClass } from "./fields";

/** A tray line's pickings, plus a small form to log another one. */
export function HarvestPanel({
  item,
  today,
  onChange,
}: {
  item: GrowPlanItem;
  today: string;
  onChange: (plan: GrowPlan) => void;
}) {
  const [date, setDate] = useState(today);
  const [grams, setGrams] = useState("");
  const [busy, setBusy] = useState(false);
  const currentYear = Number(today.slice(0, 4));

  const run = async (work: () => Promise<GrowPlan>, failure: string) => {
    setBusy(true);
    try {
      onChange(await work());
      return true;
    } catch (error) {
      toast.error(errorMessage(error, failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const log = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(grams);
    if (!isIsoDate(date)) return toast.error("Choose the day you picked");
    if (!grams.trim() || !Number.isFinite(amount) || amount <= 0 || amount > GROW_LIMITS.yieldGrams) {
      return toast.error("Enter how many grams you picked");
    }
    const ok = await run(() => addHarvest(item.id, { harvestedOn: date, grams: amount }), "Could not log the picking");
    if (ok) {
      setGrams("");
      toast.success(`Logged ${formatGrams(amount)} of ${item.cropName}`);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl bg-cream/60 p-4 text-sm">
      {item.harvests.length === 0 ? (
        <p className="text-gray-500">No pickings yet.</p>
      ) : (
        <ul className="space-y-1">
          {item.harvests.map((harvest) => (
            <li key={harvest.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="w-28 text-gray-500">{formatDate(harvest.harvestedOn, currentYear)}</span>
              <span className="font-semibold">{harvest.grams === null ? "not weighed" : formatGrams(harvest.grams)}</span>
              {harvest.packLabel ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs text-gray-600">
                  <Package className="h-3 w-3" /> {harvest.packLabel}
                </span>
              ) : (
                <button
                  type="button"
                  aria-label="Delete this picking"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Delete this picking?")) {
                      run(() => removeHarvest(harvest.id), "Could not delete the picking");
                    }
                  }}
                  className="rounded-full p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={log} className="flex flex-wrap items-end gap-2 border-t border-parchment pt-3">
        <label className="space-y-1">
          <span className="block text-xs text-gray-500">Picked on</span>
          <input
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            disabled={busy}
            className={cn(inputClass, "py-1.5")}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-gray-500">Grams</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={1}
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            placeholder="e.g. 250"
            disabled={busy}
            className={cn(inputClass, "w-28 py-1.5")}
          />
        </label>
        <button type="submit" disabled={busy} className={cn(ghostButtonClass, "py-1.5")}>
          <Plus className="h-4 w-4" /> Log picking
        </button>
        <p className="basis-full text-xs text-gray-500">
          Packing boxes? Use the packing log below: it records the boxes and the picking in one go.
        </p>
      </form>
    </div>
  );
}
