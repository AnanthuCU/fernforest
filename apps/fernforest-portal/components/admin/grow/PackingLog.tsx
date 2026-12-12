"use client";

import { useState } from "react";
import type { GrowPack, GrowPlan } from "@fernforest/shared-types";
import { Package, Plus, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { addPack, removePack } from "@/lib/growApi";
import { formatDate, formatGrams, GROW_LIMITS, isIsoDate } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { buttonClass, errorMessage, ghostButtonClass, inputClass } from "./fields";

interface SourceRow {
  key: number;
  itemId: number | "";
  grams: string;
}

let nextKey = 1;
const newSource = (): SourceRow => ({ key: nextKey++, itemId: "", grams: "" });

const MIX_LABEL = "Mix box";

/** Boxes packed each day (a single variety or a mix) and the trays they came from. */
export function PackingLog({
  plans,
  packs,
  today,
  onSaved,
  onDeleted,
}: {
  plans: GrowPlan[];
  packs: GrowPack[];
  today: string;
  onSaved: (pack: GrowPack) => void;
  onDeleted: (packId: number) => void;
}) {
  const [packedOn, setPackedOn] = useState(today);
  const [label, setLabel] = useState("");
  const [boxes, setBoxes] = useState("");
  const [gramsPerBox, setGramsPerBox] = useState("");
  const [notes, setNotes] = useState("");
  const [sources, setSources] = useState<SourceRow[]>(() => [newSource()]);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const currentYear = Number(today.slice(0, 4));

  // Trays you can pack from: sown or being picked, newest market first.
  const trays = plans
    .flatMap((plan) =>
      plan.items
        .filter((item) => item.status === "sown" || item.status === "harvesting")
        .map((item) => ({ item, plan }))
    )
    .sort((a, b) => a.item.cropName.localeCompare(b.item.cropName) || b.plan.marketDate.localeCompare(a.plan.marketDate));
  const cropById = new Map(trays.map(({ item }) => [item.id, item.cropName]));
  const suggestions = [MIX_LABEL, ...Array.from(new Set(trays.map(({ item }) => item.cropName)))];

  const updateSource = (key: number, change: Partial<SourceRow>) =>
    setSources((prev) => prev.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const chooseTray = (key: number, itemId: number | "") => {
    updateSource(key, { itemId });
    // Packing a single variety: name the record after it unless you've typed something.
    if (!label.trim() && itemId !== "") setLabel(cropById.get(itemId) ?? "");
  };

  const reset = () => {
    setLabel("");
    setBoxes("");
    setGramsPerBox("");
    setNotes("");
    setSources([newSource()]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const boxCount = Number(boxes);
    if (!isIsoDate(packedOn)) return toast.error("Choose the day you packed");
    if (!label.trim()) return toast.error("Say what you packed, e.g. “Mix box” or “Beetroot”");
    if (!Number.isInteger(boxCount) || boxCount < 1 || boxCount > GROW_LIMITS.boxes) {
      return toast.error("Enter how many boxes you packed");
    }
    const chosen = sources.filter((row) => row.itemId !== "");
    const badGrams = chosen.find((row) => row.grams.trim() && !(Number(row.grams) >= 0));
    if (badGrams) return toast.error("Grams must be a number");

    setSaving(true);
    try {
      const pack = await addPack({
        packedOn,
        label: label.trim(),
        boxes: boxCount,
        gramsPerBox: gramsPerBox.trim() ? Number(gramsPerBox) : null,
        notes: notes.trim() || null,
        sources: chosen.map((row) => ({
          itemId: row.itemId as number,
          grams: row.grams.trim() ? Number(row.grams) : null,
        })),
      });
      onSaved(pack);
      toast.success(`Saved ${pack.boxes} × ${pack.label}`);
      reset();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the packing record"));
    } finally {
      setSaving(false);
    }
  };

  const deletePack = async (pack: GrowPack) => {
    const note = pack.sources.length > 0 ? " Its pickings from the trays will be removed too." : "";
    if (!window.confirm(`Delete ${pack.boxes} × ${pack.label} on ${formatDate(pack.packedOn, currentYear)}?${note}`)) return;
    setDeletingId(pack.id);
    try {
      await removePack(pack.id);
      onDeleted(pack.id);
      toast.success("Record deleted");
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the record"));
    } finally {
      setDeletingId(null);
    }
  };

  // Group the log by day, newest first (the API already sorts it that way).
  const days: { date: string; packs: GrowPack[] }[] = [];
  for (const pack of packs) {
    const last = days[days.length - 1];
    if (last && last.date === pack.packedOn) last.packs.push(pack);
    else days.push({ date: pack.packedOn, packs: [pack] });
  }

  return (
    <section className="rounded-3xl border border-parchment bg-white p-6 shadow-sm">
      <div className="mb-1 flex items-center gap-2">
        <Package className="h-5 w-5 text-sage" />
        <h2 className="font-serif text-2xl">Packing log</h2>
      </div>
      <p className="mb-5 text-sm text-gray-500">
        Record the boxes you pack each day, one variety or a mix, and which trays they came from. Grams per tray are
        optional; any you enter count towards that tray&apos;s harvest.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl bg-cream/60 p-4">
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="block text-xs text-gray-500">Packed on</span>
              <input
                type="date"
                value={packedOn}
                max={today}
                onChange={(e) => setPackedOn(e.target.value)}
                className={cn(inputClass, "py-1.5")}
              />
            </label>
            <label className="min-w-[12rem] flex-1 space-y-1">
              <span className="block text-xs text-gray-500">What</span>
              <input
                type="text"
                list="grow-pack-labels"
                maxLength={GROW_LIMITS.packLabel}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Mix box, Beetroot…"
                className={cn(inputClass, "w-full py-1.5")}
              />
              <datalist id="grow-pack-labels">
                {suggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-gray-500">Boxes</span>
              <input
                type="number"
                min={1}
                max={GROW_LIMITS.boxes}
                value={boxes}
                onChange={(e) => setBoxes(e.target.value)}
                className={cn(inputClass, "w-24 py-1.5")}
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-gray-500">g per box (optional)</span>
              <input
                type="number"
                min={0}
                max={GROW_LIMITS.gramsPerBox}
                value={gramsPerBox}
                onChange={(e) => setGramsPerBox(e.target.value)}
                className={cn(inputClass, "w-28 py-1.5")}
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-600">Taken from</p>
            {trays.length === 0 && (
              <p className="text-xs text-gray-500">No sown trays to choose from. You can still save the boxes on their own.</p>
            )}
            {trays.length > 0 &&
              sources.map((row) => (
                <div key={row.key} className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Tray"
                    value={row.itemId}
                    onChange={(e) => chooseTray(row.key, e.target.value ? Number(e.target.value) : "")}
                    className={cn(inputClass, "min-w-[16rem] flex-1 py-1.5")}
                  >
                    <option value="">Choose a tray…</option>
                    {trays.map(({ item, plan }) => (
                      <option key={item.id} value={item.id}>
                        {item.cropName} · {item.trays} tray{item.trays === 1 ? "" : "s"} · market{" "}
                        {formatDate(plan.marketDate, currentYear)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label="Grams taken"
                    min={0}
                    value={row.grams}
                    onChange={(e) => updateSource(row.key, { grams: e.target.value })}
                    placeholder="grams"
                    className={cn(inputClass, "w-28 py-1.5")}
                  />
                  {sources.length > 1 && (
                    <button
                      type="button"
                      aria-label="Remove this tray"
                      onClick={() => setSources((prev) => prev.filter((r) => r.key !== row.key))}
                      className="rounded-full p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            {trays.length > 0 && sources.length < GROW_LIMITS.sourcesPerPack && (
              <button
                type="button"
                onClick={() => setSources((prev) => [...prev, newSource()])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-leaf hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add another tray (for a mix)
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-[12rem] flex-1 space-y-1">
              <span className="block text-xs text-gray-500">Notes (optional)</span>
              <input
                type="text"
                maxLength={GROW_LIMITS.notes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Saturday market, 3 for a customer order"
                className={cn(inputClass, "w-full py-1.5")}
              />
            </label>
            <button type="submit" className={buttonClass}>
              {saving ? "Saving…" : "Save record"}
            </button>
          </div>
        </fieldset>
      </form>

      <div className="mt-6 space-y-5">
        {days.length === 0 ? (
          <p className="text-sm text-gray-500">Nothing packed yet.</p>
        ) : (
          days.map((day) => (
            <div key={day.date}>
              <h3 className="mb-2 flex items-baseline justify-between text-xs font-semibold uppercase tracking-[0.15em] text-sage">
                <span>{formatDate(day.date, currentYear)}</span>
                <span className="normal-case tracking-normal text-gray-500">
                  {day.packs.reduce((sum, pack) => sum + pack.boxes, 0)} boxes
                </span>
              </h3>
              <ul className="divide-y divide-parchment rounded-2xl border border-parchment">
                {day.packs.map((pack) => (
                  <li key={pack.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {pack.boxes} × {pack.label}
                        {pack.gramsPerBox && (
                          <span className="font-normal text-gray-500"> · {formatGrams(pack.gramsPerBox)} each</span>
                        )}
                      </p>
                      {pack.sources.length > 0 && (
                        <p className="text-xs text-gray-500">
                          From{" "}
                          {pack.sources
                            .map(
                              (source) =>
                                `${source.cropName} (market ${formatDate(source.marketDate, currentYear)})` +
                                (source.grams ? ` ${formatGrams(source.grams)}` : "")
                            )
                            .join(", ")}
                        </p>
                      )}
                      {pack.notes && <p className="text-xs text-gray-500">{pack.notes}</p>}
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete ${pack.boxes} × ${pack.label}`}
                      disabled={deletingId === pack.id}
                      onClick={() => deletePack(pack)}
                      className="rounded-full p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
