"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AREAS,
  CATEGORIES,
  MONTH_SHORT,
  WEEKDAYS,
  categoryInfo,
  occurrencesInYear,
  weekMonth,
  weeksInYear,
  type ProgramTask,
} from "@/lib/schedule";
import {
  applyStarterAction,
  deleteProgramTaskAction,
  lockPlanAction,
  saveProgramTaskAction,
  setTaskWeeksAction,
} from "@/app/courses/[courseId]/schedules/actions";

// The annual program: a row per task, a column per week. Filled weeks are
// when the task is planned. Click a week to add or remove it; click a task's
// name to edit it.
export function ProgramGrid({
  courseId,
  year,
  tasks,
  canEdit,
  currentWeek,
  openMonths,
  lockedAt,
}: {
  courseId: string;
  year: number;
  tasks: ProgramTask[];
  canEdit: boolean;
  currentWeek: number | null;
  openMonths: number[] | null;
  lockedAt: string | null;
}) {
  const router = useRouter();
  const nWeeks = weeksInYear(year);
  const weeks = useMemo(
    () => Array.from({ length: nWeeks }, (_, i) => i + 1),
    [nWeeks],
  );
  const [local, setLocal] = useState<Record<string, number[]>>({});
  const [editId, setEditId] = useState<string | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // Server data replaces local edits once it arrives.
  useEffect(() => setLocal({}), [tasks]);

  const weeksOf = (t: ProgramTask) => local[t.id] ?? t.schedule.weeks;

  const toggle = (t: ProgramTask, w: number) => {
    if (!canEdit) return;
    const cur = weeksOf(t);
    const next = cur.includes(w)
      ? cur.filter((x) => x !== w)
      : [...cur, w].sort((a, b) => a - b);
    setLocal((l) => ({ ...l, [t.id]: next }));
    const old = timers.current.get(t.id);
    if (old) clearTimeout(old);
    timers.current.set(
      t.id,
      setTimeout(() => {
        setTaskWeeksAction(courseId, year, t.id, next)
          .then(() => router.refresh())
          .catch((e) => setMsg({ text: (e as Error).message, bad: true }));
      }, 600),
    );
  };

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg(null);
    try {
      const t = await fn();
      if (t) setMsg({ text: t });
      router.refresh();
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  // Month bands for the header.
  const months = useMemo(() => {
    const out: { m: number; span: number }[] = [];
    for (const w of weeks) {
      const m = weekMonth(year, w);
      if (out.length && out[out.length - 1].m === m) out[out.length - 1].span++;
      else out.push({ m, span: 1 });
    }
    return out;
  }, [weeks, year]);
  const closed = (w: number) =>
    !!openMonths?.length && !openMonths.includes(weekMonth(year, w));

  const editing =
    editId === "new" ? null : (tasks.find((t) => t.id === editId) ?? null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <YearNav year={year} />
        <span className="text-sm text-[var(--ink-3)]">
          {tasks.length} tasks ·{" "}
          {tasks
            .reduce(
              (s, t) =>
                s + occurrencesInYear({ ...t.schedule, weeks: weeksOf(t) }),
              0,
            )
            .toLocaleString()}{" "}
          planned jobs
          {lockedAt
            ? ` · Plan locked ${new Date(lockedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : ""}
        </span>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              className="btn"
              disabled={busy}
              onClick={() => setEditId("new")}
            >
              + Add task
            </button>
            {tasks.length > 0 && (
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await lockPlanAction(courseId, year);
                    return `Saved as the ${year} plan. Actual work will be compared to it.`;
                  })
                }
              >
                {lockedAt ? "Update the locked plan" : "Lock as the plan"}
              </button>
            )}
          </div>
        )}
      </div>

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--hair)] p-6 text-center">
          <p className="font-semibold">No program for {year} yet.</p>
          <p className="mt-1 text-sm text-[var(--ink-3)]">
            Start from Spectre&rsquo;s starter program (fitted to the
            course&rsquo;s season and grass), then adjust it.
          </p>
          {canEdit && (
            <button
              className="btn-pri mt-3"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const n = await applyStarterAction(courseId, year);
                  return `${n} tasks added. Click any week to change it, or a task's name to edit it.`;
                })
              }
            >
              {busy ? "Adding…" : "Use the starter program"}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--hair)]">
          <table className="program-grid">
            <thead>
              <tr>
                <th className="pg-name" rowSpan={2}>
                  Task
                </th>
                {months.map((m, i) => (
                  <th key={i} colSpan={m.span} className="pg-month">
                    {MONTH_SHORT[m.m - 1]}
                  </th>
                ))}
                <th className="pg-total" rowSpan={2}>
                  Jobs
                </th>
              </tr>
              <tr>
                {weeks.map((w) => (
                  <th
                    key={w}
                    className={`pg-week ${w === currentWeek ? "is-now" : ""}`}
                    title={`Week ${w}`}
                  >
                    {w % 2 ? w : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tasks.map((t) => {
                const c = categoryInfo(t.category);
                const ws = weeksOf(t);
                return (
                  <tr key={t.id} className={editId === t.id ? "is-sel" : ""}>
                    <th className="pg-name">
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 text-left"
                        onClick={() => setEditId(editId === t.id ? null : t.id)}
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ background: c.color }}
                        />
                        <span className="truncate">{t.name}</span>
                        {t.schedule.days.length > 0 &&
                          t.schedule.days.length < 7 && (
                            <span className="ml-auto shrink-0 text-[11px] text-[var(--ink-3)]">
                              {t.schedule.days
                                .map((d) => WEEKDAYS[d][0])
                                .join("")}
                            </span>
                          )}
                        {t.schedule.days.length === 7 && (
                          <span className="ml-auto shrink-0 text-[11px] text-[var(--ink-3)]">
                            Daily
                          </span>
                        )}
                      </button>
                    </th>
                    {weeks.map((w) => {
                      const on = ws.includes(w);
                      return (
                        <td
                          key={w}
                          className={`pg-cell ${closed(w) ? "is-closed" : ""} ${w === currentWeek ? "is-now" : ""}`}
                        >
                          <button
                            type="button"
                            aria-label={`${t.name}, week ${w}${on ? ", planned" : ""}`}
                            aria-pressed={on}
                            disabled={!canEdit}
                            onClick={() => toggle(t, w)}
                            style={on ? { background: c.color } : undefined}
                          />
                        </td>
                      );
                    })}
                    <td className="pg-total mono">
                      {occurrencesInYear({ ...t.schedule, weeks: ws })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {msg && (
        <p
          role={msg.bad ? "alert" : "status"}
          className={`text-sm ${msg.bad ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
        >
          {msg.text}
        </p>
      )}

      {editId && canEdit && (
        <TaskForm
          key={editId}
          task={editing}
          year={year}
          weeksAll={weeks.filter((w) => !closed(w))}
          busy={busy}
          onClose={() => setEditId(null)}
          onSave={(input) =>
            run(async () => {
              await saveProgramTaskAction(
                courseId,
                year,
                editing?.id ?? null,
                input,
              );
              setEditId(null);
              return editing ? "Saved." : `${input.name} added.`;
            })
          }
          onDelete={
            editing
              ? () =>
                  run(async () => {
                    await deleteProgramTaskAction(courseId, editing.id);
                    setEditId(null);
                    return "Task removed.";
                  })
              : undefined
          }
        />
      )}

      <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-3)]">
        {CATEGORIES.filter((c) => tasks.some((t) => t.category === c.key)).map(
          (c) => (
            <span key={c.key} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm"
                style={{ background: c.color }}
              />
              {c.label}
            </span>
          ),
        )}
        {openMonths?.length ? (
          <span className="flex items-center gap-1.5">
            <span className="pg-closed-key h-2.5 w-2.5 rounded-sm" />
            Course closed
          </span>
        ) : null}
      </div>
    </div>
  );
}

function YearNav({ year }: { year: number }) {
  const router = useRouter();
  const go = (y: number) => {
    const u = new URL(window.location.href);
    u.searchParams.set("year", String(y));
    router.push(u.pathname + u.search);
  };
  return (
    <div className="flex items-center gap-1">
      <button
        className="btn min-h-[30px] px-2"
        aria-label="Previous year"
        onClick={() => go(year - 1)}
      >
        ‹
      </button>
      <span className="mono min-w-[48px] text-center font-semibold">
        {year}
      </span>
      <button
        className="btn min-h-[30px] px-2"
        aria-label="Next year"
        onClick={() => go(year + 1)}
      >
        ›
      </button>
    </div>
  );
}

function TaskForm({
  task,
  year,
  weeksAll,
  busy,
  onSave,
  onClose,
  onDelete,
}: {
  task: ProgramTask | null;
  year: number;
  weeksAll: number[];
  busy: boolean;
  onSave: (t: {
    name: string;
    category: string;
    areas: string[];
    schedule: { weeks: number[]; days: number[] };
    notes: string | null;
  }) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(task?.name ?? "");
  const [category, setCategory] = useState<string>(task?.category ?? "mowing");
  const [areas, setAreas] = useState<string[]>(task?.areas ?? []);
  const [days, setDays] = useState<number[]>(task?.schedule.days ?? []);
  const [weeks, setWeeks] = useState<number[]>(task?.schedule.weeks ?? []);
  const [notes, setNotes] = useState(task?.notes ?? "");
  const flip = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
  const every = (n: number) => weeksAll.filter((_, i) => i % n === 0);

  return (
    <div className="rounded-xl border border-[var(--hair)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="lbl">{task ? "Edit task" : "New task"}</span>
        <button
          type="button"
          className="btn min-h-[30px] px-3 text-[13px]"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Task</span>
          <input
            className="field w-full"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Mow greens"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Type of work</span>
          <select
            className="field w-full"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="mt-3">
        <legend className="mb-1 text-sm text-[var(--ink-2)]">Where</legend>
        <div className="flex flex-wrap gap-1.5">
          {AREAS.map((a) => (
            <label key={a} className="month-chip relative">
              <input
                type="checkbox"
                checked={areas.includes(a)}
                onChange={() => setAreas(flip(areas, a))}
              />
              <span className="px-2.5">{a}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="mt-3">
        <legend className="mb-1 text-sm text-[var(--ink-2)]">
          Which days (leave blank for &ldquo;once that week, any day&rdquo;)
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d, i) => (
            <label key={d} className="month-chip relative">
              <input
                type="checkbox"
                checked={days.includes(i)}
                onChange={() => setDays(flip(days, i).sort())}
              />
              <span>{d}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-3">
        <span className="text-sm text-[var(--ink-2)]">
          Which weeks · <span className="mono">{weeks.length}</span> chosen
        </span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <button
            type="button"
            className="btn min-h-[30px] px-3 text-[13px]"
            onClick={() => setWeeks(weeksAll)}
          >
            Every open week
          </button>
          <button
            type="button"
            className="btn min-h-[30px] px-3 text-[13px]"
            onClick={() => setWeeks(every(2))}
          >
            Every 2 weeks
          </button>
          <button
            type="button"
            className="btn min-h-[30px] px-3 text-[13px]"
            onClick={() => setWeeks(every(4))}
          >
            Every 4 weeks
          </button>
          <button
            type="button"
            className="btn min-h-[30px] px-3 text-[13px]"
            onClick={() => setWeeks([])}
          >
            Clear
          </button>
        </div>
        <p className="mt-1 text-xs text-[var(--ink-3)]">
          You can also click single weeks in the grid. Weeks in {year} run
          Monday to Sunday.
        </p>
      </div>

      <label className="mt-3 grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Notes (optional)</span>
        <input
          className="field w-full"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className="btn-pri"
          disabled={busy}
          onClick={() =>
            onSave({
              name,
              category,
              areas,
              schedule: { weeks, days },
              notes: notes.trim() || null,
            })
          }
        >
          {busy ? "Saving…" : task ? "Save" : "Add task"}
        </button>
        {onDelete && (
          <button
            className="btn text-[var(--bad)]"
            disabled={busy}
            onClick={onDelete}
          >
            Remove task
          </button>
        )}
      </div>
    </div>
  );
}
