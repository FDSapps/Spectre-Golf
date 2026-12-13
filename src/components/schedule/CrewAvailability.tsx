"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { WEEKDAYS } from "@/lib/schedule";
import {
  addTimeOffAction,
  deleteTimeOffAction,
  saveWorkPatternAction,
} from "@/app/courses/[courseId]/schedules/actions";

export type CrewMember = {
  personId: string;
  name: string;
  role: string;
  workDays: number[];
  hours: number;
  start: string;
  timeOff: { id: string; from: string; to: string; reason: string | null }[];
};

const fmt = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

// Each person's normal days and hours, and their days off. The weekly plan
// and run sheets use this to know who is available.
export function CrewAvailability({
  courseId,
  crew,
  canEdit,
}: {
  courseId: string;
  crew: CrewMember[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!crew.length)
    return (
      <p className="text-sm text-[var(--ink-3)]">
        No one has been added to this course yet.
      </p>
    );
  return (
    <div className="flex flex-col divide-y divide-[var(--hair)] rounded-xl border border-[var(--hair)]">
      {crew.map((m) => (
        <div key={m.personId} className="flex flex-col gap-2 p-3">
          <button
            type="button"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left"
            onClick={() => setOpenId(openId === m.personId ? null : m.personId)}
          >
            <span className="min-w-[160px] font-semibold">{m.name}</span>
            <span className="text-xs text-[var(--ink-3)]">{m.role}</span>
            <span className="mono text-xs">
              {WEEKDAYS.map((d, i) => (
                <span
                  key={d}
                  className={
                    m.workDays.includes(i)
                      ? "text-[var(--ink)]"
                      : "text-[var(--ink-3)] opacity-40"
                  }
                >
                  {d[0]}
                </span>
              ))}
            </span>
            <span className="mono text-xs text-[var(--ink-2)]">
              {m.hours}h · from {m.start}
            </span>
            {m.timeOff.length > 0 && (
              <span className="text-xs text-[var(--warn,#b7791f)]">
                Off:{" "}
                {m.timeOff
                  .map((t) =>
                    t.from === t.to
                      ? fmt(t.from)
                      : `${fmt(t.from)}–${fmt(t.to)}`,
                  )
                  .join(", ")}
              </span>
            )}
          </button>
          {openId === m.personId && canEdit && (
            <MemberEditor courseId={courseId} m={m} />
          )}
        </div>
      ))}
    </div>
  );
}

function MemberEditor({ courseId, m }: { courseId: string; m: CrewMember }) {
  const router = useRouter();
  const [days, setDays] = useState(m.workDays);
  const [hours, setHours] = useState(String(m.hours));
  const [start, setStart] = useState(m.start);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ text: ok });
      router.refresh();
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-[var(--soft)] p-3">
      <div className="flex flex-wrap items-end gap-3">
        <fieldset>
          <legend className="mb-1 text-sm text-[var(--ink-2)]">Works on</legend>
          <div className="flex gap-1">
            {WEEKDAYS.map((d, i) => (
              <label key={d} className="month-chip relative">
                <input
                  type="checkbox"
                  checked={days.includes(i)}
                  onChange={() =>
                    setDays(
                      days.includes(i)
                        ? days.filter((x) => x !== i)
                        : [...days, i].sort(),
                    )
                  }
                />
                <span>{d}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Hours a day</span>
          <input
            className="field w-[90px]"
            inputMode="decimal"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Starts at</span>
          <input
            className="field w-[120px]"
            type="time"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <button
          className="btn-pri"
          disabled={busy}
          onClick={() =>
            run(
              () =>
                saveWorkPatternAction(courseId, m.personId, {
                  days,
                  hours: Number(hours),
                  start,
                }),
              "Saved.",
            )
          }
        >
          Save
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-[var(--ink-2)]">Days off</span>
        {m.timeOff.map((t) => (
          <div key={t.id} className="flex items-center gap-2 text-sm">
            <span className="mono">
              {t.from === t.to ? fmt(t.from) : `${fmt(t.from)} – ${fmt(t.to)}`}
            </span>
            {t.reason && (
              <span className="text-[var(--ink-3)]">{t.reason}</span>
            )}
            <button
              className="ml-2 text-xs text-[var(--bad)]"
              disabled={busy}
              onClick={() =>
                run(() => deleteTimeOffAction(courseId, t.id), "Removed.")
              }
            >
              Remove
            </button>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1">
            <span className="text-xs text-[var(--ink-3)]">First day</span>
            <input
              className="field"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-[var(--ink-3)]">Last day</span>
            <input
              className="field"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            <span className="text-xs text-[var(--ink-3)]">
              Reason (optional)
            </span>
            <input
              className="field w-[160px]"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Vacation"
            />
          </label>
          <button
            className="btn"
            disabled={busy || !from}
            onClick={() =>
              run(async () => {
                await addTimeOffAction(courseId, m.personId, {
                  from,
                  to: to || from,
                  reason,
                });
                setFrom("");
                setTo("");
                setReason("");
              }, "Days off added.")
            }
          >
            Add days off
          </button>
        </div>
      </div>
      {msg && (
        <p
          role={msg.bad ? "alert" : "status"}
          className={`text-sm ${msg.bad ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
