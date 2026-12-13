"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  clock,
  hoursOn,
  weekHours,
  type DayHours,
  type WeekTemplate,
} from "@/lib/crew";
import { saveWeekTemplateAction } from "@/app/courses/[courseId]/people/actions";

const DAYS = [
  { d: 1, label: "Mon" },
  { d: 2, label: "Tue" },
  { d: 3, label: "Wed" },
  { d: 4, label: "Thu" },
  { d: 5, label: "Fri" },
  { d: 6, label: "Sat" },
  { d: 0, label: "Sun" },
];
const DEFAULT: DayHours = { start: "06:00", end: "14:30" };

// A person's standard week: click the days they work, then set the usual
// start and stop time for each. Run sheets use it to know who's available.
export function WeekTemplateEditor({
  courseId,
  personId,
  template,
  canEdit,
}: {
  courseId: string;
  personId: string;
  template: WeekTemplate;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [t, setT] = useState<WeekTemplate>(template);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const changed = JSON.stringify(t) !== JSON.stringify(template);

  const lastHours = (): DayHours => {
    const on = DAYS.map((x) => t[String(x.d)]).filter(Boolean) as DayHours[];
    return on[on.length - 1] ?? DEFAULT;
  };
  const toggle = (d: number) => {
    if (!canEdit) return;
    setMsg(null);
    setT((cur) => {
      const next = { ...cur };
      if (next[String(d)]) delete next[String(d)];
      else next[String(d)] = { ...lastHours() };
      return next;
    });
  };
  const set = (d: number, k: keyof DayHours, v: string) =>
    setT((cur) => ({ ...cur, [String(d)]: { ...cur[String(d)]!, [k]: v } }));
  const copyToAll = (d: number) =>
    setT((cur) => {
      const h = cur[String(d)]!;
      const next: WeekTemplate = {};
      for (const k of Object.keys(cur)) next[k] = { ...h };
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-7 gap-1.5">
        {DAYS.map(({ d, label }) => {
          const on = !!t[String(d)];
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              disabled={!canEdit}
              onClick={() => toggle(d)}
              className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border text-sm ${
                on
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--hair)] text-[var(--ink-3)]"
              }`}
            >
              <span className="font-semibold">{label}</span>
              <span className="mono text-[11px] opacity-90">
                {on ? `${hoursOn(t, d)}h` : "off"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col divide-y divide-[var(--hair)] rounded-xl border border-[var(--hair)]">
        {DAYS.filter(({ d }) => t[String(d)]).map(({ d, label }) => {
          const h = t[String(d)]!;
          return (
            <div
              key={d}
              className="flex flex-wrap items-center gap-3 px-3 py-2"
            >
              <span className="w-10 font-semibold">{label}</span>
              {canEdit ? (
                <>
                  <label className="flex items-center gap-1.5 text-sm">
                    <span className="text-[var(--ink-3)]">Start</span>
                    <input
                      type="time"
                      className="field min-h-[34px] w-[150px] py-0"
                      value={h.start}
                      onChange={(e) => set(d, "start", e.target.value)}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-sm">
                    <span className="text-[var(--ink-3)]">Stop</span>
                    <input
                      type="time"
                      className="field min-h-[34px] w-[150px] py-0"
                      value={h.end}
                      onChange={(e) => set(d, "end", e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <span className="text-sm">
                  {clock(h.start)} – {clock(h.end)}
                </span>
              )}
              <span className="mono text-sm text-[var(--ink-3)]">
                {hoursOn(t, d)}h
              </span>
              {canEdit && Object.keys(t).length > 1 && (
                <button
                  type="button"
                  className="ml-auto text-xs text-[var(--accent)] hover:underline"
                  onClick={() => copyToAll(d)}
                >
                  Use these hours every day
                </button>
              )}
            </div>
          );
        })}
        {!Object.keys(t).length && (
          <p className="px-3 py-3 text-sm text-[var(--ink-3)]">
            No work days yet. Click the days this person works.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-[var(--ink-2)]">
          <span className="mono">{weekHours(t)}</span> hours a week
        </span>
        {canEdit && (
          <button
            className="btn-pri ml-auto"
            disabled={busy || !changed}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              try {
                await saveWeekTemplateAction(courseId, personId, t);
                setMsg({ text: "Saved. Run sheets use these hours." });
                router.refresh();
              } catch (e) {
                setMsg({ text: (e as Error).message, bad: true });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Save week"}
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
    </div>
  );
}
