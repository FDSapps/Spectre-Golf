"use client";

import Link from "next/link";
import { useState } from "react";
import { clock, hoursOn, minutes, weekHours } from "@/lib/crew";
import type { CrewGroup, CrewPerson } from "@/lib/crew-data";

const DAYS = [
  { d: 1, label: "Mon" },
  { d: 2, label: "Tue" },
  { d: 3, label: "Wed" },
  { d: 4, label: "Thu" },
  { d: 5, label: "Fri" },
  { d: 6, label: "Sat" },
  { d: 0, label: "Sun" },
];
const short = (t: string) => clock(t).replace(":00", "").replace(" ", "");

// Everyone's standard week at a glance: a row per person, a column per day,
// and a bar for the hours they work with the times written under it.
export function CrewOverview({
  courseId,
  people,
  groups,
  dates,
  offOn,
}: {
  courseId: string;
  people: CrewPerson[];
  groups: CrewGroup[];
  dates: Record<number, string>; // weekday -> this week's date label
  offOn: Record<string, number[]>; // personId -> weekdays booked off this week
}) {
  const [tile, setTile] = useState("all");
  const shown =
    tile === "all" ? people : people.filter((p) => p.groupIds.includes(tile));

  // The bars share one time scale: earliest start to latest stop.
  const spans = people.flatMap((p) =>
    Object.values(p.template).map((h) => {
      const s = minutes(h!.start);
      let e = minutes(h!.end);
      if (e <= s) e += 24 * 60;
      return [s, e];
    }),
  );
  const lo = spans.length
    ? Math.floor(Math.min(...spans.map((x) => x[0])) / 60) * 60
    : 5 * 60;
  const hi = spans.length
    ? Math.ceil(Math.max(...spans.map((x) => x[1])) / 60) * 60
    : 17 * 60;
  const range = Math.max(hi - lo, 60);

  const dayTotals = DAYS.map(({ d }) => ({
    d,
    people: shown.filter(
      (p) => p.template[String(d)] && !offOn[p.personId]?.includes(d),
    ).length,
    hours: shown.reduce(
      (s, p) =>
        s + (offOn[p.personId]?.includes(d) ? 0 : hoursOn(p.template, d)),
      0,
    ),
  }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all", name: "Full crew" }, ...groups].map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={tile === g.id}
            onClick={() => setTile(g.id)}
            className={`rounded-full px-3 py-1 text-[13px] ${
              tile === g.id
                ? "bg-[var(--navy)] text-white"
                : "border border-[var(--hair-2)] text-[var(--ink-2)]"
            }`}
          >
            {g.name}{" "}
            <span className="mono opacity-75">
              {g.id === "all"
                ? people.length
                : people.filter((p) => p.groupIds.includes(g.id)).length}
            </span>
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--hair)] bg-[var(--panel)]">
        <table className="crew-grid">
          <thead>
            <tr>
              <th className="cg-name">Person</th>
              {DAYS.map(({ d, label }) => (
                <th key={d}>
                  {label}{" "}
                  <span className="mono font-normal text-[var(--ink-3)]">
                    {dates[d]}
                  </span>
                </th>
              ))}
              <th className="cg-total">Week</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.personId}>
                <th className="cg-name">
                  <Link
                    href={`/courses/${courseId}/people/${p.personId}?section=week`}
                    className="font-semibold hover:underline"
                  >
                    {p.name}
                  </Link>
                  <span className="block text-[11.5px] font-normal text-[var(--ink-3)]">
                    {p.roleLabel}
                  </span>
                </th>
                {DAYS.map(({ d }) => {
                  const h = p.template[String(d)];
                  const off = offOn[p.personId]?.includes(d);
                  if (!h)
                    return (
                      <td key={d} className="cg-cell">
                        <span className="cg-none" />
                      </td>
                    );
                  const s = minutes(h.start);
                  let e = minutes(h.end);
                  if (e <= s) e += 24 * 60;
                  return (
                    <td key={d} className="cg-cell">
                      <div className="cg-track">
                        <div
                          className={`cg-bar ${off ? "is-off" : ""}`}
                          style={{
                            left: `${((s - lo) / range) * 100}%`,
                            width: `${((e - s) / range) * 100}%`,
                          }}
                          title={`${clock(h.start)} – ${clock(h.end)}`}
                        />
                      </div>
                      <span
                        className={`cg-time mono ${off ? "text-[var(--warn)]" : ""}`}
                      >
                        {off ? "Off" : `${short(h.start)}–${short(h.end)}`}
                      </span>
                    </td>
                  );
                })}
                <td className="cg-total mono">{weekHours(p.template)}h</td>
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td
                  colSpan={9}
                  className="px-3 py-6 text-center text-[var(--ink-3)]"
                >
                  No one here yet.
                </td>
              </tr>
            )}
          </tbody>
          {shown.length > 0 && (
            <tfoot>
              <tr>
                <th className="cg-name">On shift</th>
                {dayTotals.map((t) => (
                  <td key={t.d} className="mono">
                    {t.people} · {t.hours}h
                  </td>
                ))}
                <td className="cg-total mono">
                  {dayTotals.reduce((s, t) => s + t.hours, 0)}h
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-xs text-[var(--ink-3)]">
        Bars show each person&rsquo;s standard hours on a shared{" "}
        {clock(`${String(Math.floor(lo / 60) % 24).padStart(2, "0")}:00`)} –{" "}
        {clock(`${String(Math.floor(hi / 60) % 24).padStart(2, "0")}:00`)}{" "}
        scale. &ldquo;Off&rdquo; marks days off booked this week. Click a name
        to change their week.
      </p>
    </div>
  );
}
