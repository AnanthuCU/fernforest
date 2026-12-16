"use client";

import { useState } from "react";
import type { GrowItemUpdate, GrowPlan, GrowPlanItem, GrowStatus } from "@fernforest/shared-types";
import { CalendarCheck, ChevronLeft, ChevronRight, Droplets, RotateCcw, Scissors, Sprout, X } from "lucide-react";
import {
  addDays,
  daysBetween,
  describeWatering,
  formatDate,
  formatSeed,
  harvestOffset,
  relativeDay,
  startOfWeek,
} from "@/lib/grow";
import { cn } from "@/lib/utils";
import { DateCell, inputClass } from "./fields";

type TaskKind = "soak" | "sow" | "harvest";
type Priority = "urgent" | "high" | "medium";

interface Task {
  key: string;
  kind: TaskKind;
  date: string;
  item: GrowPlanItem;
  plan: GrowPlan;
  nextStatus: GrowStatus;
  /** False for later steps that wait on an earlier one (e.g. harvest before sowing). */
  actionable: boolean;
  /** Only tasks that need attention get one; the rest are routine. */
  priority: Priority | null;
  reason: string | null;
}

type BaseTask = Omit<Task, "priority" | "reason">;

const KINDS: readonly TaskKind[] = ["soak", "sow", "harvest"];

interface KindInfo {
  label: string;
  done: string;
  icon: typeof Sprout;
  iconTone: string;
  /** The task in the grid: a light fill with a strong left edge. */
  block: string;
  /** Just the coloured left edge, for later steps drawn with a dashed outline. */
  edge: string;
  /** The same colours for the details panel. */
  panel: string;
}

const KIND_INFO: Record<TaskKind, KindInfo> = {
  soak: {
    label: "Soak",
    done: "Mark soaked",
    icon: Droplets,
    iconTone: "text-sky-600",
    block: "border-sky-600 bg-sky-50 text-sky-900 hover:bg-sky-100",
    edge: "border-l-sky-600",
    panel: "border-sky-600 bg-sky-50",
  },
  sow: {
    label: "Sow",
    done: "Mark sown",
    icon: Sprout,
    iconTone: "text-leaf",
    block: "border-leaf bg-lime/20 text-forest hover:bg-lime/30",
    edge: "border-l-leaf",
    panel: "border-leaf bg-lime/20",
  },
  harvest: {
    label: "Harvest",
    done: "Start harvesting",
    icon: Scissors,
    iconTone: "text-amber-600",
    block: "border-amber-600 bg-amber-50 text-amber-900 hover:bg-amber-100",
    edge: "border-l-amber-600",
    panel: "border-amber-600 bg-amber-50",
  },
};

const PRIORITY_INFO: Record<Priority, { label: string; badge: string; rank: number }> = {
  urgent: { label: "Urgent", badge: "bg-red-600 text-white", rank: 3 },
  high: { label: "High", badge: "bg-amber-400 text-amber-950", rank: 2 },
  medium: { label: "Medium", badge: "bg-sky-200 text-sky-900", rank: 1 },
};

/** Urgent tasks are drawn in red whatever their kind, so they stand out in the grid. */
const URGENT_BLOCK = "border-red-600 bg-red-50 text-red-900 hover:bg-red-100";
/** Later steps that wait on an earlier one: a dashed outline, like a tentative event. */
const LATER_BLOCK = "border border-dashed border-gray-300 bg-white text-gray-600 hover:bg-cream";

/** Tasks older than this many days are dropped from the calendar (still in their plan). */
const OVERDUE_WINDOW = 14;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Every step still ahead for a plan line: soak (the day before sowing), sow,
 * and harvest on the harvest date (your own, or the optimal one). The first
 * step is the one to do; later ones are shown so the whole plan is visible.
 * Lines being picked or cleared are in "Trays on hand" instead.
 */
function lineTasks(item: GrowPlanItem, plan: GrowPlan): BaseTask[] {
  const steps: Omit<BaseTask, "actionable">[] = [];
  const add = (kind: TaskKind, date: string, nextStatus: GrowStatus) =>
    steps.push({ key: `${item.id}-${kind}`, kind, date, item, plan, nextStatus });

  if (item.status === "planned" && item.soakHours > 0) add("soak", addDays(item.sowDate, -1), "soaked");
  if (item.status === "planned" || item.status === "soaked") add("sow", item.sowDate, "sown");
  if (item.status === "planned" || item.status === "soaked" || item.status === "sown") {
    add("harvest", item.harvestDate, "harvesting");
  }
  return steps.map((step, index) => ({ ...step, actionable: index === 0 }));
}

/**
 * Only the step to do now gets a priority:
 * - urgent: soak/sow overdue, and the trays won't be grown by the harvest date even if done today
 * - high:   overdue, or due today
 * - medium: due tomorrow (get the seed or the boxes ready)
 */
function taskPriority(task: BaseTask, today: string): Pick<Task, "priority" | "reason"> {
  const { item } = task;
  const offset = task.kind === "harvest" ? harvestOffset(item.harvestDate, item.readyDate) : null;
  // A harvest set away from the optimal day is worth a note either way.
  const note = offset ? `${offset} vs optimal ${formatDate(item.readyDate)}` : null;
  const withNote = (reason: string | null) => [reason, note].filter(Boolean).join(" · ") || null;

  if (!task.actionable) return { priority: null, reason: withNote(null) };

  const diff = daysBetween(today, task.date);
  if (diff < 0) {
    if (task.kind !== "harvest") {
      // The earliest it can now be sown: soaking takes a day first.
      const sowFrom = task.kind === "soak" ? addDays(today, 1) : today;
      const lateBy = daysBetween(item.harvestDate, addDays(sowFrom, item.growDays));
      if (lateBy > 0) {
        return {
          priority: "urgent",
          reason: `Overdue · grown ${plural(lateBy, "day")} after the harvest date even if done now`,
        };
      }
    }
    return { priority: "high", reason: withNote(`Overdue by ${plural(-diff, "day")}`) };
  }
  if (diff === 0) return { priority: "high", reason: withNote("Due today") };
  if (diff === 1) return { priority: "medium", reason: withNote(`${KIND_INFO[task.kind].label} tomorrow`) };
  return { priority: null, reason: withNote(null) };
}

const rank = (task: Task) => (task.priority ? PRIORITY_INFO[task.priority].rank : 0);
const byPriority = (a: Task, b: Task) =>
  rank(b) - rank(a) || a.date.localeCompare(b.date) || a.item.cropName.localeCompare(b.item.cropName);

function dayParts(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return {
    weekday: date.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }),
    day: date.getUTCDate(),
  };
}

/** "December 2026", or "Nov – Dec 2026" / "Dec 2026 – Jan 2027" when the week spans two months. */
function monthLabel(start: string, end: string) {
  const month = (iso: string, long: boolean) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { month: long ? "long" : "short", timeZone: "UTC" });
  const [startYear, endYear] = [start.slice(0, 4), end.slice(0, 4)];
  if (start.slice(0, 7) === end.slice(0, 7)) return `${month(start, true)} ${startYear}`;
  if (startYear === endYear) return `${month(start, false)} – ${month(end, false)} ${endYear}`;
  return `${month(start, false)} ${startYear} – ${month(end, false)} ${endYear}`;
}

export function SowSchedule({
  plans,
  today,
  onAdvance,
  busyItemId,
}: {
  plans: GrowPlan[];
  today: string;
  onAdvance: (itemId: number, update: GrowItemUpdate) => void;
  busyItemId: number | null;
}) {
  const thisWeek = startOfWeek(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [weekCount, setWeekCount] = useState<1 | 2>(2);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const tasks: Task[] = plans
    .flatMap((plan) => plan.items.flatMap((item) => lineTasks(item, plan)))
    // A later step whose day has passed will move once the earlier step is done, so it's left out.
    .filter((task) => task.actionable || task.date >= today)
    .filter((task) => daysBetween(today, task.date) >= -OVERDUE_WINDOW)
    .map((task) => ({ ...task, ...taskPriority(task, today) }));

  // Overdue tasks are still to do, so they're carried forward onto today.
  const dayOf = (task: Task) => (task.date < today ? today : task.date);

  const weeks = Array.from({ length: weekCount }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => addDays(weekStart, w * 7 + d))
  );
  const rangeEnd = addDays(weekStart, weekCount * 7 - 1);
  const shownTasks = tasks.filter((task) => dayOf(task) >= weekStart && dayOf(task) <= rangeEnd);
  const urgentCount = shownTasks.filter((task) => task.priority === "urgent").length;
  const laterTasks = tasks.filter((task) => dayOf(task) > rangeEnd);
  const nextTaskDay = laterTasks.map(dayOf).sort()[0];
  const cellTasks = (kind: TaskKind, day: string) =>
    shownTasks.filter((task) => task.kind === kind && dayOf(task) === day).sort(byPriority);
  const span = weekCount === 1 ? "this week" : "these two weeks";

  // Marking a task done turns it into the next one (soak → sow), so the old key can vanish.
  const selected = tasks.find((task) => task.key === selectedKey) ?? null;
  const currentYear = Number(today.slice(0, 4));

  const goToWeek = (start: string) => {
    setWeekStart(start);
    setSelectedKey(null);
  };

  const weekName = (start: string) => {
    const offset = daysBetween(thisWeek, start) / 7;
    return offset === 0 ? "This week" : offset === 1 ? "Next week" : offset === -1 ? "Last week" : null;
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-parchment bg-white shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-5">
        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-sage">
            <CalendarCheck className="h-4 w-4" /> What to do next
          </p>
          <h2 className="mt-1 font-serif text-3xl">{monthLabel(weekStart, rangeEnd)}</h2>
          <p className="mt-1 text-sm text-gray-500">
            {shownTasks.length === 0 ? `Nothing to do ${span}` : `${plural(shownTasks.length, "task")} ${span}`}
            {urgentCount > 0 && <span className="font-semibold text-red-600"> · {urgentCount} urgent</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border border-parchment p-0.5" role="group" aria-label="Weeks shown">
            {([1, 2] as const).map((count) => (
              <button
                key={count}
                type="button"
                aria-pressed={weekCount === count}
                onClick={() => setWeekCount(count)}
                className={cn(
                  "rounded-md px-3 py-1 text-sm font-medium transition-colors",
                  weekCount === count ? "bg-forest text-white" : "text-gray-600 hover:text-forest"
                )}
              >
                {count === 1 ? "1 week" : "2 weeks"}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={weekStart === thisWeek}
            onClick={() => goToWeek(thisWeek)}
            className="rounded-lg border border-parchment px-3 py-1.5 text-sm font-medium text-forest hover:border-sage disabled:opacity-40"
          >
            Today
          </button>
          <button
            type="button"
            aria-label={weekCount === 1 ? "Previous week" : "Previous two weeks"}
            onClick={() => goToWeek(addDays(weekStart, -7 * weekCount))}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-parchment hover:text-forest"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={weekCount === 1 ? "Next week" : "Next two weeks"}
            onClick={() => goToWeek(addDays(weekStart, 7 * weekCount))}
            className="rounded-lg p-1.5 text-gray-500 hover:bg-parchment hover:text-forest"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* One grid per week: a column per day, a row per kind of job. Scrolls sideways on small screens. */}
      <div className="overflow-x-auto border-t border-parchment">
        <div className="min-w-[760px]">
          {weeks.map((days) => (
            <div key={days[0]} className="grid grid-cols-[5rem_repeat(7,minmax(0,1fr))]">
              {/* Day headers; the corner names the week */}
              <div className="flex items-center justify-center border-b border-parchment px-1 text-center text-[10px] font-semibold uppercase leading-tight tracking-wide text-sage">
                {weekName(days[0])}
              </div>
              {days.map((day) => {
                const { weekday, day: dayNumber } = dayParts(day);
                const isToday = day === today;
                const isPast = day < today;
                return (
                  <div
                    key={day}
                    className={cn(
                      "flex items-center justify-center gap-1.5 border-b border-l border-parchment bg-cream/40 py-2.5 text-sm",
                      isToday ? "font-semibold text-forest" : isPast ? "text-gray-300" : "text-gray-600"
                    )}
                  >
                    {weekday}
                    {isToday ? (
                      <span className="rounded-md bg-red-500 px-1.5 text-xs font-bold leading-5 text-white">
                        {dayNumber}
                      </span>
                    ) : (
                      <span>{dayNumber}</span>
                    )}
                  </div>
                );
              })}

              {/* One row each for soaking, sowing and harvesting */}
              {KINDS.map((kind) => {
                const info = KIND_INFO[kind];
                const Icon = info.icon;
                return [
                  <div
                    key={`${kind}-label`}
                    className="flex flex-col items-center gap-1 border-b border-parchment px-2 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500"
                  >
                    <Icon className={cn("h-4 w-4", info.iconTone)} />
                    {info.label}
                  </div>,
                  ...days.map((day) => {
                    const isToday = day === today;
                    const isPast = day < today;
                    return (
                      <div
                        key={`${kind}-${day}`}
                        className={cn(
                          "space-y-1.5 border-b border-l border-parchment p-1.5",
                          weekCount === 1 ? "min-h-[6.5rem]" : "min-h-[4.5rem]",
                          isToday ? "bg-red-50/40" : isPast && "bg-gray-50"
                        )}
                      >
                        {cellTasks(kind, day).map((task) => (
                          <TaskBlock
                            key={task.key}
                            task={task}
                            today={today}
                            selected={task.key === selectedKey}
                            onSelect={() => setSelectedKey(task.key === selectedKey ? null : task.key)}
                          />
                        ))}
                      </div>
                    );
                  }),
                ];
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Details of the clicked task */}
      <div className="px-6 py-5">
        {selected ? (
          <TaskDetails
            key={selected.key}
            task={selected}
            today={today}
            currentYear={currentYear}
            busy={busyItemId === selected.item.id}
            onAdvance={onAdvance}
            onClose={() => setSelectedKey(null)}
          />
        ) : (
          <p className="text-sm text-gray-500">
            {shownTasks.length > 0
              ? "Click a task to see its seed and water and mark it done."
              : `Nothing to soak, sow or harvest ${span}.`}
            {shownTasks.length === 0 && nextTaskDay && (
              <button
                type="button"
                onClick={() => goToWeek(startOfWeek(nextTaskDay))}
                className="ml-2 font-semibold text-leaf underline-offset-2 hover:underline"
              >
                Next task: {formatDate(nextTaskDay, currentYear)} →
              </button>
            )}
          </p>
        )}
        {laterTasks.length > 0 && (
          <p className="mt-3 text-xs text-gray-400">+ {plural(laterTasks.length, "more task")} in later weeks.</p>
        )}
      </div>
    </section>
  );
}

/** A task inside a day cell, like an event block: light fill, strong left edge. */
function TaskBlock({
  task,
  today,
  selected,
  onSelect,
}: {
  task: Task;
  today: string;
  selected: boolean;
  onSelect: () => void;
}) {
  const overdue = task.date < today;
  const offset = task.kind === "harvest" ? harvestOffset(task.item.harvestDate, task.item.readyDate) : null;
  return (
    <button
      type="button"
      aria-pressed={selected}
      title={task.reason ?? undefined}
      onClick={onSelect}
      className={cn(
        "block w-full rounded-md border-l-4 px-2 py-1.5 text-left text-xs transition-colors",
        task.priority === "urgent"
          ? URGENT_BLOCK
          : task.actionable
            ? KIND_INFO[task.kind].block
            : cn(LATER_BLOCK, KIND_INFO[task.kind].edge),
        selected && "ring-2 ring-forest ring-offset-1"
      )}
    >
      {task.priority && (
        <span
          className={cn(
            "mb-1 inline-block rounded px-1.5 text-[9px] font-bold uppercase leading-4 tracking-wide",
            PRIORITY_INFO[task.priority].badge
          )}
        >
          {PRIORITY_INFO[task.priority].label}
        </span>
      )}
      <span className="block truncate font-semibold">{task.item.cropName}</span>
      <span className="block truncate opacity-80">
        {plural(task.item.trays, "tray")}
        {overdue && " · overdue"}
        {offset && ` · ${offset}`}
      </span>
    </button>
  );
}

function TaskDetails({
  task,
  today,
  currentYear,
  busy,
  onAdvance,
  onClose,
}: {
  task: Task;
  today: string;
  currentYear: number;
  busy: boolean;
  onAdvance: (itemId: number, update: GrowItemUpdate) => void;
  onClose: () => void;
}) {
  // The day it was actually done: the planned day, or today if that's still ahead.
  const [doneOn, setDoneOn] = useState(task.date < today ? task.date : today);
  const { item } = task;
  const info = KIND_INFO[task.kind];
  const Icon = info.icon;
  const seed = formatSeed(item.trays, item.seedGramsPerTray, item.seedTbspPerTray);
  const askDate = task.kind !== "harvest";
  const earlierStep = item.status === "planned" && item.soakHours > 0 ? "soaking" : "sowing";

  const markDone = () => {
    const update: GrowItemUpdate = { status: task.nextStatus };
    // Done on another day than planned: move the sow date to match (soaking is the day before sowing).
    if (askDate && doneOn && doneOn !== task.date) {
      update.sowDate = task.kind === "soak" ? addDays(doneOn, 1) : doneOn;
    }
    onAdvance(task.item.id, update);
  };

  return (
    <div
      className={cn(
        "rounded-2xl border-l-4 p-4",
        task.priority === "urgent" ? "border-red-600 bg-red-50" : KIND_INFO[task.kind].panel
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-1 h-5 w-5 shrink-0", info.iconTone)} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {info.label} {plural(task.item.trays, "tray")} of {task.item.cropName}
            {task.priority && (
              <span
                className={cn(
                  "rounded px-2 text-[10px] font-bold uppercase leading-5 tracking-wide",
                  PRIORITY_INFO[task.priority].badge
                )}
              >
                {PRIORITY_INFO[task.priority].label}
              </span>
            )}
          </p>
          {task.reason && (
            <p className={cn("text-sm font-medium", task.priority === "urgent" ? "text-red-700" : "text-amber-800")}>
              {task.reason}
            </p>
          )}
          <p className="mt-1 text-xs text-gray-600">
            {formatDate(task.date, currentYear)} ({relativeDay(task.date, today)}) · for market{" "}
            {formatDate(task.plan.marketDate, currentYear)}
            {task.kind === "soak" && ` · soak ${task.item.soakHours} h`}
            {task.kind !== "harvest" && seed && ` · ${seed} seed`}
          </p>
          {task.kind === "sow" && <p className="text-xs text-gray-600">{describeWatering(task.item)}</p>}
          {task.actionable ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {askDate && (
                <label className="flex items-center gap-1 text-xs text-gray-500">
                  Done on
                  <input
                    type="date"
                    aria-label={`Day you ${task.kind === "soak" ? "soaked" : "sowed"} ${task.item.cropName}`}
                    value={doneOn}
                    max={today}
                    onChange={(e) => setDoneOn(e.target.value)}
                    disabled={busy}
                    className={cn(inputClass, "w-36 px-2 py-1 text-xs")}
                  />
                </label>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={markDone}
                className="rounded-full bg-forest px-4 py-1.5 text-xs font-semibold text-white hover:bg-leaf disabled:opacity-50"
              >
                {info.done}
              </button>
            </div>
          ) : (
            <p className="mt-3 text-xs text-gray-500">
              This comes after {earlierStep}. Mark that done first; it&apos;s on the calendar too.
            </p>
          )}

          {/* Your harvest date comes first; the optimal one (sow + grow days) is the fallback. */}
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3 text-xs text-gray-600">
            <span className="font-semibold">Harvest on</span>
            <DateCell
              label={`Harvest date of ${item.cropName}`}
              value={item.harvestDate}
              disabled={busy}
              className="w-36 px-2 py-1 text-xs"
              onSave={(harvestDate) => onAdvance(item.id, { harvestDate })}
            />
            <span>
              {item.harvestDateSet
                ? `${harvestOffset(item.harvestDate, item.readyDate) ?? "on the optimal day"} · optimal ${formatDate(item.readyDate, currentYear)}`
                : "the optimal day"}
            </span>
            {item.harvestDateSet && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAdvance(item.id, { harvestDate: null })}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold text-leaf hover:bg-black/5 disabled:opacity-50"
              >
                <RotateCcw className="h-3 w-3" /> Use optimal
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="rounded-full p-1 text-gray-500 hover:bg-black/5 hover:text-forest"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
