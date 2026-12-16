import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { feetInches } from "@/lib/deacon";

// Reading Deacon's green tests back out of Spectre: the Deacon summary page
// and the Intelligence cards.

export type Kind = "soil" | "roll" | "drop" | "clipping_yield";
export const KINDS: { key: Kind; label: string }[] = [
  { key: "soil", label: "Soil tests" },
  { key: "roll", label: "Roll tests" },
  { key: "drop", label: "Drop tests" },
  { key: "clipping_yield", label: "Clipping yields" },
];
export const kindLabel = (k: string) =>
  ({ soil: "Soil", roll: "Roll", drop: "Drop", clipping_yield: "Clipping yield" })[k] ?? k;

export type TestRow = {
  id: string;
  kind: Kind;
  surface_name: string | null;
  hole: number | null;
  tested_at: string;
  reading_count: number;
  device_serial: string | null;
  moisture_pct: number | null;
  temperature_f: number | null;
  salinity_ds_m: number | null;
  green_speed_in: number | null;
  smoothness: number | null;
  trueness: number | null;
  firmness: number | null;
  clipping_yield: number | null;
  clipping_yield_unit: string | null;
};
export const TEST_COLS =
  "id, kind, surface_name, hole, tested_at, reading_count, device_serial, moisture_pct, temperature_f, salinity_ds_m, green_speed_in, smoothness, trueness, firmness, clipping_yield, clipping_yield_unit";

export type ReadingRow = {
  test_id: string;
  seq: number;
  measured_at: string | null;
  latitude: number | null;
  longitude: number | null;
  moisture_pct: number | null;
  temperature_f: number | null;
  salinity_ds_m: number | null;
  epsilon: number | null;
  green_speed_in: number | null;
  smoothness: number | null;
  trueness: number | null;
  firmness: number | null;
};
export const READING_COLS =
  "test_id, seq, measured_at, latitude, longitude, moisture_pct, temperature_f, salinity_ds_m, epsilon, green_speed_in, smoothness, trueness, firmness";

export type Filters = { kind: Kind | null; green: string | null; from: string; to: string };

// Supabase returns at most 1,000 rows a request, so page through.
async function pages<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

// A day in the course's time zone -> the UTC instant it starts.
function dayStart(day: string, tz: string): string {
  const guess = new Date(`${day}T00:00:00Z`);
  const local = new Date(guess.toLocaleString("en-US", { timeZone: tz }));
  return new Date(guess.getTime() + (guess.getTime() - local.getTime())).toISOString();
}
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const localDay = (iso: string, tz: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: tz });

export async function loadTests(
  db: SupabaseClient,
  courseId: string,
  f: Partial<Filters>,
  tz: string,
): Promise<TestRow[]> {
  return pages<TestRow>((a, b) => {
    let q = db.from("green_tests").select(TEST_COLS).eq("course_id", courseId);
    if (f.kind) q = q.eq("kind", f.kind);
    if (f.green) q = q.eq("surface_name", f.green);
    if (f.from) q = q.gte("tested_at", dayStart(f.from, tz));
    if (f.to) q = q.lt("tested_at", dayStart(addDays(f.to, 1), tz));
    return q.order("tested_at", { ascending: false }).order("id").range(a, b);
  });
}

export async function loadReadings(db: SupabaseClient, testIds: string[]): Promise<ReadingRow[]> {
  const out: ReadingRow[] = [];
  for (let i = 0; i < testIds.length; i += 150) {
    const ids = testIds.slice(i, i + 150);
    out.push(
      ...(await pages<ReadingRow>((a, b) =>
        db.from("green_test_readings").select(READING_COLS).in("test_id", ids).order("test_id").order("seq").range(a, b),
      )),
    );
  }
  return out;
}

export async function surfaceNames(db: SupabaseClient, courseId: string): Promise<string[]> {
  const rows = await pages<{ surface_name: string | null; hole: number | null }>((a, b) =>
    db.from("green_tests").select("surface_name, hole").eq("course_id", courseId).not("surface_name", "is", null).range(a, b),
  );
  const m = new Map<string, number>();
  for (const r of rows) if (r.surface_name) m.set(r.surface_name, r.hole ?? 99);
  return [...m.entries()].sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0])).map(([n]) => n);
}

// ---- Summaries ----

export const mean = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
export const fmt = (x: number | null | undefined, dp: number) => (x == null ? "–" : Number(x).toFixed(dp));

export type Summary = {
  counts: Record<Kind, number>;
  moisture: number | null;
  temperature: number | null;
  salinity: number | null;
  speed: number | null;
  smoothness: number | null;
  trueness: number | null;
  firmness: number | null;
  clipping: number | null;
};
export function summarize(tests: TestRow[]): Summary {
  const of = (k: Kind) => tests.filter((t) => t.kind === k);
  const soil = of("soil"), roll = of("roll"), drop = of("drop"), clip = of("clipping_yield");
  return {
    counts: { soil: soil.length, roll: roll.length, drop: drop.length, clipping_yield: clip.length },
    moisture: mean(soil.map((t) => t.moisture_pct)),
    temperature: mean(soil.map((t) => t.temperature_f)),
    salinity: mean(soil.map((t) => t.salinity_ds_m)),
    speed: mean(roll.map((t) => t.green_speed_in)),
    smoothness: mean(roll.map((t) => t.smoothness)),
    trueness: mean(roll.map((t) => t.trueness)),
    firmness: mean(drop.map((t) => t.firmness)),
    clipping: mean(clip.map((t) => t.clipping_yield)),
  };
}

export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const a = m.get(k);
    if (a) a.push(x);
    else m.set(k, [x]);
  }
  return m;
}

// The main value of a test, for lists: "32.1% · 75°F · 0.33 dS/m".
export function headline(t: TestRow): string {
  switch (t.kind) {
    case "soil":
      return `${fmt(t.moisture_pct, 1)}% · ${fmt(t.temperature_f, 0)}°F · ${fmt(t.salinity_ds_m, 2)} dS/m`;
    case "roll":
      return `${feetInches(t.green_speed_in)} · smooth ${fmt(t.smoothness, 2)} · true ${fmt(t.trueness, 2)}`;
    case "drop":
      return `firmness ${fmt(t.firmness, 3)}`;
    default:
      return `${fmt(t.clipping_yield, 1)} ${t.clipping_yield_unit ?? ""}`.trim();
  }
}
