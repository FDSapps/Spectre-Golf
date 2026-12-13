// Turf and season details for a course.

export const TURF_FEATURES = [
  { key: "tees", label: "Tees" },
  { key: "fairway", label: "Fairway" },
  { key: "approach", label: "Approach" },
  { key: "collar", label: "Collar" },
  { key: "green", label: "Green" },
  { key: "rough", label: "Rough" },
] as const;
export type TurfFeature = (typeof TURF_FEATURES)[number]["key"];
export const featureLabel = (k: string) =>
  TURF_FEATURES.find((f) => f.key === k)?.label ?? k;

// The official grass list (table turf_grasses): every grass name in Spectre
// comes from it, so names match across courses, reports and programs.
export type Grass = {
  id: string;
  name: string;
  species: string;
  season: "warm" | "cool";
};

// One area's turf: the grass, and an optional overseed grass for part of
// the year (from/to months, which can wrap over the new year).
export type TurfSpec = {
  grass: string;
  overseed: string | null;
  overseed_from: number | null;
  overseed_to: number | null;
};
export type TurfRow = TurfSpec & { hole: number; feature: TurfFeature };

// Holes that differ from the course-wide turf, grouped: one entry per area
// and turf, listing the holes it covers (e.g. greens on 1-9 after a
// renovation).
export type TurfException = TurfSpec & {
  feature: TurfFeature;
  holes: number[];
};

const specKey = (r: TurfSpec & { feature: string }) =>
  [
    r.feature,
    r.grass,
    r.overseed ?? "",
    r.overseed_from ?? "",
    r.overseed_to ?? "",
  ].join("|");

export function groupExceptions(rows: TurfRow[]): TurfException[] {
  const map = new Map<string, TurfException>();
  for (const r of rows.filter((r) => r.hole > 0)) {
    const k = specKey(r);
    const e = map.get(k);
    if (e) e.holes.push(r.hole);
    else
      map.set(k, {
        feature: r.feature,
        grass: r.grass,
        overseed: r.overseed,
        overseed_from: r.overseed_from,
        overseed_to: r.overseed_to,
        holes: [r.hole],
      });
  }
  const order = (f: string) => TURF_FEATURES.findIndex((x) => x.key === f);
  return [...map.values()]
    .map((e) => ({ ...e, holes: e.holes.sort((a, b) => a - b) }))
    .sort(
      (a, b) => order(a.feature) - order(b.feature) || a.holes[0] - b.holes[0],
    );
}

// "1–9, 12, 15–18"
export function holesLabel(holes: number[]): string {
  const h = [...new Set(holes)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < h.length; i++) {
    let j = i;
    while (j + 1 < h.length && h[j + 1] === h[j] + 1) j++;
    out.push(i === j ? String(h[i]) : `${h[i]}–${h[j]}`);
    i = j;
  }
  return out.join(", ");
}

export function grassName(grasses: Grass[], id: string | null): string | null {
  if (!id) return null;
  return grasses.find((g) => g.id === id)?.name ?? id;
}

// "Perennial ryegrass, Nov–Apr"
export function overseedLabel(grasses: Grass[], s: TurfSpec): string | null {
  if (!s.overseed) return null;
  const when =
    s.overseed_from && s.overseed_to
      ? `, ${MONTHS[s.overseed_from - 1]}–${MONTHS[s.overseed_to - 1]}`
      : "";
  return `${grassName(grasses, s.overseed)}${when}`;
}

export const MONTHS = [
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

// "Year-round", or the open months as ranges: "Mar–Nov", "Nov–Mar" (wraps
// over the new year), "Apr–Jun, Sep–Oct".
export function seasonLabel(months: number[] | null): string {
  if (!months || months.length === 0 || months.length === 12)
    return months?.length === 0 ? "Closed" : "Year-round";
  const open = new Set(months);
  // Start a run at an open month whose previous month is closed.
  const starts = [...open]
    .filter((m) => !open.has(m === 1 ? 12 : m - 1))
    .sort((a, b) => a - b);
  return starts
    .map((s) => {
      let e = s;
      while (open.has(e === 12 ? 1 : e + 1)) e = e === 12 ? 1 : e + 1;
      return s === e ? MONTHS[s - 1] : `${MONTHS[s - 1]}–${MONTHS[e - 1]}`;
    })
    .join(", ");
}
