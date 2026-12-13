"use client";

import { useRouter } from "next/navigation";
import {
  MONTH_SHORT,
  addDays,
  categoryInfo,
  isoWeek,
  programJobsForWeek,
  weekKey,
  type ProgramTask,
} from "@/lib/schedule";

const LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// The month as a calendar: what the annual program puts on each day
// (routine daily work collapsed into a count), and days off.
export function MonthCalendar({
  year,
  month,
  tasks,
  plannedByDate,
  offByDate,
  today,
}: {
  year: number;
  month: number; // 1-12
  tasks: ProgramTask[]; // the program for this year and its neighbours
  plannedByDate: Record<string, number>; // jobs already in the weekly plan
  offByDate: Record<string, string[]>;
  today: string;
}) {
  const router = useRouter();
  const go = (params: Record<string, string>) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    router.push(u.pathname + u.search);
  };
  const monthKey = (y: number, m: number) =>
    `${y}-${String(m).padStart(2, "0")}`;
  const prev = month === 1 ? monthKey(year - 1, 12) : monthKey(year, month - 1);
  const next = month === 12 ? monthKey(year + 1, 1) : monthKey(year, month + 1);

  // Monday on or before the 1st, through the Sunday on or after the last day.
  const first = `${monthKey(year, month)}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = `${monthKey(year, month)}-${String(lastDay).padStart(2, "0")}`;
  const startShift = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const endShift = (7 - new Date(`${last}T12:00:00Z`).getUTCDay()) % 7;
  const start = addDays(first, -startShift);
  const total = startShift + lastDay + endShift;
  const days = Array.from({ length: total }, (_, i) => addDays(start, i));

  // Program jobs per day, from each week's own ISO year.
  const byDate = new Map<string, ProgramTask[]>();
  for (let i = 0; i < days.length; i += 7) {
    const w = isoWeek(new Date(`${days[i]}T12:00:00Z`));
    for (const j of programJobsForWeek(tasks, w.year, w.week)) {
      const l = byDate.get(j.date) ?? [];
      l.push(j.task);
      byDate.set(j.date, l);
    }
  }
  const routine = (t: ProgramTask) => t.schedule.days.length >= 5;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <button
          className="btn min-h-[30px] px-2"
          aria-label="Previous month"
          onClick={() => go({ month: prev, section: "month" })}
        >
          ‹
        </button>
        <span className="min-w-[150px] text-center font-semibold">
          {LONG[month - 1]} <span className="mono">{year}</span>
        </span>
        <button
          className="btn min-h-[30px] px-2"
          aria-label="Next month"
          onClick={() => go({ month: next, section: "month" })}
        >
          ›
        </button>
      </div>
      <div className="month-cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="mc-head">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const inMonth = d.slice(0, 7) === monthKey(year, month);
          const list = byDate.get(d) ?? [];
          const special = list.filter((t) => !routine(t));
          const nRoutine = list.length - special.length;
          const off = offByDate[d] ?? [];
          const planned = plannedByDate[d] ?? 0;
          return (
            <button
              key={d}
              type="button"
              className={`mc-day ${inMonth ? "" : "is-out"} ${d === today ? "is-today" : ""}`}
              onClick={() => {
                const w = isoWeek(new Date(`${d}T12:00:00Z`));
                go({ week: weekKey(w.year, w.week), section: "week" });
              }}
              title="Open this week's plan"
            >
              <span className="mc-num mono">
                {Number(d.slice(8))}
                {d.slice(8) === "01" &&
                  ` ${MONTH_SHORT[Number(d.slice(5, 7)) - 1]}`}
              </span>
              {special.slice(0, 4).map((t, i) => (
                <span key={`${t.id}-${i}`} className="mc-task">
                  <i style={{ background: categoryInfo(t.category).color }} />
                  {t.name}
                </span>
              ))}
              {special.length > 4 && (
                <span className="mc-more">+{special.length - 4} more</span>
              )}
              {nRoutine > 0 && (
                <span className="mc-more">{nRoutine} routine</span>
              )}
              {planned > 0 && (
                <span className="mc-more text-[var(--accent)]">
                  {planned} in the plan
                </span>
              )}
              {off.length > 0 && (
                <span className="mc-more text-[var(--warn)]">
                  {off.length} off
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
