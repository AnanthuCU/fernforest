"use client";

import { Fragment, useState } from "react";
import type { GrowCrop, GrowPlan, GrowStatus } from "@fernforest/shared-types";
import { AlertTriangle, CalendarDays, ChevronDown, Droplets, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { addPlanItem, editPlan, editPlanItem, removePlan, removePlanItem } from "@/lib/growApi";
import {
  describeWatering,
  formatDate,
  formatGrams,
  formatSeed,
  GROW_LIMITS,
  GROW_STATUSES,
  harvestOffset,
  isIsoDate,
  relativeDay,
  STATUS_LABELS,
} from "@/lib/grow";
import { cn } from "@/lib/utils";
import { buttonClass, DateCell, errorMessage, ghostButtonClass, inputClass, NumberCell } from "./fields";
import { HarvestPanel } from "./HarvestPanel";

const STATUS_TONES: Record<GrowStatus, string> = {
  planned: "bg-gray-100 text-gray-700",
  soaked: "bg-sky-50 text-sky-700",
  sown: "bg-lime/25 text-leaf",
  harvesting: "bg-gold/20 text-bark",
  harvested: "bg-forest text-white",
};

/** One market date: its crops, sow dates, statuses and pickings, all editable. */
export function PlanCard({
  plan,
  crops,
  today,
  onChange,
  onDelete,
}: {
  plan: GrowPlan;
  crops: GrowCrop[];
  today: string;
  onChange: (plan: GrowPlan) => void;
  onDelete: (planId: number) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftDate, setDraftDate] = useState(plan.marketDate);
  const [draftNotes, setDraftNotes] = useState(plan.notes ?? "");
  const [newCropId, setNewCropId] = useState<number | "">("");
  const [newTrays, setNewTrays] = useState("1");
  const [openItemId, setOpenItemId] = useState<number | null>(null);

  const currentYear = Number(today.slice(0, 4));
  const isPast = plan.marketDate < today;

  /** Runs a change against the API and swaps in the plan it returns. */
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

  const saveDetails = async () => {
    if (!isIsoDate(draftDate)) return toast.error("Choose a valid market date");
    const ok = await run(
      () => editPlan(plan.id, { marketDate: draftDate, notes: draftNotes.trim() || null }),
      "Could not update the plan"
    );
    if (ok) setEditing(false);
  };

  const deleteThisPlan = async () => {
    if (!window.confirm(`Delete the plan for ${formatDate(plan.marketDate, currentYear)}? This can't be undone.`)) return;
    setBusy(true);
    try {
      await removePlan(plan.id);
      onDelete(plan.id);
      toast.success("Plan deleted");
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the plan"));
      setBusy(false);
    }
  };

  const addLine = async () => {
    const trays = Number(newTrays);
    if (newCropId === "") return toast.error("Choose a crop to add");
    if (!Number.isInteger(trays) || trays < 1 || trays > GROW_LIMITS.trays) {
      return toast.error(`Trays must be 1 to ${GROW_LIMITS.trays}`);
    }
    const ok = await run(() => addPlanItem(plan.id, newCropId, trays), "Could not add the crop");
    if (ok) {
      setNewCropId("");
      setNewTrays("1");
    }
  };

  const totals = plan.items.reduce(
    (sum, item) => ({
      trays: sum.trays + item.trays,
      seedGrams: sum.seedGrams + item.trays * item.seedGramsPerTray,
      seedTbsp: sum.seedTbsp + item.trays * item.seedTbspPerTray,
      yield: sum.yield + item.harvestedGrams,
    }),
    { trays: 0, seedGrams: 0, seedTbsp: 0, yield: 0 }
  );
  const totalSeedText = formatSeed(1, totals.seedGrams, totals.seedTbsp);
  const lateItems = plan.items.filter((item) => item.status === "planned" && item.sowDate < today);
  const harvestedCount = plan.items.filter((item) => item.status === "harvested").length;

  return (
    <article className={cn("rounded-3xl border bg-white p-6 shadow-sm", isPast ? "border-parchment opacity-90" : "border-parchment")}>
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        {editing ? (
          <div className="flex flex-1 flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-xs font-semibold">Market date</span>
              <input type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} className={inputClass} />
            </label>
            <label className="min-w-[12rem] flex-1 space-y-1">
              <span className="block text-xs font-semibold">Notes</span>
              <input
                type="text"
                maxLength={GROW_LIMITS.notes}
                value={draftNotes}
                onChange={(e) => setDraftNotes(e.target.value)}
                className={cn(inputClass, "w-full")}
              />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={saveDetails} disabled={busy} className={buttonClass}>
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraftDate(plan.marketDate);
                  setDraftNotes(plan.notes ?? "");
                }}
                className={ghostButtonClass}
              >
                Cancel
              </button>
            </div>
            <p className="basis-full text-xs text-gray-500">Changing the date moves every sow date with it.</p>
          </div>
        ) : (
          <>
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-sage">
                <CalendarDays className="h-4 w-4" /> Market
              </p>
              <h3 className="mt-1 font-serif text-2xl">
                {formatDate(plan.marketDate, currentYear)}{" "}
                <span className="text-base font-sans text-gray-500">({relativeDay(plan.marketDate, today)})</span>
              </h3>
              {plan.notes && <p className="mt-1 text-sm text-gray-600">{plan.notes}</p>}
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                aria-label="Edit date and notes"
                onClick={() => {
                  setDraftDate(plan.marketDate);
                  setDraftNotes(plan.notes ?? "");
                  setEditing(true);
                }}
                disabled={busy}
                className="rounded-full p-2 text-gray-500 hover:bg-cream hover:text-forest"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Delete plan"
                onClick={deleteThisPlan}
                disabled={busy}
                className="rounded-full p-2 text-gray-500 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </div>

      {lateItems.length > 0 && !isPast && (
        <p className="mb-4 flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>
            Sow date has passed for {lateItems.map((item) => item.cropName).join(", ")}. Already sown? Mark it sown
            and set the day you sowed it. Not yet? Sow now and set today as the sow date.
          </span>
        </p>
      )}

      {/* Lines */}
      <div className="-mx-2 overflow-x-auto">
        <table className="w-full min-w-[840px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-gray-400">
              <th className="px-2 py-2 font-semibold">Crop</th>
              <th className="px-2 py-2 font-semibold">Trays</th>
              <th className="px-2 py-2 font-semibold">Sow</th>
              <th className="px-2 py-2 font-semibold">Harvest</th>
              <th className="px-2 py-2 font-semibold">Seed</th>
              <th className="px-2 py-2 font-semibold">Status</th>
              <th className="px-2 py-2 font-semibold">Harvested</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-parchment">
            {plan.items.map((item) => {
              const late = item.status === "planned" && item.sowDate < today;
              const open = openItemId === item.id;
              return (
                <Fragment key={item.id}>
                <tr className="align-middle">
                  <td className="px-2 py-2">
                    <p className="font-semibold">{item.cropName}</p>
                    <p className="text-xs text-gray-400">
                      {item.growDays} days{item.soakHours > 0 && ` · soak ${item.soakHours} h`}
                    </p>
                    <p className="mt-0.5 flex items-start gap-1 text-xs text-sky-700">
                      <Droplets className="mt-px h-3 w-3 flex-shrink-0" />
                      {describeWatering(item)}
                    </p>
                  </td>
                  <td className="px-2 py-2">
                    <NumberCell
                      label={`Trays of ${item.cropName}`}
                      value={item.trays}
                      min={1}
                      max={GROW_LIMITS.trays}
                      disabled={busy}
                      onSave={async (trays) => {
                        await run(() => editPlanItem(item.id, { trays: trays! }), "Could not change trays");
                      }}
                    />
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <DateCell
                      label={`Sow date of ${item.cropName}`}
                      value={item.sowDate}
                      disabled={busy}
                      className={cn("w-36", late && "border-red-300 font-semibold text-red-600")}
                      onSave={async (sowDate) => {
                        await run(() => editPlanItem(item.id, { sowDate }), "Could not change the sow date");
                      }}
                    />
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-gray-400">
                      {relativeDay(item.sowDate, today)}
                      {item.sowDateSet && (
                        <button
                          type="button"
                          title={`Back to the planned date (${formatDate(item.plannedSowDate, currentYear)})`}
                          aria-label="Back to the planned sow date"
                          disabled={busy}
                          onClick={() => run(() => editPlanItem(item.id, { sowDate: null }), "Could not reset the sow date")}
                          className="rounded-full p-0.5 hover:bg-cream hover:text-forest"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    {/* Your harvest date comes first; the optimal one (sow + grow days) is the fallback. */}
                    <DateCell
                      label={`Harvest date of ${item.cropName}`}
                      value={item.harvestDate}
                      disabled={busy}
                      className={cn("w-36", item.harvestDateSet && "border-amber-300 font-semibold")}
                      onSave={async (harvestDate) => {
                        await run(() => editPlanItem(item.id, { harvestDate }), "Could not change the harvest date");
                      }}
                    />
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-gray-400">
                      {item.harvestDateSet ? (
                        <>
                          <span className={item.harvestDate < item.readyDate ? "text-amber-700" : undefined}>
                            {harvestOffset(item.harvestDate, item.readyDate) ?? "on the optimal day"}
                          </span>
                          <span>· optimal {formatDate(item.readyDate, currentYear)}</span>
                          <button
                            type="button"
                            title={`Back to the optimal date (${formatDate(item.readyDate, currentYear)})`}
                            aria-label="Back to the optimal harvest date"
                            disabled={busy}
                            onClick={() =>
                              run(() => editPlanItem(item.id, { harvestDate: null }), "Could not reset the harvest date")
                            }
                            className="rounded-full p-0.5 hover:bg-cream hover:text-forest"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        </>
                      ) : (
                        "optimal day"
                      )}
                    </span>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap text-gray-600">
                    {formatSeed(item.trays, item.seedGramsPerTray, item.seedTbspPerTray) || "—"}
                  </td>
                  <td className="px-2 py-2">
                    <select
                      aria-label={`Status of ${item.cropName}`}
                      value={item.status}
                      disabled={busy}
                      onChange={(e) =>
                        run(
                          () => editPlanItem(item.id, { status: e.target.value as GrowStatus }),
                          "Could not change the status"
                        )
                      }
                      className={cn(
                        "rounded-full border-0 px-3 py-1.5 text-xs font-semibold focus:ring-2 focus:ring-sage/30",
                        STATUS_TONES[item.status]
                      )}
                    >
                      {GROW_STATUSES.filter((status) => status !== "soaked" || item.soakHours > 0 || item.status === "soaked").map(
                        (status) => (
                          <option key={status} value={status}>
                            {STATUS_LABELS[status]}
                          </option>
                        )
                      )}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenItemId(open ? null : item.id)}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-left hover:bg-cream"
                    >
                      <span>
                        <span className="block font-semibold">
                          {item.harvestedGrams > 0 ? formatGrams(item.harvestedGrams) : "—"}
                        </span>
                        <span className="block text-xs text-gray-400">
                          {item.harvests.length} picking{item.harvests.length === 1 ? "" : "s"}
                        </span>
                      </span>
                      <ChevronDown className={cn("h-4 w-4 text-gray-400 transition-transform", open && "rotate-180")} />
                    </button>
                  </td>
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      aria-label={`Remove ${item.cropName}`}
                      disabled={busy}
                      onClick={() => {
                        const extra = item.harvests.length > 0 ? " Its pickings will be deleted too." : "";
                        if (window.confirm(`Remove ${item.cropName} from this plan?${extra}`)) {
                          run(() => removePlanItem(item.id), "Could not remove the crop");
                        }
                      }}
                      className="rounded-full p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
                {open && (
                  <tr>
                    <td colSpan={8} className="px-2 pb-3">
                      <HarvestPanel item={item} today={today} onChange={onChange} />
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
            {plan.items.length === 0 && (
              <tr>
                <td colSpan={8} className="px-2 py-4 text-gray-500">
                  No crops in this plan yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Add a crop + totals */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-parchment pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Crop to add"
            value={newCropId}
            onChange={(e) => setNewCropId(e.target.value ? Number(e.target.value) : "")}
            disabled={busy}
            className={cn(inputClass, "py-1.5")}
          >
            <option value="">Add a crop…</option>
            {crops
              .filter((crop) => crop.active)
              .map((crop) => (
                <option key={crop.id} value={crop.id}>
                  {crop.name}
                </option>
              ))}
          </select>
          <input
            type="number"
            aria-label="Trays to add"
            min={1}
            max={GROW_LIMITS.trays}
            value={newTrays}
            onChange={(e) => setNewTrays(e.target.value)}
            disabled={busy}
            className={cn(inputClass, "w-20 py-1.5")}
          />
          <button type="button" onClick={addLine} disabled={busy || newCropId === ""} className={cn(ghostButtonClass, "py-1.5")}>
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
        <p className="text-sm text-gray-600">
          <strong className="text-forest">{totals.trays}</strong> trays
          {totalSeedText && <> · {totalSeedText} seed</>}
          {totals.yield > 0 && <> · <strong className="text-forest">{formatGrams(totals.yield)}</strong> harvested</>}
          {plan.items.length > 0 && (
            <span className="text-gray-400">
              {" "}· {harvestedCount}/{plan.items.length} cleared
            </span>
          )}
        </p>
      </div>
    </article>
  );
}
