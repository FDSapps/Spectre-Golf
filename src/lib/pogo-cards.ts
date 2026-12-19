import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { POGO_METRICS, refreshPogoIfStale } from "@/lib/pogo";
import type { SectionCard, Tone } from "@/components/SectionCards";

// Intelligence cards from the POGO moisture meter: each zone's latest
// reading with POGO's own ratings, and the history Spectre has kept.

type Reading = {
  zone_name: string;
  zone_type: string | null;
  read_at: string;
  num_samples: number | null;
  ratings: Record<string, string>;
} & Record<(typeof POGO_METRICS)[number]["key"], number | null>;

const NOTE =
  "Readings and ratings (Critically low to Critically high) come from POGO TurfPro, using the targets set for the course in POGO.";

// Zone names sort by their number: "01 Green", "#2 Fwy", "10 Green".
const zoneSort = (a: string, b: string) => {
  const n = (s: string) => Number(s.match(/\d+/)?.[0] ?? 999);
  return n(a) - n(b) || a.localeCompare(b);
};

export async function pogoCards(courseId: string, tz: string): Promise<SectionCard[]> {
  await refreshPogoIfStale(courseId);
  const { data } = await supabaseAdmin()
    .from("pogo_readings")
    .select(
      "zone_name, zone_type, read_at, num_samples, ratings, moisture, ec, salinity_index, surface_heat_f, soil_temp_f",
    )
    .eq("course_id", courseId)
    .order("read_at", { ascending: false })
    .limit(5000);
  const rows = (data ?? []) as Reading[];
  if (!rows.length) return [];

  const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: tz });
  const niceDay = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const fmt = (v: number | null, digits: number, unit = "") =>
    v == null ? "–" : `${Number(v).toFixed(digits)}${unit && unit !== "%" ? ` ${unit}` : unit}`;
  const shownMetrics = POGO_METRICS.filter((m) => rows.some((r) => r[m.key] != null));

  // Latest reading of each zone.
  const latest = new Map<string, Reading>();
  for (const r of rows) if (!latest.has(r.zone_name)) latest.set(r.zone_name, r);
  const zones = [...latest.values()].sort((a, b) => zoneSort(a.zone_name, b.zone_name));
  const newest = rows[0];
  const moistureRated = zones.filter((z) => z.ratings?.moisture);
  const count = (label: string) => moistureRated.filter((z) => z.ratings.moisture === label).length;
  const critical = count("Critically Low") + count("Critically High");
  const low = count("Low") + count("Critically Low");
  const high = count("High") + count("Critically High");
  const optimal = count("Optimal");
  const avg = (vals: (number | null)[]) => {
    const v = vals.filter((x): x is number => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const tone: Tone = critical ? "bad" : low || high ? "warn" : "ok";
  const pill = moistureRated.length
    ? critical
      ? `${critical} critical`
      : `${optimal} of ${moistureRated.length} optimal`
    : `${zones.length} zones`;

  const cards: SectionCard[] = [];
  cards.push({
    id: "pogo",
    title: "POGO moisture readings",
    subtitle: `Latest reading per zone, ${when(newest.read_at)}`,
    pill: { label: pill, tone },
    facts: [
      { k: "Avg moisture", v: fmt(avg(zones.map((z) => z.moisture)), 1, "%") },
      { k: "Optimal", v: moistureRated.length ? `${optimal} of ${moistureRated.length}` : null },
      { k: "Low / high", v: moistureRated.length ? `${low} / ${high}` : null },
      { k: "Latest", v: when(newest.read_at) },
    ],
    more: "By zone ›",
    groups: [
      {
        title: "Across the zones read",
        fields: shownMetrics.map((m) => ({
          k: `Avg ${m.label.toLowerCase()}`,
          v: fmt(avg(zones.map((z) => z[m.key])), m.digits, m.unit),
        })),
      },
    ],
    tables: [
      {
        title: "By zone (latest reading)",
        head: ["Zone", "Read", ...shownMetrics.map((m) => (m.unit ? `${m.label} (${m.unit})` : m.label)), "Samples"],
        rows: zones.map((z) => [
          z.zone_name,
          when(z.read_at),
          ...shownMetrics.map((m) => {
            const v = fmt(z[m.key], m.digits);
            const r = z.ratings?.[m.key];
            return r && z[m.key] != null ? `${v} · ${r}` : v;
          }),
          z.num_samples == null ? "–" : String(z.num_samples),
        ]),
      },
    ],
    actions: [{ label: "Heatmaps on the map", href: `/courses/${courseId}/layout` }],
    note: NOTE,
  });

  // History: one column per day POGO was used, newest first.
  const days = [...new Set(rows.map((r) => day(r.read_at)))].slice(0, 14);
  const byZoneDay = new Map<string, Reading>();
  for (const r of rows) {
    const k = `${r.zone_name}|${day(r.read_at)}`;
    if (!byZoneDay.has(k)) byZoneDay.set(k, r);
  }
  const allDays = [...new Set(rows.map((r) => day(r.read_at)))];
  cards.push({
    id: "pogo-history",
    title: "Moisture history",
    subtitle: `POGO readings kept by Spectre, ${allDays.length} ${allDays.length === 1 ? "day" : "days"}`,
    pill: { label: `Since ${niceDay(allDays[allDays.length - 1])}`, tone: "acc" },
    facts: [
      { k: "Days read", v: String(allDays.length) },
      { k: "Readings", v: String(rows.length) },
    ],
    more: "By day ›",
    groups: [],
    tables: [
      {
        title: "Each day (average across zones read)",
        head: ["Day", "Zones", ...shownMetrics.map((m) => (m.unit ? `${m.label} (${m.unit})` : m.label))],
        rows: allDays.slice(0, 60).map((d) => {
          const that = zones
            .map((z) => byZoneDay.get(`${z.zone_name}|${d}`))
            .filter((r): r is Reading => !!r);
          return [
            niceDay(d),
            String(that.length),
            ...shownMetrics.map((m) => fmt(avg(that.map((r) => r[m.key])), m.digits)),
          ];
        }),
      },
      {
        title: "Moisture (%) by zone",
        head: ["Zone", ...days.map((d) => niceDay(d).replace(/, \d{4}$/, ""))],
        rows: zones.map((z) => [
          z.zone_name,
          ...days.map((d) => fmt(byZoneDay.get(`${z.zone_name}|${d}`)?.moisture ?? null, 1)),
        ]),
      },
    ],
    note:
      allDays.length < 2
        ? "POGO's feed gives the latest reading of each zone. Spectre keeps every reading it collects, so this history grows with each day the meter is used."
        : NOTE,
  });

  return cards;
}
