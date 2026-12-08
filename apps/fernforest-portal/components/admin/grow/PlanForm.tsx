"use client";

import { useState } from "react";
import type { GrowCrop, GrowPlan } from "@fernforest/shared-types";
import { Plus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { addPlan } from "@/lib/growApi";
import { addDays, formatDate, formatSeed, GROW_LIMITS, isIsoDate, relativeDay } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { buttonClass, ghostButtonClass, inputClass } from "./fields";

interface Line {
  key: number;
  cropId: number | "";
  trays: string;
}

/** e.g. "Soak 8 h on Tue, 9 Dec, then sow on Wed, 10 Dec (in 3 days)". */
function describeSchedule(crop: GrowCrop, sowDate: string, today: string, currentYear: number): string {
  const sow = `${formatDate(sowDate, currentYear)} (${relativeDay(sowDate, today)})`;
  if (crop.soakHours === 0) return `Sow on ${sow}`;
  const soakDate = addDays(sowDate, -1);
  return `Soak ${crop.soakHours} h on ${formatDate(soakDate, currentYear)} (${relativeDay(soakDate, today)}), then sow on ${sow}`;
}

let nextKey = 1;
const emptyLine = (): Line => ({ key: nextKey++, cropId: "", trays: "1" });

/** Pick a market date and the trays to plant for it; sow dates are worked out per crop. */
export function PlanForm({
  crops,
  today,
  onCreated,
  onCancel,
}: {
  crops: GrowCrop[];
  today: string;
  onCreated: (plan: GrowPlan) => void;
  onCancel: () => void;
}) {
  const activeCrops = crops.filter((crop) => crop.active);
  const [marketDate, setMarketDate] = useState(() => addDays(today, 7));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [emptyLine()]);
  const [saving, setSaving] = useState(false);

  const cropById = new Map(crops.map((crop) => [crop.id, crop]));
  const validMarketDate = isIsoDate(marketDate);
  const currentYear = Number(today.slice(0, 4));

  const rows = lines.map((line) => {
    const crop = line.cropId === "" ? undefined : cropById.get(line.cropId);
    const trays = Number(line.trays);
    const validTrays = Number.isInteger(trays) && trays >= 1 && trays <= GROW_LIMITS.trays;
    const sowDate = crop && validMarketDate ? addDays(marketDate, -crop.growDays) : null;
    // Soaking starts the day before sowing.
    const firstStep = crop && sowDate ? (crop.soakHours > 0 ? addDays(sowDate, -1) : sowDate) : null;
    return {
      line,
      crop,
      trays: validTrays ? trays : 0,
      validTrays,
      sowDate,
      tooLate: firstStep !== null && firstStep < today,
      seedGrams: crop && validTrays ? crop.seedGramsPerTray * trays : 0,
      seedTbsp: crop && validTrays ? crop.seedTbspPerTray * trays : 0,
      seedText: crop && validTrays ? formatSeed(trays, crop.seedGramsPerTray, crop.seedTbspPerTray) : "",
    };
  });

  const totalTrays = rows.reduce((sum, row) => sum + row.trays, 0);
  const totalSeedText = formatSeed(
    1,
    rows.reduce((sum, row) => sum + row.seedGrams, 0),
    rows.reduce((sum, row) => sum + row.seedTbsp, 0)
  );
  const anyTooLate = rows.some((row) => row.tooLate);

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validMarketDate) return toast.error("Choose a market date");
    if (rows.some((row) => !row.crop)) return toast.error("Choose a crop for every line");
    if (rows.some((row) => !row.validTrays)) return toast.error(`Trays must be 1 to ${GROW_LIMITS.trays}`);
    if (anyTooLate && !window.confirm("Some crops should already have been started. Save the plan anyway?")) return;

    setSaving(true);
    try {
      const plan = await addPlan({
        marketDate,
        notes: notes.trim() || undefined,
        items: rows.map((row) => ({ cropId: row.crop!.id, trays: row.trays })),
      });
      toast.success(`Plan saved for ${formatDate(plan.marketDate, currentYear)}`);
      onCreated(plan);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the plan");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-3xl border border-sage/40 bg-white p-6 shadow-sm">
      <fieldset disabled={saving} className="min-w-0 space-y-5">
        <h2 className="font-serif text-2xl">New grow plan</h2>

        <div className="grid gap-4 sm:grid-cols-[auto,1fr]">
          <label className="space-y-1">
            <span className="block text-sm font-semibold">Market date</span>
            <input
              type="date"
              required
              min={today}
              value={marketDate}
              onChange={(e) => setMarketDate(e.target.value)}
              className={cn(inputClass, "w-full sm:w-48")}
            />
            {validMarketDate && (
              <span className="block text-xs text-gray-500">
                {formatDate(marketDate, currentYear)} · {relativeDay(marketDate, today)}
              </span>
            )}
          </label>
          <label className="space-y-1">
            <span className="block text-sm font-semibold">Notes (optional)</span>
            <input
              type="text"
              maxLength={GROW_LIMITS.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Sunday farmers' market, Café order"
              className={cn(inputClass, "w-full")}
            />
          </label>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">Trays to plant</p>
          {activeCrops.length === 0 ? (
            <p className="text-sm text-gray-500">No crops are switched on. Add or switch one on in Crop settings below.</p>
          ) : (
            <ul className="space-y-2">
              {rows.map(({ line, crop, sowDate, tooLate, seedText }) => (
                <li key={line.key} className="flex flex-wrap items-center gap-2 rounded-2xl bg-cream/60 p-3">
                  <select
                    aria-label="Crop"
                    value={line.cropId}
                    onChange={(e) => updateLine(line.key, { cropId: e.target.value ? Number(e.target.value) : "" })}
                    className={cn(inputClass, "min-w-[11rem] flex-1")}
                  >
                    <option value="">Choose crop…</option>
                    {activeCrops.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.growDays} days)
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="number"
                      min={1}
                      max={GROW_LIMITS.trays}
                      value={line.trays}
                      onChange={(e) => updateLine(line.key, { trays: e.target.value })}
                      className={cn(inputClass, "w-20")}
                      aria-label="Trays"
                    />
                    trays
                  </label>
                  <button
                    type="button"
                    aria-label="Remove line"
                    disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                    className="rounded-full p-2 text-gray-400 hover:bg-white hover:text-red-600 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  {crop && sowDate && (
                    <p className={cn("basis-full text-xs", tooLate ? "font-semibold text-red-600" : "text-gray-500")}>
                      {describeSchedule(crop, sowDate, today, currentYear)}
                      {seedText && ` · ${seedText} seed`}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onClick={() => setLines((prev) => [...prev, emptyLine()])}
            disabled={lines.length >= GROW_LIMITS.linesPerPlan || activeCrops.length === 0}
            className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-leaf hover:text-forest disabled:opacity-40"
          >
            <Plus className="h-4 w-4" /> Add another crop
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-parchment pt-4">
          <p className="text-sm text-gray-600">
            <strong className="text-forest">{totalTrays}</strong> trays
            {totalSeedText && (
              <>
                {" "}· <strong className="text-forest">{totalSeedText}</strong> seed in total
              </>
            )}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onCancel} className={ghostButtonClass}>
              Cancel
            </button>
            <button type="submit" className={buttonClass} disabled={activeCrops.length === 0}>
              {saving && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
              {saving ? "Saving…" : "Save plan"}
            </button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
