"use client";

import { useState } from "react";
import type { GrowCrop, NewGrowCrop } from "@fernforest/shared-types";
import { Droplets, Plus, Settings2 } from "lucide-react";
import toast from "react-hot-toast";
import { addCrop, editCrop } from "@/lib/growApi";
import { GROW_LIMITS, WATERING_CONDITIONS } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { ghostButtonClass, inputClass, NumberCell } from "./fields";

type NumberKey = Exclude<keyof NewGrowCrop, "name">;

interface NumberField {
  key: NumberKey;
  /** Column heading (under its group heading, if any). */
  heading: string;
  /** Label for screen readers and the "Add a crop" form. */
  label: string;
  min: number;
  max: number;
  step: number;
  /** Starting value in the "Add a crop" form. */
  initial: number;
}

/** Every number column, in table order. */
const FIELDS: NumberField[] = [
  { key: "growDays", heading: "Grow days", label: "Grow days", min: 1, max: GROW_LIMITS.growDays, step: 1, initial: 10 },
  { key: "soakHours", heading: "Soak (h)", label: "Soak hours", min: 0, max: GROW_LIMITS.soakHours, step: 1, initial: 0 },
  { key: "seedGramsPerTray", heading: "g", label: "Seed grams per tray", min: 0, max: GROW_LIMITS.seedGrams, step: 0.1, initial: 20 },
  { key: "seedTbspPerTray", heading: "tbsp", label: "Seed tablespoons per tray", min: 0, max: GROW_LIMITS.seedTbsp, step: 0.25, initial: 0 },
  ...WATERING_CONDITIONS.flatMap((condition, index): NumberField[] => [
    {
      key: condition.times,
      heading: "× / day",
      label: `${condition.label}: times a day`,
      min: 0,
      max: GROW_LIMITS.waterings,
      step: 1,
      initial: index + 1,
    },
    {
      key: condition.ml,
      heading: "ml each",
      label: `${condition.label}: ml per tray each time`,
      min: 0,
      max: GROW_LIMITS.waterMl,
      step: 10,
      initial: 0,
    },
  ]),
];

const isWaterField = (key: NumberKey) => key.startsWith("water");

const th = "px-2 py-2 font-semibold";

/** Grow days, soaking, seed per tray and watering for each crop, plus adding your own crops. */
export function CropSettings({
  crops,
  onChange,
  onAdd,
}: {
  crops: GrowCrop[];
  onChange: (crop: GrowCrop) => void;
  onAdd: (crop: GrowCrop) => void;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);

  const save = async (crop: GrowCrop, update: Partial<NewGrowCrop> & { active?: boolean }) => {
    setBusyId(crop.id);
    try {
      onChange(await editCrop(crop.id, update));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the crop");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <details className="group rounded-3xl border border-parchment bg-white p-6 shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <span className="flex items-center gap-2">
          <Settings2 className="h-5 w-5 text-sage" />
          <span className="font-serif text-2xl">Crop settings</span>
        </span>
        <span className="text-sm text-gray-500 group-open:hidden">Grow days, seed and watering ▾</span>
      </summary>

      <div className="mt-4 space-y-1 text-sm text-gray-600">
        <p>
          Starting values are for 10×20&quot; trays: change them to match how your crops actually grow. Each box saves when
          you press Enter or click away. Grow days, soaking and seed apply to crops you add to plans from now on; existing
          plans keep theirs. Switch a crop off to hide it from new plans.
        </p>
        <p className="flex items-start gap-1.5">
          <Droplets className="mt-0.5 h-4 w-4 flex-shrink-0 text-sky-600" />
          <span>
            <strong>Watering:</strong> for each kind of weather, how many times a day you water and how much each tray gets
            each time (e.g. cool: 1 × 350 ml, hot: 3 × 150 ml). 0 ml means not set yet.
          </span>
        </p>
      </div>

      <div className="-mx-2 mt-4 overflow-x-auto">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-gray-400">
            <tr>
              <th rowSpan={2} className={cn(th, "align-bottom")}>Crop</th>
              <th rowSpan={2} className={cn(th, "align-bottom")}>Grow days</th>
              <th rowSpan={2} className={cn(th, "align-bottom")}>Soak (h)</th>
              <th colSpan={2} className={cn(th, "border-b border-parchment text-center")}>Seed per tray</th>
              {WATERING_CONDITIONS.map((condition) => (
                <th
                  key={condition.label}
                  colSpan={2}
                  className={cn(th, "border-b border-sky-100 text-center normal-case tracking-normal text-sky-700")}
                >
                  💧 {condition.label}
                </th>
              ))}
              <th rowSpan={2} className={cn(th, "align-bottom")}>In use</th>
            </tr>
            <tr>
              {FIELDS.slice(2).map((field) => (
                <th key={field.key} className={cn(th, "normal-case tracking-normal", isWaterField(field.key) && "text-sky-700")}>
                  {field.heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-parchment">
            {crops.map((crop) => {
              const busy = busyId === crop.id;
              return (
                <tr key={crop.id} className={cn(!crop.active && "text-gray-400")}>
                  <td className="px-2 py-2">
                    <CropName crop={crop} disabled={busy} onSave={(name) => save(crop, { name })} />
                  </td>
                  {FIELDS.map((field) => (
                    <td key={field.key} className="px-2 py-2">
                      <NumberCell
                        label={`${field.label} for ${crop.name}`}
                        value={crop[field.key]}
                        min={field.min}
                        max={field.max}
                        step={field.step}
                        disabled={busy}
                        className={field.key.startsWith("waterings") ? "w-14" : undefined}
                        onSave={(value) => save(crop, { [field.key]: value! })}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-2">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={crop.active}
                        disabled={busy}
                        onChange={(e) => save(crop, { active: e.target.checked })}
                        className="h-4 w-4 rounded accent-forest"
                      />
                      <span className="text-xs">{crop.active ? "On" : "Off"}</span>
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <NewCropForm onAdd={onAdd} />
    </details>
  );
}

function CropName({ crop, disabled, onSave }: { crop: GrowCrop; disabled: boolean; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState(crop.name);
  const [prevName, setPrevName] = useState(crop.name);
  if (crop.name !== prevName) {
    setPrevName(crop.name);
    setDraft(crop.name);
  }

  const commit = () => {
    const name = draft.trim();
    if (!name) return setDraft(crop.name);
    if (name !== crop.name) onSave(name);
  };

  return (
    <input
      type="text"
      aria-label="Crop name"
      maxLength={GROW_LIMITS.cropName}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className={cn(inputClass, "w-full min-w-[10rem] py-1.5 font-semibold")}
    />
  );
}

const emptyForm = () => ({
  name: "",
  ...(Object.fromEntries(FIELDS.map((field) => [field.key, String(field.initial)])) as Record<NumberKey, string>),
});

function NewCropForm({ onAdd }: { onAdd: (crop: GrowCrop) => void }) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Enter a crop name");
    setSaving(true);
    try {
      const numbers = Object.fromEntries(
        FIELDS.map((field) => [field.key, Number(form[field.key] || field.initial)])
      ) as Record<NumberKey, number>;
      const crop = await addCrop({ name: form.name.trim(), ...numbers });
      onAdd(crop);
      toast.success(`${crop.name} added`);
      setForm(emptyForm());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add the crop");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 rounded-2xl bg-cream/60 p-4">
      <p className="mb-3 text-sm font-semibold">Add a crop</p>
      <fieldset disabled={saving} className="flex min-w-0 flex-wrap items-end gap-3">
        <label className="min-w-[12rem] flex-1 space-y-1">
          <span className="block text-xs text-gray-500">Name</span>
          <input
            type="text"
            maxLength={GROW_LIMITS.cropName}
            value={form.name}
            onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="e.g. Pea shoots"
            className={cn(inputClass, "w-full")}
          />
        </label>
        {FIELDS.map((field) => (
          <label key={field.key} className="w-28 space-y-1">
            <span className="block text-xs leading-tight text-gray-500">{field.label}</span>
            <input
              type="number"
              min={field.min}
              max={field.max}
              step={field.step}
              value={form[field.key]}
              onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
              className={cn(inputClass, "w-full")}
            />
          </label>
        ))}
        <button type="submit" className={ghostButtonClass}>
          <Plus className="h-4 w-4" /> {saving ? "Adding…" : "Add crop"}
        </button>
      </fieldset>
    </form>
  );
}
