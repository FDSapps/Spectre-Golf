"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  addTimeOffAction,
  deleteTimeOffAction,
} from "@/app/courses/[courseId]/schedules/actions";

export type TimeOff = {
  id: string;
  from: string;
  to: string;
  reason: string | null;
};

const fmt = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
export const timeOffLabel = (t: TimeOff) =>
  t.from === t.to ? fmt(t.from) : `${fmt(t.from)} – ${fmt(t.to)}`;

// A person's booked days off (vacation, sick, training...).
export function TimeOffEditor({
  courseId,
  personId,
  timeOff,
  canEdit,
}: {
  courseId: string;
  personId: string;
  timeOff: TimeOff[];
  canEdit: boolean;
}) {
  const router = useRouter();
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
    <div className="flex flex-col gap-2">
      {timeOff.length ? (
        timeOff.map((t) => (
          <div key={t.id} className="flex items-center gap-2 text-sm">
            <span className="mono">{timeOffLabel(t)}</span>
            {t.reason && (
              <span className="text-[var(--ink-3)]">{t.reason}</span>
            )}
            {canEdit && (
              <button
                className="ml-2 text-xs text-[var(--bad)]"
                disabled={busy}
                onClick={() =>
                  run(() => deleteTimeOffAction(courseId, t.id), "Removed.")
                }
              >
                Remove
              </button>
            )}
          </div>
        ))
      ) : (
        <p className="text-sm text-[var(--ink-3)]">No days off booked.</p>
      )}
      {canEdit && (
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
                await addTimeOffAction(courseId, personId, {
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
      )}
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
