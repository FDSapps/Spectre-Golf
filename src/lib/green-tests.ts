import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { feetInches } from "@/lib/deacon";
import { addDays, loadTests, localDay } from "@/lib/deacon-data";
import type { SectionCard, Tone } from "@/components/SectionCards";

// Intelligence cards built from green tests (USGA Deacon today): green
// performance (roll + drop tests), soil (moisture meter) and clipping yield.

type Test = {
  kind: "soil" | "roll" | "drop" | "clipping_yield";
  surface_name: string | null;
  hole: number | null;
  tested_at: string;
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
type Target = { metric: string; start_date: string | null; low: number | null; high: number | null };

const n = (x: number | null | undefined, dp: number) =>
  x == null ? "–" : Number(x).toFixed(dp);
const mean = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + Number(b), 0) / v.length : null;
};

export async function greenTestCards(
  courseId: string,
  timezone: string,
): Promise<SectionCard[]> {
  const admin = supabaseAdmin();
  const today = localDay(new Date().toISOString(), timezone);
  const [rows, { data: tRows }, { count: allCount }] = await Promise.all([
    loadTests(admin, courseId, { from: addDays(today, -44), to: today }, timezone),
    admin
      .from("external_targets")
      .select("metric, start_date, low, high")
      .eq("course_id", courseId)
      .order("start_date", { ascending: false }),
    admin.from("green_tests").select("id", { count: "exact", head: true }).eq("course_id", courseId),
  ]);
  const tests = rows as Test[];
  if (!allCount) return [];

  // The newest target per metric.
  const target = new Map<string, Target>();
  for (const t of (tRows ?? []) as Target[]) if (!target.has(t.metric)) target.set(t.metric, t);
  const tone = (metric: string, v: number | null): Tone => {
    const t = target.get(metric);
    if (v == null || !t) return "acc";
    if (t.low != null && v < t.low) return "warn";
    if (t.high != null && v > t.high) return "warn";
    return "ok";
  };
  const range = (metric: string, fmt: (x: number) => string) => {
    const t = target.get(metric);
    return t && t.low != null && t.high != null ? `${fmt(t.low)} – ${fmt(t.high)}` : null;
  };

  const day = (iso: string) =>
    new Date(iso).toLocaleDateString("en-CA", { timeZone: timezone });
  const nice = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const greenLabel = (t: Test) => t.surface_name ?? (t.hole ? `Hole ${t.hole}` : "Green");
  const byHole = (a: [string, Test], b: [string, Test]) =>
    (a[1].hole ?? 99) - (b[1].hole ?? 99) || a[0].localeCompare(b[0]);

  // Newest test of a kind per green.
  const latest = (kind: Test["kind"]) => {
    const m = new Map<string, Test>();
    for (const t of tests) if (t.kind === kind && !m.has(greenLabel(t))) m.set(greenLabel(t), t);
    return [...m.entries()].sort(byHole);
  };
  // Course average per day for a kind.
  const daily = (kind: Test["kind"], fields: (keyof Test)[]) => {
    const m = new Map<string, Test[]>();
    for (const t of tests) if (t.kind === kind) m.set(day(t.tested_at), [...(m.get(day(t.tested_at)) ?? []), t]);
    return [...m.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([d, ts]) => ({
        d,
        count: ts.length,
        avg: Object.fromEntries(fields.map((f) => [f, mean(ts.map((t) => t[f] as number | null))])),
      }));
  };

  const source = "From USGA Deacon, copied by the daily Deacon pull.";
  const cards: SectionCard[] = [];

  // ---- Green performance: roll + drop ----
  const rolls = daily("roll", ["green_speed_in", "smoothness", "trueness"]);
  const drops = daily("drop", ["firmness"]);
  const lastRoll = rolls[0];
  const lastDrop = drops[0];
  const dropOn = new Map(drops.map((d) => [d.d, d]));
  const lastFirm = latest("drop");
  const firmOf = new Map(lastFirm.map(([g, t]) => [g, t]));
  cards.push({
    id: "greens",
    title: "Green performance",
    subtitle: "Speed, smoothness, trueness and firmness",
    pill: lastRoll
      ? {
          label: `Speed ${feetInches(lastRoll.avg.green_speed_in)} · ${nice(lastRoll.d)}`,
          tone: tone("GreenSpeed", lastRoll.avg.green_speed_in),
        }
      : { label: "No tests in 45 days", tone: "wait" },
    facts: [
      { k: "Green speed", v: lastRoll ? feetInches(lastRoll.avg.green_speed_in) : null },
      { k: "Firmness", v: lastDrop ? n(lastDrop.avg.firmness, 3) : null },
      { k: "Last tested", v: lastRoll ? nice(lastRoll.d) : null },
    ],
    more: "Greens ›",
    groups: [
      {
        title: "Targets (from Deacon)",
        fields: [
          { k: "Green speed", v: range("GreenSpeed", (x) => feetInches(x)) },
          { k: "Smoothness", v: range("Smoothness", (x) => n(x, 2)) },
          { k: "Trueness", v: range("Trueness", (x) => n(x, 2)) },
          { k: "Firmness", v: range("Firmness", (x) => n(x, 3)) },
        ],
      },
    ],
    tables: [
      {
        title: "Latest test on each green",
        head: ["Green", "Tested", "Speed", "Smoothness", "Trueness", "Firmness"],
        rows: latest("roll").map(([g, t]) => [
          g,
          nice(day(t.tested_at)),
          feetInches(t.green_speed_in),
          n(t.smoothness, 2),
          n(t.trueness, 2),
          n(firmOf.get(g)?.firmness, 3),
        ]),
        empty: "No roll tests in the last 45 days.",
      },
      {
        title: "Course average by day",
        head: ["Day", "Greens", "Speed", "Smoothness", "Trueness", "Firmness"],
        rows: rolls.map((r) => [
          nice(r.d),
          String(r.count),
          feetInches(r.avg.green_speed_in),
          n(r.avg.smoothness, 2),
          n(r.avg.trueness, 2),
          n(dropOn.get(r.d)?.avg.firmness, 3),
        ]),
      },
    ],
    note: source,
    actions: [{ label: "Greens report", href: `/courses/${courseId}/data/deacon` }],
  });

  // ---- Soil: moisture meter ----
  const soil = daily("soil", ["moisture_pct", "temperature_f", "salinity_ds_m"]);
  const lastSoil = soil[0];
  cards.push({
    id: "soil",
    title: "Soil moisture",
    subtitle: "Moisture, soil temperature and salinity on the greens",
    pill: lastSoil
      ? {
          label: `${n(lastSoil.avg.moisture_pct, 1)}% · ${nice(lastSoil.d)}`,
          tone: tone("SoilMoisture", lastSoil.avg.moisture_pct),
        }
      : { label: "No tests in 45 days", tone: "wait" },
    facts: [
      { k: "Moisture", v: lastSoil ? `${n(lastSoil.avg.moisture_pct, 1)}%` : null },
      { k: "Soil temperature", v: lastSoil ? `${n(lastSoil.avg.temperature_f, 0)}°F` : null },
      { k: "Salinity", v: lastSoil ? `${n(lastSoil.avg.salinity_ds_m, 2)} dS/m` : null },
    ],
    more: "Greens ›",
    groups: [
      {
        title: "Targets (from Deacon)",
        fields: [
          { k: "Moisture", v: range("SoilMoisture", (x) => `${x}%`) },
          { k: "Soil temperature", v: range("SoilTemperature", (x) => `${x}°F`) },
          { k: "Salinity", v: range("SoilSalinity", (x) => `${x} dS/m`) },
        ],
      },
    ],
    tables: [
      {
        title: "Latest reading on each green",
        head: ["Green", "Tested", "Moisture %", "Temp °F", "Salinity dS/m"],
        rows: latest("soil").map(([g, t]) => [
          g,
          nice(day(t.tested_at)),
          n(t.moisture_pct, 1),
          n(t.temperature_f, 0),
          n(t.salinity_ds_m, 2),
        ]),
        empty: "No soil tests in the last 45 days.",
      },
      {
        title: "Course average by day",
        head: ["Day", "Greens", "Moisture %", "Temp °F", "Salinity dS/m"],
        rows: soil.map((r) => [
          nice(r.d),
          String(r.count),
          n(r.avg.moisture_pct, 1),
          n(r.avg.temperature_f, 0),
          n(r.avg.salinity_ds_m, 2),
        ]),
      },
    ],
    note: `${source} Each green's value is the average of about five spots; the spots' GPS points are saved too.`,
    actions: [{ label: "Greens report", href: `/courses/${courseId}/data/deacon` }],
  });

  // ---- Clipping yield ----
  const clips = daily("clipping_yield", ["clipping_yield"]);
  const unit = tests.find((t) => t.kind === "clipping_yield")?.clipping_yield_unit ?? "";
  if (clips.length)
    cards.push({
      id: "clippings",
      title: "Clipping yield",
      subtitle: "Greens growth, entered after mowing",
      pill: { label: `${n(clips[0].avg.clipping_yield, 1)} ${unit} · ${nice(clips[0].d)}`, tone: "acc" },
      facts: [
        { k: "Average per green", v: `${n(clips[0].avg.clipping_yield, 1)} ${unit}` },
        { k: "Greens", v: String(clips[0].count) },
        { k: "Entered", v: nice(clips[0].d) },
      ],
      more: "History ›",
      groups: [],
      tables: [
        {
          title: "Average per green by day",
          head: ["Day", "Greens", `Average (${unit})`],
          rows: clips.map((r) => [nice(r.d), String(r.count), n(r.avg.clipping_yield, 1)]),
        },
      ],
      note: source,
      actions: [{ label: "Greens report", href: `/courses/${courseId}/data/deacon` }],
    });

  return cards;
}
