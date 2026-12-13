"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { categoryInfo, type CompareRow } from "@/lib/schedule";
import { buildNextYearAction } from "@/app/courses/[courseId]/schedules/actions";

// Plan vs actual: how many times each task was planned so far this year
// against what the run sheets show was done, the hours spent, and why
// jobs weren't done. Like a budget's actual vs projected.
export function PlanActual({
  courseId,
  year,
  rows,
  lockedAt,
  throughLabel,
  canEdit,
  nextYearExists,
}: {
  courseId: string;
  year: number;
  rows: CompareRow[];
  lockedAt: string | null;
  throughLabel: string;
  canEdit: boolean;
  nextYearExists: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const sorted = [...rows].sort(
    (a, b) =>
      Number(b.planned > 0) - Number(a.planned > 0) ||
      b.plannedToDate - a.plannedToDate ||
      b.done - a.done,
  );
  const sum = (k: keyof CompareRow) =>
    rows.reduce((s, r) => s + Number(r[k]), 0);
  const hasActual = rows.some((r) => r.done + r.notDone + r.notMarked > 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-[var(--ink-3)]">
          {lockedAt
            ? `Measured against the plan locked ${new Date(lockedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : rows.some((r) => r.planned)
              ? "Measured against the current program (lock it to keep a fixed baseline)"
              : "No annual plan yet: this shows the work done from run sheets"}
          {` · through ${throughLabel}`}
        </span>
        {canEdit && (
          <button
            className="btn ml-auto"
            disabled={busy || nextYearExists}
            title={
              nextYearExists ? `${year + 1} already has a program` : undefined
            }
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              try {
                setMsg({ text: await buildNextYearAction(courseId, year) });
                router.refresh();
              } catch (e) {
                setMsg({ text: (e as Error).message, bad: true });
              } finally {
                setBusy(false);
              }
            }}
          >
            {nextYearExists
              ? `${year + 1} plan already started`
              : busy
                ? "Building…"
                : `Build the ${year + 1} suggested plan`}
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

      {!rows.length ? (
        <p className="rounded-xl border border-dashed border-[var(--hair)] p-6 text-center text-[var(--ink-2)]">
          Nothing to compare yet. Plans come from the annual program; actual
          work comes from run sheets the crew mark done.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--hair)]">
          <table className="w-full min-w-[720px] text-[13px]">
            <thead className="bg-[#f4f6f8] text-left text-[var(--ink-3)]">
              <tr>
                <th className="px-3 py-2 font-medium">Task</th>
                <th className="px-3 py-2 text-right font-medium">
                  Planned so far
                </th>
                <th className="px-3 py-2 text-right font-medium">Done</th>
                <th className="px-3 py-2 text-right font-medium">Difference</th>
                <th className="px-3 py-2 text-right font-medium">Not done</th>
                <th className="px-3 py-2 text-right font-medium">Not marked</th>
                <th className="px-3 py-2 text-right font-medium">Hours</th>
                <th className="px-3 py-2 font-medium">Why not done</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r) => {
                const diff = r.done - r.plannedToDate;
                return (
                  <tr key={r.key} className="border-t border-[var(--hair)]">
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2">
                        <i
                          className="inline-block h-2 w-2 rounded-sm"
                          style={{ background: categoryInfo(r.category).color }}
                        />
                        {r.name}
                        {r.planned === 0 && (
                          <span className="rounded bg-[var(--accent-wash)] px-1.5 text-[11px] text-[var(--accent)]">
                            not in plan
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="mono px-3 py-2 text-right">
                      {r.plannedToDate}
                    </td>
                    <td className="mono px-3 py-2 text-right">{r.done}</td>
                    <td
                      className={`mono px-3 py-2 text-right ${diff < 0 ? "text-[var(--bad)]" : diff > 0 ? "text-[var(--accent)]" : "text-[var(--ink-3)]"}`}
                    >
                      {diff > 0 ? `+${diff}` : diff}
                    </td>
                    <td className="mono px-3 py-2 text-right">
                      {r.notDone || ""}
                    </td>
                    <td className="mono px-3 py-2 text-right text-[var(--ink-3)]">
                      {r.notMarked || ""}
                    </td>
                    <td className="mono px-3 py-2 text-right">
                      {r.hours ? Math.round(r.hours * 10) / 10 : ""}
                    </td>
                    <td className="px-3 py-2 text-[var(--ink-2)]">
                      {r.reasons.join(", ")}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-[var(--hair-2)] font-semibold">
                <td className="px-3 py-2">Total</td>
                <td className="mono px-3 py-2 text-right">
                  {sum("plannedToDate")}
                </td>
                <td className="mono px-3 py-2 text-right">{sum("done")}</td>
                <td className="mono px-3 py-2 text-right">
                  {sum("done") - sum("plannedToDate") > 0 ? "+" : ""}
                  {sum("done") - sum("plannedToDate")}
                </td>
                <td className="mono px-3 py-2 text-right">{sum("notDone")}</td>
                <td className="mono px-3 py-2 text-right">
                  {sum("notMarked")}
                </td>
                <td className="mono px-3 py-2 text-right">
                  {Math.round(sum("hours") * 10) / 10}
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-[var(--ink-3)]">
        {hasActual
          ? "Done counts a job once when anyone on it marked it done. "
          : ""}
        The suggested plan for {year + 1} uses what was actually done in weeks
        that had run sheets, and this year&rsquo;s plan for the rest.
      </p>
    </div>
  );
}
