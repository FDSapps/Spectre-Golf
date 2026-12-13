"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { categoryInfo } from "@/lib/schedule";
import { markLineAction } from "@/app/courses/[courseId]/schedules/actions";
import type { MyDayCopy } from "./myday-i18n";

export type MyLine = {
  id: string;
  slot: "am" | "pm";
  job: string;
  category: string;
  areas: string[];
  notes: string | null;
  machine: string | null;
  status: "open" | "done" | "not_done";
  reason: string | null;
  hours: number | null;
};

// A crew member's jobs for today, on their phone: mark each done or not
// done (with why) and log the hours spent on it.
export function MyDay({
  courseId,
  lines,
  t,
}: {
  courseId: string;
  lines: MyLine[];
  t: MyDayCopy;
}) {
  const total = lines.reduce((s, l) => s + (l.hours ?? 0), 0);
  return (
    <div className="flex flex-col gap-3">
      {(["am", "pm"] as const).map((slot) => {
        const here = lines.filter((l) => l.slot === slot);
        if (!here.length) return null;
        return (
          <section key={slot} className="flex flex-col gap-2">
            <h2 className="lbl">{slot === "am" ? t.morning : t.afternoon}</h2>
            {here.map((l) => (
              <Line key={l.id} courseId={courseId} line={l} t={t} />
            ))}
          </section>
        );
      })}
      <p className="text-sm text-[var(--ink-3)]">
        {t.hoursTotal}: <span className="mono">{total}</span>
      </p>
    </div>
  );
}

function Line({
  courseId,
  line,
  t,
}: {
  courseId: string;
  line: MyLine;
  t: MyDayCopy;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(line.status);
  const [reason, setReason] = useState(line.reason ?? "");
  const [hours, setHours] = useState(
    line.hours == null ? "" : String(line.hours),
  );
  const [editing, setEditing] = useState(line.status === "open");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async (s: typeof status) => {
    setBusy(true);
    setErr(null);
    try {
      await markLineAction(courseId, line.id, {
        status: s,
        reason,
        hours: hours === "" ? null : Number(hours),
      });
      setEditing(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tone =
    line.status === "done"
      ? "border-[var(--ok)]"
      : line.status === "not_done"
        ? "border-[var(--bad)]"
        : "border-[var(--hair)]";

  return (
    <div
      className={`rounded-xl border bg-[var(--panel)] p-3 ${tone}`}
      style={{ borderLeft: `4px solid ${categoryInfo(line.category).color}` }}
    >
      <div className="text-[16px] font-semibold">{line.job}</div>
      {line.areas.length > 0 && (
        <div className="text-sm text-[var(--ink-3)]">
          {line.areas.join(", ")}
        </div>
      )}
      {line.machine && (
        <div className="mt-1 text-sm">
          {t.machine}: <span className="font-medium">{line.machine}</span>
        </div>
      )}
      {line.notes && (
        <p className="mt-1 text-sm text-[var(--ink-2)]">{line.notes}</p>
      )}

      {editing ? (
        <div className="mt-3 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-[var(--ink-2)]">{t.hours}</span>
            <input
              className="field mono w-24"
              type="number"
              inputMode="decimal"
              min={0}
              max={24}
              step={0.25}
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          {status === "not_done" && (
            <label className="grid gap-1 text-sm">
              <span className="text-[var(--ink-2)]">{t.why}</span>
              <input
                className="field w-full"
                value={reason}
                placeholder={t.whyHint}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
            </label>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              className="btn-pri min-h-[48px]"
              disabled={busy}
              onClick={() => {
                setStatus("done");
                save("done");
              }}
            >
              ✓ {t.done}
            </button>
            {status === "not_done" ? (
              <button
                className="btn min-h-[48px] text-[var(--bad)]"
                disabled={busy || !reason.trim()}
                onClick={() => save("not_done")}
              >
                {t.save}
              </button>
            ) : (
              <button
                className="btn min-h-[48px]"
                disabled={busy}
                onClick={() => setStatus("not_done")}
              >
                ✕ {t.notDone}
              </button>
            )}
          </div>
          {err && <p className="text-sm text-[var(--bad)]">{err}</p>}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3 text-sm">
          <span
            className={
              line.status === "done"
                ? "font-semibold text-[var(--ok)]"
                : "font-semibold text-[var(--bad)]"
            }
          >
            {line.status === "done" ? `✓ ${t.done}` : `✕ ${t.notDone}`}
          </span>
          {line.status === "not_done" && line.reason && (
            <span className="text-[var(--ink-2)]">{line.reason}</span>
          )}
          {line.hours != null && (
            <span className="mono text-[var(--ink-3)]">{line.hours}h</span>
          )}
          <button
            className="btn ml-auto min-h-[36px] px-3 text-[13px]"
            onClick={() => {
              setStatus(line.status);
              setEditing(true);
            }}
          >
            {t.undo}
          </button>
        </div>
      )}
    </div>
  );
}
