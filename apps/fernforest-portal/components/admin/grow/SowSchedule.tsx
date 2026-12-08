"use client";

import type { GrowPlan, GrowPlanItem, GrowStatus } from "@fernforest/shared-types";
import { CalendarCheck, Droplets, Scissors, Sprout } from "lucide-react";
import { addDays, daysBetween, describeWatering, formatDate, formatSeed, relativeDay } from "@/lib/grow";
import { cn } from "@/lib/utils";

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
  harvest: { label: "Harvest", done: "Mark harvested", icon: Scissors, tone: "bg-gold/15 text-bark" },
};

/** Tasks older than this many days are dropped from the list (still in their plan). */
const OVERDUE_WINDOW = 14;
/** How far ahead the list looks. */
const LOOKAHEAD = 14;

/** The next job for a plan line, based on its status. Soaking happens the day before sowing. */
function nextTask(item: GrowPlanItem, plan: GrowPlan): Task | null {
  const base = { item, plan };
  switch (item.status) {
    case "planned":
      return item.soakHours > 0
        ? { ...base, key: `${item.id}-soak`, kind: "soak", date: addDays(item.sowDate, -1), nextStatus: "soaked" }
        : { ...base, key: `${item.id}-sow`, kind: "sow", date: item.sowDate, nextStatus: "sown" };
    case "soaked":
      return { ...base, key: `${item.id}-sow`, kind: "sow", date: item.sowDate, nextStatus: "sown" };
    case "sown":
      return { ...base, key: `${item.id}-harvest`, kind: "harvest", date: plan.marketDate, nextStatus: "harvested" };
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
  onAdvance: (itemId: number, status: GrowStatus) => void;
  busyItemId: number | null;
}) {
  const tasks = plans
    .flatMap((plan) => plan.items.map((item) => nextTask(item, plan)))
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
                {group.tasks.map((task) => {
                  const info = KIND_INFO[task.kind];
                  const Icon = info.icon;
                  const seed = formatSeed(task.item.trays, task.item.seedGramsPerTray, task.item.seedTbspPerTray);
                  return (
                    <li key={task.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", info.tone)}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">
                          {info.label} {task.item.trays} tray{task.item.trays === 1 ? "" : "s"} of{" "}
                          {task.item.cropName}
                        </p>
                        <p className="text-xs text-gray-500">
                          {formatDate(task.date, currentYear)} ({relativeDay(task.date, today)}) · for market{" "}
                          {formatDate(task.plan.marketDate, currentYear)}
                          {task.kind === "soak" && ` · soak ${task.item.soakHours} h`}
                          {task.kind !== "harvest" && seed && ` · ${seed} seed`}
                          {task.kind === "sow" && ` · ${describeWatering(task.item)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyItemId === task.item.id}
                        onClick={() => onAdvance(task.item.id, task.nextStatus)}
                        className="rounded-full border border-sage/40 px-3 py-1.5 text-xs font-semibold text-leaf hover:bg-sage/10 disabled:opacity-50"
                      >
                        {info.done}
                      </button>
                    </li>
                  );
                })}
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
