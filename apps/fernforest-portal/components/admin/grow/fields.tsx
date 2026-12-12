"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

// Small form pieces shared by the grow planner components.

export const inputClass =
  "rounded-xl border border-parchment bg-white px-3 py-2 text-sm text-forest focus:border-sage focus:outline-none focus:ring-2 focus:ring-sage/20 disabled:bg-cream disabled:text-gray-400";

export const buttonClass =
  "inline-flex items-center justify-center gap-2 rounded-full bg-forest px-4 py-2 text-sm font-semibold text-white hover:bg-leaf transition-colors disabled:opacity-60 disabled:cursor-not-allowed";

export const ghostButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-full border border-parchment px-4 py-2 text-sm font-semibold text-forest hover:border-sage transition-colors disabled:opacity-60";

/**
 * A number box that saves when you leave it or press Enter, and only if the
 * value changed. An empty box saves as null when `allowEmpty` is set.
 */
export function NumberCell({
  value,
  onSave,
  min = 0,
  max,
  step = 1,
  allowEmpty = false,
  disabled,
  label,
  className,
  placeholder,
}: {
  value: number | null;
  onSave: (value: number | null) => Promise<void> | void;
  min?: number;
  max?: number;
  step?: number;
  allowEmpty?: boolean;
  disabled?: boolean;
  label: string;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value === null ? "" : String(value));

  useEffect(() => setDraft(value === null ? "" : String(value)), [value]);

  const commit = async () => {
    const trimmed = draft.trim();
    if (trimmed === "") {
      if (allowEmpty && value !== null) await onSave(null);
      else setDraft(value === null ? "" : String(value));
      return;
    }
    const next = Number(trimmed);
    const valid = Number.isFinite(next) && next >= min && (max === undefined || next <= max);
    if (!valid) {
      setDraft(value === null ? "" : String(value));
      return;
    }
    if (next !== value) await onSave(next);
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={draft}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(value === null ? "" : String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={cn(inputClass, "w-20 py-1.5", className)}
    />
  );
}

/** A date box that saves when you leave it or press Enter, and only if the date changed. */
export function DateCell({
  value,
  onSave,
  disabled,
  label,
  className,
}: {
  value: string;
  onSave: (value: string) => Promise<void> | void;
  disabled?: boolean;
  label: string;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  const commit = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft)) return setDraft(value);
    if (draft !== value) await onSave(draft);
  };

  return (
    <input
      type="date"
      aria-label={label}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setDraft(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={cn(inputClass, "py-1.5", className)}
    />
  );
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
