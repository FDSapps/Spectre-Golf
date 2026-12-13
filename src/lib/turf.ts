// Turf and season details for a course.

export const TURF_FEATURES = [
  { key: "tees", label: "Tees" },
  { key: "fairway", label: "Fairway" },
  { key: "approach", label: "Approach" },
  { key: "green", label: "Green" },
  { key: "rough", label: "Rough" },
] as const;
export type TurfFeature = (typeof TURF_FEATURES)[number]["key"];

// Suggestions only: any name can be typed.
export const TURF_TYPES = [
  "Creeping bentgrass",
  "Colonial bentgrass",
  "Velvet bentgrass",
  "Poa annua",
  "Bermudagrass",
  "Ultradwarf bermudagrass",
  "Zoysiagrass",
  "Seashore paspalum",
  "Kentucky bluegrass",
  "Perennial ryegrass",
  "Tall fescue",
  "Fine fescue",
  "Kikuyugrass",
  "St. Augustinegrass",
  "Buffalograss",
];

export type TurfRow = { hole: number; feature: TurfFeature; turf_type: string };

// Turf for a hole: its own entry, else the course-wide default (hole 0).
export function turfFor(
  rows: TurfRow[],
  hole: number,
  feature: TurfFeature,
): string | null {
  return (
    rows.find((r) => r.hole === hole && r.feature === feature)?.turf_type ??
    rows.find((r) => r.hole === 0 && r.feature === feature)?.turf_type ??
    null
  );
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
