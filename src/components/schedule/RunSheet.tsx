"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SLOTS, categoryInfo, dayLabel } from "@/lib/schedule";
import { clock } from "@/lib/crew";
import { JobForm } from "./WeekPlan";
import {
  saveJobAction,
  assignAction,
  publishRunSheetAction,
  setMachineAction,
  unassignAction,
  setJobTimeAction,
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

  // Filters: who the jobs are for, when in the day, and how they stand.
  const [who, setWho] = useState("");
  const [when, setWhen] = useState<"all" | "am" | "pm" | "range">("all");
  const [from, setFrom] = useState("06:00");
  const [to, setTo] = useState("10:00");
  const [status, setStatus] = useState<"all" | "open" | "done" | "not_done">(
    "all",
  );
  const inHours = (j: PlanJob) => {
    if (j.startTime) return j.startTime >= from && j.startTime < to;
    // No start time: counts if its half of the day overlaps the hours.
    return j.slot === "am" ? from < "12:00" : to > "12:00";
  };
  const shown = jobs
    .filter((j) => !who || j.assignments.some((a) => a.personId === who))
    .filter((j) =>
      when === "all" ? true : when === "range" ? inHours(j) : j.slot === when,
    )
    .filter((j) => {
      if (status === "all") return true;
      const mine = who
        ? j.assignments.filter((a) => a.personId === who)
        : j.assignments;
      return status === "open"
        ? !mine.length || mine.some((a) => a.status === "open")
        : mine.some((a) => a.status === status);
    })
    .sort((a, b) => (a.startTime ?? "99").localeCompare(b.startTime ?? "99"));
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

      {jobs.length > 0 && (
        <div className="rs-filters">
          <label className="rs-filter">
            <span className="lbl">Who</span>
            <select
              className="rs-select"
              value={who}
              onChange={(e) => setWho(e.target.value)}
            >
              <option value="">Everyone</option>
              {people
                .filter((p) => jobsFor(p.personId).length)
                .map((p) => (
                  <option key={p.personId} value={p.personId}>
                    {p.name} ({jobsFor(p.personId).length})
                  </option>
                ))}
            </select>
          </label>
          <div className="rs-filter">
            <span className="lbl">When</span>
            <div className="seg">
              {(
                [
                  ["all", "All day"],
                  ["am", "Morning"],
                  ["pm", "Afternoon"],
                  ["range", "Hours"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={when === k ? "on" : ""}
                  onClick={() => setWhen(k)}
                >
                  {label}
                </button>
              ))}
            </div>
            {when === "range" && (
              <span className="flex items-center gap-1 text-[13px]">
                <input
                  type="time"
                  className="rs-select w-[110px]"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  aria-label="From"
                />
                to
                <input
                  type="time"
                  className="rs-select w-[110px]"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  aria-label="To"
                />
              </span>
            )}
          </div>
          <div className="rs-filter">
            <span className="lbl">Status</span>
            <div className="seg">
              {(
                [
                  ["all", "All"],
                  ["open", "Open"],
                  ["done", "Done"],
                  ["not_done", "Not done"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  className={status === k ? "on" : ""}
                  onClick={() => setStatus(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <span className="ml-auto text-[13px] text-[var(--ink-3)]">
            {shown.length === jobs.length
              ? `${jobs.length} jobs`
              : `${shown.length} of ${jobs.length} jobs`}
            {(who || when !== "all" || status !== "all") && (
              <button
                type="button"
                className="ml-2 text-[var(--accent)]"
                onClick={() => {
                  setWho("");
                  setWhen("all");
                  setStatus("all");
                }}
              >
                Clear
              </button>
            )}
          </span>
        </div>
      )}

      {jobs.length > 0 && (
        <div className="rs-crew">
          <span>
            <span className="mono">{available.length}</span> working ·{" "}
            <span className="mono">
              {available.reduce((s, p) => s + p.hours, 0)}
            </span>
            h
          </span>
          {idle.length > 0 && (
            <span className="text-[var(--warn)]">
              Not on a job: {idle.map((p) => p.name).join(", ")}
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
      )}

      {jobs.length === 0 ? (
        !adding && (
          <div className="rounded-xl border border-dashed border-[var(--hair)] p-6 text-center">
            <p className="font-semibold">No jobs on this day yet.</p>
            <p className="mt-1 text-sm text-[var(--ink-3)]">
              Add today&rsquo;s jobs here and assign the crew. No annual plan is
              needed to start; the work done here becomes next year&rsquo;s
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
      ) : (
        <div className="rs-table">
          <div className="rs-row rs-head">
            <span>Time</span>
            <span>Job</span>
            <span>Area</span>
            <span>Crew and machines</span>
            <span>Progress</span>
            <span>Notes</span>
          </div>
          {SLOTS.map((sl) => {
            const here = shown.filter((j) => j.slot === sl.key);
            if (!here.length) return null;
            const hl = here.flatMap((j) => j.assignments);
            return (
              <div key={sl.key} className="contents">
                <div className="rs-slot">
                  {sl.label}
                  <span>
                    {here.length} {here.length === 1 ? "job" : "jobs"} ·{" "}
                    {hl.filter((a) => a.status === "done").length} of{" "}
                    {hl.length} done
                  </span>
                </div>
                {here.map((j) => {
                  const doneN = j.assignments.filter(
                    (a) => a.status === "done",
                  ).length;
                  const miss = j.assignments.find(
                    (a) => a.status === "not_done",
                  );
                  return (
                    <div key={j.id} className="rs-row">
                      <span>
                        {canEdit ? (
                          <input
                            type="time"
                            className="rs-time"
                            defaultValue={j.startTime ?? ""}
                            disabled={busy}
                            aria-label={`${j.name} start time`}
                            onBlur={(e) =>
                              e.target.value !== (j.startTime ?? "") &&
                              run(() =>
                                setJobTimeAction(
                                  courseId,
                                  j.id,
                                  e.target.value || null,
                                ),
                              )
                            }
                          />
                        ) : (
                          <span className="mono text-[var(--ink-2)]">
                            {j.startTime ? clock(j.startTime) : "—"}
                          </span>
                        )}
                      </span>
                      <span className="rs-job">
                        <i
                          style={{
                            background: categoryInfo(j.category).color,
                          }}
                        />
                        <b title={j.name}>{j.name}</b>
                      </span>
                      <span className="rs-clip text-[var(--ink-2)]">
                        {j.areas.join(", ") || "—"}
                      </span>
                      <span className="rs-crewcell">
                        {j.assignments.map((a) => (
                          <span
                            key={a.id}
                            className={`rs-chip rs-${a.status} ${who && a.personId !== who ? "rs-dim" : ""}`}
                            title={
                              a.status === "not_done" && a.reason
                                ? `Not done: ${a.reason}`
                                : STATUS[a.status].label
                            }
                          >
                            <span className="rs-dot" />
                            {a.personName}
                            {canEdit ? (
                              <select
                                className="rs-mach"
                                value={a.equipmentId ?? ""}
                                disabled={busy}
                                aria-label={`Machine for ${a.personName}`}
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
                                <option value="">machine</option>
                                {usable.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.unit_no ? `${m.unit_no} · ` : ""}
                                    {m.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              a.equipmentName && (
                                <span className="text-[var(--ink-3)]">
                                  · {a.equipmentName}
                                </span>
                              )
                            )}
                            {a.hours != null && (
                              <span className="mono text-[var(--ink-3)]">
                                {a.hours}h
                              </span>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                className="rs-x"
                                aria-label={`Take ${a.personName} off ${j.name}`}
                                disabled={busy}
                                onClick={() =>
                                  run(() => unassignAction(courseId, a.id))
                                }
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                        {canEdit && (
                          <select
                            className="rs-add"
                            value=""
                            disabled={busy}
                            aria-label={`Assign someone to ${j.name}`}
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
                            <option value="">+ Assign</option>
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
                      </span>
                      <span
                        className={
                          miss
                            ? "text-[var(--bad)]"
                            : j.assignments.length &&
                                doneN === j.assignments.length
                              ? "text-[var(--ok)]"
                              : "text-[var(--ink-3)]"
                        }
                      >
                        {!j.assignments.length
                          ? "No one yet"
                          : miss
                            ? `Not done${miss.reason ? `: ${miss.reason}` : ""}`
                            : `${doneN} of ${j.assignments.length} done`}
                      </span>
                      <span
                        className="rs-clip text-[var(--ink-2)]"
                        title={j.notes ?? undefined}
                      >
                        {j.notes ?? ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {!shown.length && (
            <p className="px-2 py-4 text-sm text-[var(--ink-3)]">
              No jobs match these filters.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
