"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AREAS,
  CATEGORIES,
  SLOTS,
  categoryInfo,
  dayLabel,
  type Slot,
} from "@/lib/schedule";
import {
  deleteJobAction,
  fillWeekAction,
  saveJobAction,
} from "@/app/courses/[courseId]/schedules/actions";
import type { DayCrew, PlanJob } from "./types";

// The weekly plan: each day split into morning and afternoon, with the
// jobs in each and how many people (and hours) are available that day.
export function WeekPlan({
  courseId,
  week,
  dates,
  jobs,
  crew,
  canEdit,
  today,
  programCount,
  nav,
}: {
  courseId: string;
  week: { year: number; week: number };
  dates: string[];
  jobs: PlanJob[];
  crew: DayCrew[];
  canEdit: boolean;
  today: string;
  programCount: number;
  nav: { prev: string; next: string; now: string };
}) {
  const router = useRouter();
  const [editId, setEditId] = useState<string | null>(null);
  const [newAt, setNewAt] = useState<{ date: string; slot: Slot } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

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
  const go = (q: string) => {
    const u = new URL(window.location.href);
    u.searchParams.set("week", q);
    u.searchParams.set("section", "week");
    router.push(u.pathname + u.search);
  };
  const openDay = (d: string) => {
    const u = new URL(window.location.href);
    u.searchParams.set("day", d);
    u.searchParams.set("section", "day");
    router.push(u.pathname + u.search);
  };

  const editing = jobs.find((j) => j.id === editId) ?? null;
  const fromProgram = jobs.filter((j) => j.fromProgram).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            className="btn min-h-[30px] px-2"
            aria-label="Previous week"
            onClick={() => go(nav.prev)}
          >
            ‹
          </button>
          <span className="min-w-[150px] text-center font-semibold">
            Week <span className="mono">{week.week}</span> ·{" "}
            {dayLabel(dates[0], { month: "short", day: "numeric" })}–
            {dayLabel(dates[6], { month: "short", day: "numeric" })}
          </span>
          <button
            className="btn min-h-[30px] px-2"
            aria-label="Next week"
            onClick={() => go(nav.next)}
          >
            ›
          </button>
          {!dates.includes(today) && (
            <button
              className="btn min-h-[30px] px-3 text-[13px]"
              onClick={() => go(nav.now)}
            >
              This week
            </button>
          )}
        </div>
        <span className="text-sm text-[var(--ink-3)]">
          <span className="mono">{jobs.length}</span> jobs
          {programCount > 0 &&
            ` · ${Math.min(fromProgram, programCount)} of ${programCount} from the annual program`}
        </span>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            {programCount > fromProgram && (
              <button
                className="btn-pri"
                disabled={busy}
                onClick={() =>
                  run(() => fillWeekAction(courseId, week.year, week.week))
                }
              >
                {busy ? "Adding…" : "Fill from the annual program"}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--hair)]">
        <table className="week-plan">
          <thead>
            <tr>
              <th className="wp-side" />
              {dates.map((d) => (
                <th key={d} className={d === today ? "is-today" : ""}>
                  <button
                    type="button"
                    onClick={() => openDay(d)}
                    className="w-full text-left hover:underline"
                    title="Open this day's run sheet"
                  >
                    {dayLabel(d, { weekday: "short" })}{" "}
                    <span className="mono">
                      {dayLabel(d, { day: "numeric" })}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="wp-crew">
              <th className="wp-side">Crew</th>
              {dates.map((d) => {
                const day = crew.find((c) => c.date === d);
                const on = day?.people.filter((p) => p.working && !p.off) ?? [];
                const off = day?.people.filter((p) => p.working && p.off) ?? [];
                const hours = on.reduce((s, p) => s + p.hours, 0);
                return (
                  <td key={d} className={d === today ? "is-today" : ""}>
                    <span className="mono">{on.length}</span>{" "}
                    {on.length === 1 ? "person" : "people"} ·{" "}
                    <span className="mono">{hours}</span>h
                    {off.length > 0 && (
                      <span
                        className="block text-[var(--warn)]"
                        title={off.map((p) => p.name).join(", ")}
                      >
                        {off.length} off
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
            {SLOTS.map((s) => (
              <tr key={s.key}>
                <th className="wp-side">{s.label}</th>
                {dates.map((d) => {
                  const here = jobs.filter(
                    (j) => j.date === d && j.slot === s.key,
                  );
                  return (
                    <td key={d} className={d === today ? "is-today" : ""}>
                      <div className="flex flex-col gap-1">
                        {here.map((j) => (
                          <button
                            key={j.id}
                            type="button"
                            className={`wp-job ${editId === j.id ? "is-sel" : ""}`}
                            style={{
                              borderLeftColor: categoryInfo(j.category).color,
                            }}
                            onClick={() =>
                              canEdit &&
                              (setNewAt(null),
                              setEditId(editId === j.id ? null : j.id))
                            }
                          >
                            <span className="block truncate">{j.name}</span>
                            {j.assignments.length > 0 && (
                              <span className="block text-[11px] text-[var(--ink-3)]">
                                {j.assignments
                                  .map((a) => a.personName.split(" ")[0])
                                  .join(", ")}
                              </span>
                            )}
                          </button>
                        ))}
                        {canEdit && (
                          <button
                            type="button"
                            className="wp-add"
                            aria-label={`Add a job ${s.label.toLowerCase()} ${dayLabel(d)}`}
                            onClick={() => {
                              setEditId(null);
                              setNewAt({ date: d, slot: s.key });
                            }}
                          >
                            +
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {msg && (
        <p
          className={`text-sm ${msg.bad ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
        >
          {msg.text}
        </p>
      )}

      {(editing || newAt) && (
        <JobForm
          key={editing?.id ?? `${newAt?.date}-${newAt?.slot}`}
          job={editing}
          at={newAt}
          dates={dates}
          busy={busy}
          onClose={() => {
            setEditId(null);
            setNewAt(null);
          }}
          onSave={(j) =>
            run(async () => {
              await saveJobAction(courseId, editing?.id ?? null, j);
              setEditId(null);
              setNewAt(null);
            })
          }
          onDelete={
            editing
              ? () =>
                  run(async () => {
                    await deleteJobAction(courseId, editing.id);
                    setEditId(null);
                  })
              : undefined
          }
        />
      )}

      <p className="text-xs text-[var(--ink-3)]">
        Click a day to open its run sheet and assign people and machines. Crew
        hours are the hours each person normally works; the time spent on each
        job is logged by the crew.
      </p>
    </div>
  );
}

export function JobForm({
  job,
  at,
  dates,
  busy,
  onSave,
  onClose,
  onDelete,
}: {
  job: PlanJob | null;
  at: { date: string; slot: Slot } | null;
  dates: string[];
  busy: boolean;
  onSave: (j: {
    date: string;
    slot: Slot;
    name: string;
    category: string;
    areas: string[];
    notes: string | null;
  }) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(job?.name ?? "");
  const [category, setCategory] = useState(job?.category ?? "mowing");
  const [areas, setAreas] = useState<string[]>(job?.areas ?? []);
  const [date, setDate] = useState(job?.date ?? at?.date ?? dates[0]);
  const [slot, setSlot] = useState<Slot>(job?.slot ?? at?.slot ?? "am");
  const [notes, setNotes] = useState(job?.notes ?? "");
  const flip = (a: string) =>
    setAreas((l) => (l.includes(a) ? l.filter((x) => x !== a) : [...l, a]));

  return (
    <div className="rounded-xl border border-[var(--hair)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="lbl">{job ? "Edit job" : "New job"}</span>
        <button
          type="button"
          className="btn min-h-[30px] px-3 text-[13px]"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 lg:col-span-2">
          <span className="text-sm text-[var(--ink-2)]">Job</span>
          <input
            className="field w-full"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Hand-water hot spots"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Day</span>
          <select
            className="field w-full"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          >
            {dates.map((d) => (
              <option key={d} value={d}>
                {dayLabel(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">When</span>
          <select
            className="field w-full"
            value={slot}
            onChange={(e) => setSlot(e.target.value as Slot)}
          >
            {SLOTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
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
        <label className="grid gap-1 sm:col-span-1 lg:col-span-3">
          <span className="text-sm text-[var(--ink-2)]">
            Notes for the crew
          </span>
          <input
            className="field w-full"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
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
                onChange={() => flip(a)}
              />
              <span className="px-2.5">{a}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="btn-pri"
          disabled={busy}
          onClick={() =>
            onSave({ date, slot, name, category, areas, notes: notes || null })
          }
        >
          {busy ? "Saving…" : job ? "Save" : "Add job"}
        </button>
        {onDelete && (
          <button
            className="btn ml-auto text-[var(--bad)]"
            disabled={busy}
            onClick={onDelete}
          >
            Remove job
          </button>
        )}
      </div>
    </div>
  );
}
