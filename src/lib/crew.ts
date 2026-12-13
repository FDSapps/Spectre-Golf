// Crew: each person's weekly work template, skills and crew groups.

// Keyed by weekday ("0" = Sunday .. "6" = Saturday); a missing day is a day off.
export type DayHours = { start: string; end: string };
export type WeekTemplate = Partial<Record<string, DayHours>>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const minutes = (t: string) =>
  Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function cleanTemplate(raw: unknown): WeekTemplate {
  const out: WeekTemplate = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const d = Number(k);
    const h = v as Partial<DayHours> | null;
    if (!Number.isInteger(d) || d < 0 || d > 6 || !h) continue;
    const start = String(h.start ?? "").slice(0, 5);
    const end = String(h.end ?? "").slice(0, 5);
    if (TIME.test(start) && TIME.test(end)) out[String(d)] = { start, end };
  }
  return out;
}

// Hours worked on a weekday (an overnight shift wraps past midnight).
export function hoursOn(t: WeekTemplate, weekday: number): number {
  const h = t[String(weekday)];
  if (!h) return 0;
  let m = minutes(h.end) - minutes(h.start);
  if (m <= 0) m += 24 * 60;
  return Math.round((m / 60) * 4) / 4;
}

export const workDays = (t: WeekTemplate) =>
  Object.keys(t)
    .map(Number)
    .sort((a, b) => a - b);

export const weekHours = (t: WeekTemplate) =>
  workDays(t).reduce((s, d) => s + hoursOn(t, d), 0);

// "6:00 am" style, for people reading it.
export function clock(t: string): string {
  const h = Number(t.slice(0, 2));
  const m = t.slice(3, 5);
  return `${h % 12 || 12}:${m} ${h < 12 ? "am" : "pm"}`;
}

// e.g. "Mon–Fri 6:00 am–2:30 pm · 40h/week"
export function templateSummary(t: WeekTemplate): string {
  const days = workDays(t);
  if (!days.length) return "No work days set";
  const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const sameHours = days.every(
    (d) =>
      t[String(d)]!.start === t[String(days[0])]!.start &&
      t[String(d)]!.end === t[String(days[0])]!.end,
  );
  const run =
    days.length > 2 && days.every((d, i) => i === 0 || d === days[i - 1] + 1)
      ? `${NAMES[days[0]]}–${NAMES[days[days.length - 1]]}`
      : days.map((d) => NAMES[d]).join(", ");
  const hrs = sameHours
    ? ` ${clock(t[String(days[0])]!.start)}–${clock(t[String(days[0])]!.end)}`
    : " (hours vary)";
  return `${run}${hrs} · ${weekHours(t)}h/week`;
}

// Common golf maintenance skills, offered as suggestions. Courses can add
// their own.
export const SKILL_SUGGESTIONS = [
  "Greens mowing",
  "Tee and approach mowing",
  "Fairway mowing",
  "Rough mowing",
  "Bunker raking",
  "Cup changing",
  "Spraying (licensed applicator)",
  "Fertilizing",
  "Irrigation repair",
  "Hand watering",
  "Topdressing",
  "Aerification",
  "Equipment mechanic",
  "Reel grinding",
  "Landscaping",
  "Crew lead",
] as const;
