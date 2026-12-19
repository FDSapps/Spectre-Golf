import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { POGO_METRICS, refreshPogoIfStale } from "@/lib/pogo";
import type { SectionCard, Tone } from "@/components/SectionCards";

// Intelligence cards from the POGO moisture meter: each zone's latest
// reading with POGO's own ratings, and the history (POGO's integration-2
// plus every reading Spectre has collected).

type Metric = (typeof POGO_METRICS)[number]["key"];
type Latest = {
  zone_name: string;
  zone_type: string | null;
  read_at: string;
  num_samples: number | null;
  ratings: Record<string, string>;
} & Record<Metric, number | null>;
type Daily = { day: string; zone_type: string; zones: number } & Record<Metric, number | null>;
type ZoneDay = { zone_name: string; zone_type: string | null; day: string } & Record<Metric, number | null>;

const NOTE =
  "Readings and ratings (Critically low to Critically high) come from POGO TurfPro, using the targets set for the course in POGO.";

// Greens first, then the other zone types; within a type, by hole number.
const TYPE_ORDER = ["Green", "Tee", "Fairway", "Approach", "Rough", "Bunker", "Other"];
const typeRank = (t: string | null) => {
  const i = TYPE_ORDER.indexOf(t ?? "Other");
  return i < 0 ? TYPE_ORDER.length : i;
};
const zoneSort = (a: { zone_name: string; zone_type: string | null }, b: typeof a) => {
  const n = (s: string) => Number(s.match(/\d+/)?.[0] ?? 999);
  return typeRank(a.zone_type) - typeRank(b.zone_type) || n(a.zone_name) - n(b.zone_name) || a.zone_name.localeCompare(b.zone_name);
};

// Supabase returns at most 1,000 rows a request, so read in pages.
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null }>, max = 20_000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data } = await q(from, from + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function pogoCards(courseId: string, tz: string): Promise<SectionCard[]> {
  await refreshPogoIfStale(courseId);
  const db = supabaseAdmin();
  const latestRows = await all<Latest>((f, t) =>
    db
      .from("pogo_latest")
      .select("zone_name, zone_type, read_at, num_samples, ratings, moisture, ec, salinity_index, surface_heat_f, soil_temp_f")
      .eq("course_id", courseId)
      .range(f, t),
  );
  if (!latestRows.length) return [];
  const [daily, total] = await Promise.all([
    all<Daily>((f, t) => db.rpc("pogo_daily", { p_course: courseId }).range(f, t)),
    db.from("pogo_readings").select("id", { count: "exact", head: true }).eq("course_id", courseId),
  ]);

  const niceDay = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const shortDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const fmt = (v: number | null | undefined, digits: number, unit = "") =>
    v == null ? "–" : `${Number(v).toFixed(digits)}${unit && unit !== "%" ? ` ${unit}` : unit}`;
  const avg = (vals: (number | null)[]) => {
    const v = vals.filter((x): x is number => x != null).map(Number);
    return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
  };
  const head = (m: (typeof POGO_METRICS)[number]) => (m.unit ? `${m.label} (${m.unit})` : m.label);

  const zones = [...latestRows].sort(zoneSort);
  const shownMetrics = POGO_METRICS.filter((m) => zones.some((r) => r[m.key] != null));
  const newest = zones.reduce((a, b) => (a.read_at > b.read_at ? a : b));
  const greens = zones.filter((z) => z.zone_type === "Green");
  const focus = greens.length ? greens : zones;
  const focusLabel = greens.length ? "greens" : "zones";
  const rated = focus.filter((z) => z.ratings?.moisture);
  const count = (label: string) => rated.filter((z) => z.ratings.moisture === label).length;
  const critical = count("Critically Low") + count("Critically High");
  const low = count("Low") + count("Critically Low");
  const high = count("High") + count("Critically High");
  const optimal = count("Optimal");
  const tone: Tone = critical ? "bad" : low || high ? "warn" : "ok";
  const pill = rated.length
    ? critical
      ? `${critical} ${focusLabel} critical`
      : `${optimal} of ${rated.length} ${focusLabel} optimal`
    : `${zones.length} zones`;

  const cards: SectionCard[] = [];
  cards.push({
    id: "pogo",
    title: "POGO moisture readings",
    subtitle: `Latest reading per zone, newest ${when(newest.read_at)}`,
    pill: { label: pill, tone },
    facts: [
      { k: `Avg moisture (${focusLabel})`, v: fmt(avg(focus.map((z) => z.moisture)), 1, "%") },
      { k: "Optimal", v: rated.length ? `${optimal} of ${rated.length}` : null },
      { k: "Low / high", v: rated.length ? `${low} / ${high}` : null },
      { k: "Latest", v: when(newest.read_at) },
    ],
    more: "By zone ›",
    groups: [
      {
        title: `Across the ${focusLabel} (latest reading of each)`,
        fields: shownMetrics.map((m) => ({
          k: `Avg ${m.label.toLowerCase()}`,
          v: fmt(avg(focus.map((z) => z[m.key])), m.digits, m.unit),
        })),
      },
    ],
    tables: [
      {
        title: "By zone (latest reading)",
        head: ["Zone", "Type", "Read", ...shownMetrics.map(head), "Samples"],
        rows: zones.map((z) => [
          z.zone_name,
          z.zone_type ?? "–",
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

  // History: daily averages for the focus type, and moisture by zone for
  // the last 14 days POGO was used.
  const focusType = greens.length ? "Green" : null;
  const days = daily.filter((d) => (focusType ? d.zone_type === focusType : true));
  const byDay = new Map<string, Daily[]>();
  for (const d of days) byDay.set(d.day, [...(byDay.get(d.day) ?? []), d]);
  const dayList = [...byDay.keys()].sort().reverse();
  if (dayList.length) {
    const recent = dayList.slice(0, 14);
    const zoneDays = await all<ZoneDay>((f, t) =>
      db.rpc("pogo_zone_days", { p_course: courseId, p_since: recent[recent.length - 1] }).range(f, t),
    );
    const zd = new Map(zoneDays.map((r) => [`${r.zone_name}|${r.day}`, r]));
    const merged = (list: Daily[], k: Metric) => {
      // Weighted by zones, across the types included.
      const parts = list.filter((x) => x[k] != null);
      const n = parts.reduce((s, x) => s + x.zones, 0);
      return n ? parts.reduce((s, x) => s + Number(x[k]) * x.zones, 0) / n : null;
    };
    // Monthly averages of the daily figures, for the long view.
    const months = new Map<string, Daily[]>();
    for (const d of days) months.set(d.day.slice(0, 7), [...(months.get(d.day.slice(0, 7)) ?? []), d]);
    const monthList = [...months.keys()].sort().reverse();

    cards.push({
      id: "pogo-history",
      title: "Moisture history",
      subtitle: `POGO, ${niceDay(dayList[dayList.length - 1])} to ${niceDay(dayList[0])}`,
      pill: { label: `${dayList.length} days`, tone: "acc" },
      facts: [
        { k: "Days read", v: String(dayList.length) },
        { k: "Readings", v: String(total.count ?? 0) },
        { k: "Since", v: niceDay(dayList[dayList.length - 1]) },
      ],
      more: "By day ›",
      groups: [],
      tables: [
        {
          title: `Each day (average across the ${focusLabel} read)`,
          head: ["Day", "Zones", ...shownMetrics.map(head)],
          rows: dayList.slice(0, 60).map((d) => {
            const list = byDay.get(d)!;
            return [
              niceDay(d),
              String(list.reduce((s, x) => s + x.zones, 0)),
              ...shownMetrics.map((m) => fmt(merged(list, m.key), m.digits)),
            ];
          }),
        },
        {
          title: `Moisture (%) by zone, last ${recent.length} days read`,
          head: ["Zone", ...recent.map(shortDay)],
          rows: focus.map((z) => [z.zone_name, ...recent.map((d) => fmt(zd.get(`${z.zone_name}|${d}`)?.moisture, 1))]),
        },
        {
          title: `Each month (average of the daily ${focusLabel} figures)`,
          head: ["Month", "Days", ...shownMetrics.map(head)],
          rows: monthList.map((mo) => {
            const list = months.get(mo)!;
            return [
              new Date(`${mo}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric" }),
              String(new Set(list.map((x) => x.day)).size),
              ...shownMetrics.map((m) => fmt(merged(list, m.key), m.digits)),
            ];
          }),
        },
      ],
      note: NOTE,
    });
  }

  return cards;
}
