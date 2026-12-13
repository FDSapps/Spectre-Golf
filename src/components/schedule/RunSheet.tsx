"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SLOTS, categoryInfo, dayLabel } from "@/lib/schedule";
import { JobForm } from "./WeekPlan";
import {
  saveJobAction,
  assignAction,
  publishRunSheetAction,
  setMachineAction,
  unassignAction,
} from "@/app/courses/[courseId]/schedules/actions";
import type { DayCrew, PlanJob } from "./types";
import type { Machine } from "./EquipmentList";

const STATUS = {
  open: { label: "Not marked", cls: "text-[var(--ink-3)]" },
  done: { label: "Done", cls: "text-[var(--ok)]" },
  not_done: { label: "Not done", cls: "text-[var(--bad)]" },
} as const;

// The daily run sheet: for each job, who does it and with which machine.
// The superintendent publishes it to the crew through Crew Chat.
export function RunSheet({
  courseId,
  date,
  jobs,
  crew,
  machines,
  publishedAt,
  canEdit,
  today,
  nav,
}: {
  courseId: string;
  date: string;
  jobs: PlanJob[];
  crew: DayCrew;
  machines: Machine[];
  publishedAt: string | null;
  canEdit: boolean;
  today: string;
  nav: { prev: string; next: string };
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [adding, setAdding] = useState(false);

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
  const go = (d: string) => {
    const u = new URL(window.location.href);
    u.searchParams.set("day", d);
    u.searchParams.set("section", "day");
    router.push(u.pathname + u.search);
  };
  const weekOf = () => {
    const u = new URL(window.location.href);
    u.searchParams.delete("week");
    u.searchParams.set("section", "week");
    router.push(u.pathname + u.search);
  };

  const usable = machines.filter((m) => m.status === "active");
  const lines = jobs.flatMap((j) => j.assignments);
  const jobsFor = (personId: string) =>
    jobs.filter((j) => j.assignments.some((a) => a.personId === personId));
  const people = [...crew.people].sort(
    (a, b) =>
      Number(b.working && !b.off) - Number(a.working && !a.off) ||
      a.name.localeCompare(b.name),
  );
  const available = people.filter((p) => p.working && !p.off);
  const idle = available.filter((p) => !jobsFor(p.personId).length);
  const done = lines.filter((a) => a.status === "done").length;
  const notDone = lines.filter((a) => a.status === "not_done").length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            className="btn min-h-[30px] px-2"
            aria-label="Previous day"
            onClick={() => go(nav.prev)}
          >
            ‹
          </button>
          <span className="min-w-[150px] text-center font-semibold">
            {dayLabel(date, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </span>
          <button
            className="btn min-h-[30px] px-2"
            aria-label="Next day"
            onClick={() => go(nav.next)}
          >
            ›
          </button>
          {date !== today && (
            <button
              className="btn min-h-[30px] px-3 text-[13px]"
              onClick={() => go(today)}
            >
              Today
            </button>
          )}
        </div>
        <span className="text-sm text-[var(--ink-3)]">
          {publishedAt
            ? `Published ${new Date(publishedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
            : "Not published yet"}
          {lines.length > 0 &&
            ` · ${done} done${notDone ? ` · ${notDone} not done` : ""} of ${lines.length}`}
        </span>
        {canEdit && (
          <button
            className={`btn ${jobs.length ? "" : "ml-auto"}`}
            disabled={busy}
            onClick={() => setAdding(!adding)}
          >
            + Add job
          </button>
        )}
        {canEdit && jobs.length > 0 && (
          <button
            className="btn-pri ml-auto"
            disabled={busy || !lines.length}
            title={
              lines.length ? undefined : "Assign people to jobs to publish"
            }
            onClick={() => run(() => publishRunSheetAction(courseId, date))}
          >
            {busy
              ? "Working…"
              : publishedAt
                ? "Publish changes"
                : "Publish to the crew"}
          </button>
        )}
      </div>

      {msg && (
        <p
          className={`text-sm ${msg.bad ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
        >
          {msg.text}
        </p>
      )}

      {adding && (
        <JobForm
          job={null}
          at={{ date, slot: "am" }}
          dates={[date]}
          busy={busy}
          onClose={() => setAdding(false)}
          onSave={(j) =>
            run(async () => {
              await saveJobAction(courseId, null, j);
              setAdding(false);
            })
          }
        />
      )}

      {jobs.length === 0
        ? !adding && (
            <div className="rounded-xl border border-dashed border-[var(--hair)] p-6 text-center">
              <p className="font-semibold">No jobs on this day yet.</p>
              <p className="mt-1 text-sm text-[var(--ink-3)]">
                Add today&rsquo;s jobs here and assign the crew. No annual plan
                is needed to start; the work done here becomes next year&rsquo;s
                suggested plan.
              </p>
              {canEdit && (
                <div className="mt-3 flex justify-center gap-2">
                  <button className="btn-pri" onClick={() => setAdding(true)}>
                    + Add a job
                  </button>
                  <button className="btn" onClick={weekOf}>
                    Open the weekly plan
                  </button>
                </div>
              )}
            </div>
          )
        : SLOTS.map((s) => {
            const here = jobs.filter((j) => j.slot === s.key);
            if (!here.length) return null;
            return (
              <section key={s.key} className="flex flex-col gap-2">
                <h3 className="lbl">{s.label}</h3>
                {here.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-xl border border-[var(--hair)] border-l-4 p-3"
                    style={{ borderLeftColor: categoryInfo(j.category).color }}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="font-semibold">{j.name}</span>
                      {j.areas.length > 0 && (
                        <span className="text-sm text-[var(--ink-3)]">
                          {j.areas.join(", ")}
                        </span>
                      )}
                    </div>
                    {j.notes && (
                      <p className="mt-1 text-sm text-[var(--ink-2)]">
                        {j.notes}
                      </p>
                    )}
                    <div className="mt-2 flex flex-col gap-1.5">
                      {j.assignments.map((a) => (
                        <div
                          key={a.id}
                          className="flex flex-wrap items-center gap-2 text-sm"
                        >
                          <span className="min-w-[140px] font-medium">
                            {a.personName}
                          </span>
                          {canEdit ? (
                            <select
                              className="field min-h-[32px] py-0 text-[13px]"
                              value={a.equipmentId ?? ""}
                              disabled={busy}
                              onChange={(e) =>
                                run(() =>
                                  setMachineAction(
                                    courseId,
                                    a.id,
                                    e.target.value || null,
                                  ),
                                )
                              }
                            >
                              <option value="">No machine</option>
                              {usable.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.unit_no ? `${m.unit_no} · ` : ""}
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-[var(--ink-3)]">
                              {a.equipmentName ?? "No machine"}
                            </span>
                          )}
                          <span className={STATUS[a.status].cls}>
                            {STATUS[a.status].label}
                            {a.status === "not_done" && a.reason
                              ? `: ${a.reason}`
                              : ""}
                            {a.hours != null && (
                              <span className="mono text-[var(--ink-3)]">
                                {" "}
                                · {a.hours}h
                              </span>
                            )}
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              className="ml-auto text-[var(--ink-3)] hover:text-[var(--bad)]"
                              aria-label={`Take ${a.personName} off ${j.name}`}
                              disabled={busy}
                              onClick={() =>
                                run(() => unassignAction(courseId, a.id))
                              }
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                      {canEdit && (
                        <select
                          className="field min-h-[32px] max-w-[260px] py-0 text-[13px]"
                          value=""
                          disabled={busy}
                          onChange={(e) =>
                            e.target.value &&
                            run(() =>
                              assignAction(
                                courseId,
                                j.id,
                                e.target.value,
                                null,
                              ),
                            )
                          }
                        >
                          <option value="">+ Assign someone</option>
                          {people
                            .filter(
                              (p) =>
                                !j.assignments.some(
                                  (a) => a.personId === p.personId,
                                ),
                            )
                            .map((p) => (
                              <option key={p.personId} value={p.personId}>
                                {p.name}
                                {p.off
                                  ? " (off)"
                                  : !p.working
                                    ? " (not a work day)"
                                    : jobsFor(p.personId).length
                                      ? ` (${jobsFor(p.personId).length} job${jobsFor(p.personId).length > 1 ? "s" : ""})`
                                      : ""}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            );
          })}

      <section className="rounded-xl border border-[var(--hair)] p-3">
        <h3 className="lbl mb-2">Crew this day</h3>
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            <span className="mono">{available.length}</span> working ·{" "}
            <span className="mono">
              {available.reduce((s, p) => s + p.hours, 0)}
            </span>
            h
          </span>
          {idle.length > 0 && (
            <span className="text-[var(--warn)]">
              Not on a job yet: {idle.map((p) => p.name).join(", ")}
            </span>
          )}
          {people.some((p) => p.off) && (
            <span className="text-[var(--ink-3)]">
              Off:{" "}
              {people
                .filter((p) => p.off)
                .map((p) => p.name)
                .join(", ")}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
