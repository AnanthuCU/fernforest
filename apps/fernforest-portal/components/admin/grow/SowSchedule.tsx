"use client";

import { useState } from "react";
import type { GrowItemUpdate, GrowPlan, GrowPlanItem, GrowStatus } from "@fernforest/shared-types";
import { CalendarCheck, Droplets, Scissors, Sprout } from "lucide-react";
import { addDays, daysBetween, describeWatering, formatDate, formatSeed, relativeDay } from "@/lib/grow";
import { cn } from "@/lib/utils";
import { inputClass } from "./fields";

type TaskKind = "soak" | "sow" | "harvest";

interface Task {
  key: string;
  kind: TaskKind;
  date: string;
  item: GrowPlanItem;
  plan: GrowPlan;
  nextStatus: GrowStatus;
}

const KIND_INFO: Record<TaskKind, { label: string; done: string; icon: typeof Sprout; tone: string }> = {
  soak: { label: "Soak", done: "Mark soaked", icon: Droplets, tone: "bg-sky-50 text-sky-700" },
  sow: { label: "Sow", done: "Mark sown", icon: Sprout, tone: "bg-lime/20 text-leaf" },
  harvest: { label: "Harvest", done: "Start harvesting", icon: Scissors, tone: "bg-gold/15 text-bark" },
};

/** Tasks older than this many days are dropped from the list (still in their plan). */
const OVERDUE_WINDOW = 14;
/** How far ahead the list looks. */
const LOOKAHEAD = 14;

/**
 * The next job for a plan line, based on its status. Soaking happens the day
 * before sowing. Trays that are already ready aren't listed here: they're in
 * "Trays on hand" until they're cleared.
 */
function nextTask(item: GrowPlanItem, plan: GrowPlan, today: string): Task | null {
  const base = { item, plan };
  switch (item.status) {
    case "planned":
      return item.soakHours > 0
        ? { ...base, key: `${item.id}-soak`, kind: "soak", date: addDays(item.sowDate, -1), nextStatus: "soaked" }
        : { ...base, key: `${item.id}-sow`, kind: "sow", date: item.sowDate, nextStatus: "sown" };
    case "soaked":
      return { ...base, key: `${item.id}-sow`, kind: "sow", date: item.sowDate, nextStatus: "sown" };
    case "sown":
      return item.readyDate > today
        ? { ...base, key: `${item.id}-harvest`, kind: "harvest", date: item.readyDate, nextStatus: "harvesting" }
        : null;
    default:
      return null;
  }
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
  const tasks = plans
    .flatMap((plan) => plan.items.map((item) => nextTask(item, plan, today)))
    .filter((task): task is Task => task !== null)
    .filter((task) => daysBetween(today, task.date) >= -OVERDUE_WINDOW)
    .sort((a, b) => a.date.localeCompare(b.date) || a.item.cropName.localeCompare(b.item.cropName));

  const visible = tasks.filter((task) => daysBetween(today, task.date) <= LOOKAHEAD);
  const laterCount = tasks.length - visible.length;

  const groups: { title: string; tasks: Task[]; urgent?: boolean }[] = [
    { title: "Overdue", tasks: visible.filter((t) => t.date < today), urgent: true },
    { title: "Today", tasks: visible.filter((t) => t.date === today) },
    { title: "Tomorrow", tasks: visible.filter((t) => t.date === addDays(today, 1)) },
    { title: `Next ${LOOKAHEAD} days`, tasks: visible.filter((t) => t.date > addDays(today, 1)) },
  ].filter((group) => group.tasks.length > 0);

  const currentYear = Number(today.slice(0, 4));

  return (
    <section className="rounded-3xl border border-parchment bg-white p-6 shadow-sm">
      <div className="mb-5 flex items-center gap-2">
        <CalendarCheck className="h-5 w-5 text-sage" />
        <h2 className="font-serif text-2xl">What to do next</h2>
      </div>

      {groups.length === 0 ? (
        <p className="text-sm text-gray-500">
          Nothing to soak, sow or harvest in the next {LOOKAHEAD} days.
          {laterCount > 0 && ` ${laterCount} later task${laterCount === 1 ? "" : "s"} coming up.`}
        </p>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <div key={group.title}>
              <h3
                className={cn(
                  "mb-2 text-xs font-semibold uppercase tracking-[0.15em]",
                  group.urgent ? "text-red-600" : "text-sage"
                )}
              >
                {group.title}
              </h3>
              <ul className="divide-y divide-parchment rounded-2xl border border-parchment">
                {group.tasks.map((task) => (
                  <TaskRow
                    key={task.key}
                    task={task}
                    today={today}
                    currentYear={currentYear}
                    busy={busyItemId === task.item.id}
                    onAdvance={onAdvance}
                  />
                ))}
              </ul>
            </div>
          ))}
          {laterCount > 0 && (
            <p className="text-xs text-gray-400">
              + {laterCount} more task{laterCount === 1 ? "" : "s"} after the next {LOOKAHEAD} days.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function TaskRow({
  task,
  today,
  currentYear,
  busy,
  onAdvance,
}: {
  task: Task;
  today: string;
  currentYear: number;
  busy: boolean;
  onAdvance: (itemId: number, update: GrowItemUpdate) => void;
}) {
  // The day it was actually done: the planned day, or today if that's still ahead.
  const [doneOn, setDoneOn] = useState(task.date < today ? task.date : today);
  const info = KIND_INFO[task.kind];
  const Icon = info.icon;
  const seed = formatSeed(task.item.trays, task.item.seedGramsPerTray, task.item.seedTbspPerTray);
  const askDate = task.kind !== "harvest";

  const markDone = () => {
    const update: GrowItemUpdate = { status: task.nextStatus };
    // Done on another day than planned: move the sow date to match (soaking is the day before sowing).
    if (askDate && doneOn && doneOn !== task.date) {
      update.sowDate = task.kind === "soak" ? addDays(doneOn, 1) : doneOn;
    }
    onAdvance(task.item.id, update);
  };

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", info.tone)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {info.label} {task.item.trays} tray{task.item.trays === 1 ? "" : "s"} of {task.item.cropName}
        </p>
        <p className="text-xs text-gray-500">
          {formatDate(task.date, currentYear)} ({relativeDay(task.date, today)}) · for market{" "}
          {formatDate(task.plan.marketDate, currentYear)}
          {task.kind === "soak" && ` · soak ${task.item.soakHours} h`}
          {task.kind !== "harvest" && seed && ` · ${seed} seed`}
          {task.kind === "sow" && ` · ${describeWatering(task.item)}`}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {askDate && (
          <label className="flex items-center gap-1 text-xs text-gray-500">
            on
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
          className="rounded-full border border-sage/40 px-3 py-1.5 text-xs font-semibold text-leaf hover:bg-sage/10 disabled:opacity-50"
        >
          {info.done}
        </button>
      </div>
    </li>
  );
}
