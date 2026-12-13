// Schedule: shared names and date helpers, and the starter program.
// The annual program is a projection (like a budget): which weeks each task
// should happen in, and on which days. It holds no hours; the crew log the
// hours they actually spend on each task day by day.

export const CATEGORIES = [
  { key: "mowing", label: "Mowing", color: "#5cbf5c" },
  { key: "cultural", label: "Cultural", color: "#a0764a" },
  { key: "fertility", label: "Fertility", color: "#38a9e8" },
  { key: "chemical", label: "Plant protection", color: "#7c5cff" },
  { key: "bunkers", label: "Bunkers", color: "#f2c94c" },
  { key: "irrigation", label: "Irrigation", color: "#2fb6b0" },
  { key: "setup", label: "Course setup", color: "#f08a5d" },
  { key: "equipment", label: "Equipment", color: "#8a8178" },
  { key: "project", label: "Projects", color: "#e5484d" },
  { key: "other", label: "Other", color: "#9aa3ad" },
] as const;
export type Category = (typeof CATEGORIES)[number]["key"];
export const categoryInfo = (k: string) =>
  CATEGORIES.find((c) => c.key === k) ?? CATEGORIES[CATEGORIES.length - 1];

export const AREAS = [
  "Greens",
  "Tees",
  "Approaches",
  "Fairways",
  "Rough",
  "Bunkers",
  "Surrounds",
  "Whole course",
] as const;

export const WEEKDAYS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

export const EQUIPMENT_KINDS = [
  { key: "greens_mower", label: "Greens mower" },
  { key: "tee_mower", label: "Tee / approach mower" },
  { key: "fairway_mower", label: "Fairway mower" },
  { key: "rough_mower", label: "Rough mower" },
  { key: "roller", label: "Greens roller" },
  { key: "bunker_rake", label: "Bunker rake" },
  { key: "sprayer", label: "Sprayer" },
  { key: "spreader", label: "Spreader" },
  { key: "topdresser", label: "Topdresser" },
  { key: "aerator", label: "Aerator" },
  { key: "verticutter", label: "Verticutter" },
  { key: "blower", label: "Blower" },
  { key: "utility", label: "Utility vehicle" },
  { key: "other", label: "Other" },
] as const;
export const equipmentKindLabel = (k: string) =>
  EQUIPMENT_KINDS.find((e) => e.key === k)?.label ?? "Other";

export type ProgramSchedule = { weeks: number[]; days: number[] };
export type ProgramTask = {
  id: string;
  year: number;
  name: string;
  category: Category;
  areas: string[];
  schedule: ProgramSchedule;
  notes: string | null;
  sort: number;
};

// ---- ISO weeks (Monday-start; week 1 holds the year's first Thursday) ----

const DAY = 86_400_000;

export function weeksInYear(year: number): number {
  const dec28 = new Date(Date.UTC(year, 11, 28));
  return isoWeek(dec28).week;
}

export function isoWeek(d: Date): { year: number; week: number } {
  const t = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return { year: y, week };
}

// The Monday of an ISO week, as a UTC date.
export function weekStart(year: number, week: number): Date {
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const day = jan4.getUTCDay() || 7;
  return new Date(jan4.getTime() + (1 - day + (week - 1) * 7) * DAY);
}

// The month (1-12) a week belongs to: the month of its Thursday.
export function weekMonth(year: number, week: number): number {
  return new Date(weekStart(year, week).getTime() + 3 * DAY).getUTCMonth() + 1;
}

export const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// Planned occurrences of a task in one week: one per chosen day, or one
// "any day" occurrence when no days are chosen.
export function occurrencesInWeek(s: ProgramSchedule, week: number): number {
  if (!s.weeks.includes(week)) return 0;
  return s.days.length || 1;
}
export function occurrencesInYear(s: ProgramSchedule): number {
  return s.weeks.length * (s.days.length || 1);
}

export function cleanSchedule(raw: unknown, year: number): ProgramSchedule {
  const s = (raw ?? {}) as Partial<ProgramSchedule>;
  const max = weeksInYear(year);
  const nums = (a: unknown, lo: number, hi: number) =>
    Array.isArray(a)
      ? [
          ...new Set(
            a
              .map(Number)
              .filter((n) => Number.isInteger(n) && n >= lo && n <= hi),
          ),
        ].sort((x, y) => x - y)
      : [];
  return { weeks: nums(s.weeks, 1, max), days: nums(s.days, 0, 6) };
}

// ---- Starter program ----

const WARM = /bermuda|zoysia|paspalum|st\.? ?augustine|kikuyu|centipede/i;

export type Climate = "warm" | "cool";
export function climateFor(turfTypes: string[]): Climate {
  return turfTypes.some((t) => WARM.test(t)) ? "warm" : "cool";
}

type Template = {
  name: string;
  category: Category;
  areas: string[];
  // Which weeks: every open week, growing-season weeks, or certain months.
  when:
    | {
        season: "open" | "growing" | "disease";
        every?: number;
        offset?: number;
      }
    | { months: Record<Climate, number[]> };
  days?: number[];
  notes?: string;
};

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const TEMPLATES: Template[] = [
  {
    name: "Mow greens",
    category: "mowing",
    areas: ["Greens"],
    when: { season: "open" },
    days: EVERY_DAY,
  },
  {
    name: "Change cups",
    category: "setup",
    areas: ["Greens"],
    when: { season: "open" },
    days: EVERY_DAY,
  },
  {
    name: "Rake bunkers",
    category: "bunkers",
    areas: ["Bunkers"],
    when: { season: "open" },
    days: EVERY_DAY,
  },
  {
    name: "Roll greens",
    category: "mowing",
    areas: ["Greens"],
    when: { season: "open" },
    days: [2, 4, 6],
  },
  {
    name: "Mow tees and approaches",
    category: "mowing",
    areas: ["Tees", "Approaches"],
    when: { season: "open" },
    days: [2, 4, 6],
  },
  {
    name: "Mow fairways",
    category: "mowing",
    areas: ["Fairways"],
    when: { season: "open" },
    days: [1, 3, 5],
  },
  {
    name: "Mow rough",
    category: "mowing",
    areas: ["Rough"],
    when: { season: "open" },
    days: [1, 4],
  },
  {
    name: "Fill divots",
    category: "cultural",
    areas: ["Tees", "Fairways"],
    when: { season: "open" },
    days: [1, 4],
  },
  {
    name: "Edge bunkers",
    category: "bunkers",
    areas: ["Bunkers"],
    when: { season: "open", every: 4 },
  },
  {
    name: "Irrigation system check",
    category: "irrigation",
    areas: ["Whole course"],
    when: { season: "open", every: 2 },
    days: [1],
  },
  {
    name: "Grind and set reels",
    category: "equipment",
    areas: [],
    when: { season: "open", every: 6 },
  },
  {
    name: "Light topdress greens",
    category: "cultural",
    areas: ["Greens"],
    when: { season: "growing", every: 2 },
  },
  {
    name: "Verticut greens",
    category: "cultural",
    areas: ["Greens"],
    when: { season: "growing", every: 4, offset: 1 },
  },
  {
    name: "Foliar feed greens",
    category: "fertility",
    areas: ["Greens"],
    when: { season: "growing", every: 2, offset: 1 },
  },
  {
    name: "Granular fertilizer",
    category: "fertility",
    areas: ["Tees", "Fairways", "Rough"],
    when: { season: "growing", every: 4 },
    notes: "Products and rates are set by the superintendent.",
  },
  {
    name: "Preventive fungicide, greens",
    category: "chemical",
    areas: ["Greens"],
    when: { season: "disease", every: 3 },
    notes: "Products and rates are set by the superintendent.",
  },
  {
    name: "Pre-emergent herbicide",
    category: "chemical",
    areas: ["Whole course"],
    when: { months: { warm: [2, 9], cool: [3, 9] } },
    notes: "Products and rates are set by the superintendent.",
  },
  {
    name: "Core aerify greens",
    category: "cultural",
    areas: ["Greens"],
    when: { months: { warm: [6, 8], cool: [4, 9] } },
  },
  {
    name: "Aerify fairways",
    category: "cultural",
    areas: ["Fairways"],
    when: { months: { warm: [6], cool: [9] } },
  },
];

const GROWING: Record<Climate, number[]> = {
  warm: [4, 5, 6, 7, 8, 9, 10],
  cool: [3, 4, 5, 6, 9, 10, 11],
};
const DISEASE: Record<Climate, number[]> = {
  warm: [6, 7, 8, 9],
  cool: [5, 6, 7, 8],
};

// The starter program for a year: tasks placed in the weeks the course is
// open, using the season it keeps (open months) and its climate.
export function starterProgram(
  year: number,
  openMonths: number[] | null,
  climate: Climate,
): Omit<ProgramTask, "id">[] {
  const open = openMonths?.length
    ? openMonths
    : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const all = Array.from({ length: weeksInYear(year) }, (_, i) => i + 1);
  const inMonths = (months: number[]) =>
    all.filter(
      (w) =>
        months.includes(weekMonth(year, w)) &&
        open.includes(weekMonth(year, w)),
    );
  return TEMPLATES.map((t, i) => {
    let weeks: number[];
    if ("months" in t.when) {
      // The first week of each of those months.
      weeks = t.when.months[climate].flatMap((m) => inMonths([m]).slice(0, 1));
    } else {
      const base =
        t.when.season === "open"
          ? inMonths(open)
          : inMonths(
              t.when.season === "growing" ? GROWING[climate] : DISEASE[climate],
            );
      const every = t.when.every ?? 1;
      const offset = t.when.offset ?? 0;
      weeks = base.filter((_, idx) => idx % every === offset % every);
    }
    return {
      year,
      name: t.name,
      category: t.category,
      areas: t.areas,
      schedule: { weeks, days: t.days ?? [] },
      notes: t.notes ?? null,
      sort: i,
    };
  }).filter((t) => t.schedule.weeks.length);
}

// ---- Weekly plan and run sheets ----

export type Slot = "am" | "pm";
export const SLOTS: { key: Slot; label: string }[] = [
  { key: "am", label: "Morning" },
  { key: "pm", label: "Afternoon" },
];

// A date as YYYY-MM-DD (UTC, so it never shifts by time zone).
export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const weekdayOf = (date: string) =>
  new Date(`${date}T12:00:00Z`).getUTCDay();
export const addDays = (date: string, n: number) =>
  ymd(new Date(Date.parse(`${date}T12:00:00Z`) + n * DAY));
export const dayLabel = (date: string, opts?: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...(opts ?? { weekday: "short", month: "short", day: "numeric" }),
  });

// Monday..Sunday of an ISO week.
export function weekDates(year: number, week: number): string[] {
  const mon = ymd(weekStart(year, week));
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

// "2027-W05" <-> {year, week}.
export const weekKey = (year: number, week: number) =>
  `${year}-W${String(week).padStart(2, "0")}`;
export function parseWeekKey(s: string | undefined) {
  const m = /^(\d{4})-W(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > weeksInYear(year)) return null;
  return { year, week };
}
export function shiftWeek(year: number, week: number, by: number) {
  const d = new Date(weekStart(year, week).getTime() + by * 7 * DAY);
  return isoWeek(d);
}

// Jobs before play (mowing, cups, bunkers) go in the morning by default;
// the rest in the afternoon. The superintendent can move any of them.
export function defaultSlot(category: string): Slot {
  return ["mowing", "setup", "bunkers"].includes(category) ? "am" : "pm";
}

// The jobs the annual program puts in one week: one per chosen day, or on
// the week's first working day when the task has no days set.
export function programJobsForWeek(
  tasks: ProgramTask[],
  year: number,
  week: number,
  firstWorkDay = 1,
): { date: string; slot: Slot; task: ProgramTask }[] {
  const dates = weekDates(year, week);
  const byWeekday = new Map(dates.map((d) => [weekdayOf(d), d]));
  return tasks
    .filter((t) => t.year === year && t.schedule.weeks.includes(week))
    .flatMap((t) =>
      (t.schedule.days.length ? t.schedule.days : [firstWorkDay]).map((wd) => ({
        date: byWeekday.get(wd)!,
        slot: defaultSlot(t.category),
        task: t,
      })),
    );
}

export type Availability = {
  personId: string;
  name: string;
  working: boolean; // a normal work day for them
  off: boolean; // booked off
  hours: number;
};

// ---- Plan vs actual, and next year's suggested plan ----

export type PlanTask = Pick<
  ProgramTask,
  "id" | "name" | "category" | "areas" | "schedule"
> & { notes?: string | null };

// One job that was on a run sheet, with how it went.
export type ActualJob = {
  date: string;
  name: string;
  category: string;
  areas: string[];
  programTaskId: string | null;
  done: boolean; // someone marked it done
  notDone: boolean; // marked not done (and no one marked it done)
  hours: number;
  reasons: string[];
};

export type CompareRow = {
  key: string;
  name: string;
  category: string;
  planned: number; // for the whole year
  plannedToDate: number;
  done: number;
  notDone: number;
  notMarked: number;
  hours: number;
  reasons: string[];
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

// Which plan task a job belongs to: its program task, else a task with the
// same name, else its own (unplanned) group.
function matcher(plan: PlanTask[]) {
  const byId = new Map(plan.map((t) => [t.id, t]));
  const byName = new Map(plan.map((t) => [norm(t.name), t]));
  return (j: ActualJob) =>
    (j.programTaskId && byId.get(j.programTaskId)) ||
    byName.get(norm(j.name)) ||
    null;
}

export function comparePlan(
  plan: PlanTask[],
  jobs: ActualJob[],
  uptoWeek: number,
): CompareRow[] {
  const match = matcher(plan);
  const rows = new Map<string, CompareRow>();
  for (const t of plan) {
    rows.set(t.id, {
      key: t.id,
      name: t.name,
      category: t.category,
      planned: occurrencesInYear(t.schedule),
      plannedToDate:
        t.schedule.weeks.filter((w) => w <= uptoWeek).length *
        (t.schedule.days.length || 1),
      done: 0,
      notDone: 0,
      notMarked: 0,
      hours: 0,
      reasons: [],
    });
  }
  for (const j of jobs) {
    const t = match(j);
    const key = t ? t.id : `name:${norm(j.name)}`;
    const r =
      rows.get(key) ??
      ({
        key,
        name: j.name,
        category: j.category,
        planned: 0,
        plannedToDate: 0,
        done: 0,
        notDone: 0,
        notMarked: 0,
        hours: 0,
        reasons: [],
      } as CompareRow);
    if (j.done) r.done++;
    else if (j.notDone) r.notDone++;
    else r.notMarked++;
    r.hours += j.hours;
    for (const why of j.reasons)
      if (r.reasons.length < 6 && !r.reasons.includes(why)) r.reasons.push(why);
    rows.set(key, r);
  }
  return [...rows.values()];
}

// Next year's suggested plan, from this year's actual work. Weeks that had
// run sheets use what was actually done; weeks without any keep the plan.
export function suggestNextYear(
  plan: PlanTask[],
  jobs: ActualJob[],
  year: number,
): Omit<ProgramTask, "id">[] {
  const next = year + 1;
  const maxNext = weeksInYear(next);
  const weekOf = (d: string) => isoWeek(new Date(`${d}T12:00:00Z`));
  const inYear = jobs.filter((j) => weekOf(j.date).year === year);
  const covered = new Set(inYear.map((j) => weekOf(j.date).week));
  const match = matcher(plan);

  type Group = { task: PlanTask | null; jobs: ActualJob[] };
  const groups = new Map<string, Group>();
  for (const t of plan) groups.set(t.id, { task: t, jobs: [] });
  for (const j of inYear) {
    // Jobs marked not done didn't happen; unmarked ones count as done.
    if (j.notDone) continue;
    const t = match(j);
    const key = t ? t.id : `name:${norm(j.name)}`;
    const g = groups.get(key) ?? { task: null, jobs: [] };
    g.jobs.push(j);
    groups.set(key, g);
  }

  const out: Omit<ProgramTask, "id">[] = [];
  let sort = 0;
  for (const g of groups.values()) {
    const actualWeeks = new Set(g.jobs.map((j) => weekOf(j.date).week));
    const planned = (g.task?.schedule.weeks ?? []).filter(
      (w) => !covered.has(w),
    );
    const weeks = [...new Set([...actualWeeks, ...planned])]
      .map((w) => Math.min(w, maxNext))
      .sort((a, b) => a - b);
    if (!weeks.length) continue;

    let days: number[];
    if (g.jobs.length && actualWeeks.size) {
      const perWeek = g.jobs.length / actualWeeks.size;
      const count = new Map<number, number>();
      for (const j of g.jobs)
        count.set(weekdayOf(j.date), (count.get(weekdayOf(j.date)) ?? 0) + 1);
      days =
        perWeek >= 1.5
          ? [...count.entries()]
              .filter(([, n]) => n >= actualWeeks.size / 2)
              .map(([d]) => d)
              .sort((a, b) => a - b)
          : [];
    } else days = g.task?.schedule.days ?? [];

    const first = g.jobs[0];
    out.push({
      year: next,
      name: g.task?.name ?? first.name,
      category: (g.task?.category ?? first.category) as Category,
      areas: g.task?.areas ?? first.areas,
      schedule: { weeks: [...new Set(weeks)], days },
      notes: g.task?.notes ?? null,
      sort: sort++,
    });
  }
  return out;
}
