import {
  unitLabels,
  type Units,
  type WeatherDay,
  type WeatherHour,
  type WeatherWeek,
} from "@/lib/weather";

// Every Weather card shows its details the same way: a header row, then one
// line per hour, day or week (weeks open to show their days). Cards that
// can't fill in yet show the same table with a note in place of rows.

type Cell = { v: string; sub?: string | null; mono?: boolean };
type Group = {
  key: string;
  cells: Cell[];
  rows: { key: string; cells: Cell[] }[];
};

export function WxTable({
  cols,
  rows,
  groups,
  empty,
}: {
  cols: string[];
  rows?: { key: string; cells: Cell[]; dim?: boolean }[];
  groups?: Group[];
  empty?: string;
}) {
  const style = {
    gridTemplateColumns: `150px repeat(${cols.length - 1}, minmax(84px, 1fr))`,
  };
  const line = (cells: Cell[]) =>
    cells.map((c, i) => (
      <span key={i}>
        <span className={c.mono ? "mono" : undefined}>{c.v}</span>
        {c.sub && <span className="wx-sub">{c.sub}</span>}
      </span>
    ));
  return (
    <div className="wx-hist flex flex-col">
      <div className="wx-row wx-head" style={style}>
        {cols.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      {rows?.map((r) => (
        <div
          key={r.key}
          className={`wx-row wx-line ${r.dim ? "wx-dim" : ""}`}
          style={style}
        >
          {line(r.cells)}
        </div>
      ))}
      {groups?.map((g) => (
        <details key={g.key} className="wx-week">
          <summary className="wx-row wx-sum" style={style}>
            {line(g.cells)}
          </summary>
          {g.rows.map((r) => (
            <div key={r.key} className="wx-row wx-day" style={style}>
              {line(r.cells)}
            </div>
          ))}
        </details>
      ))}
      {empty && !rows?.length && !groups?.length && (
        <p className="wx-empty">{empty}</p>
      )}
    </div>
  );
}

const span = (a: string | null, b: string | null) =>
  a && b && a !== b ? `${a}–${b}` : (a ?? null);
const dayName = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
const shortDate = (d: string) => dayName(d).replace(/^\w+, /, "");
const fmt = (units: Units) => {
  const u = unitLabels(units);
  const dp = units === "us" ? 2 : 1;
  return { u, amt: (n: number) => `${n.toFixed(dp)} ${u.rain}` };
};

const COLS = ["", "Temp", "Rain", "Wind", "Hail", "ET", "Fog"];

function dayCells(d: WeatherDay, units: Units, first: string): Cell[] {
  const { u, amt } = fmt(units);
  return [
    { v: first },
    d.high != null
      ? {
          v: `${d.high}° / ${d.low}°`,
          sub: `${d.highAt} / ${d.lowAt}`,
          mono: true,
        }
      : { v: "—" },
    d.rain > 0
      ? { v: amt(d.rain), sub: span(d.rainFrom, d.rainTo), mono: true }
      : { v: "0", mono: true },
    d.gust != null
      ? {
          v: `${d.gust} ${u.wind} ${d.windDir ?? ""}`,
          sub: `gust at ${d.gustAt}`,
          mono: true,
        }
      : { v: "—" },
    d.hail ? { v: "Yes", sub: d.hailAt } : { v: "—" },
    { v: amt(d.et), mono: true },
    d.fogFrom ? { v: span(d.fogFrom, d.fogTo) ?? "" } : { v: "—" },
  ];
}

const plural = (n: number, w: string) =>
  n ? `${n} ${w}${n === 1 ? "" : "s"}` : "—";

export function HistoryTable({
  weeks,
  units,
}: {
  weeks: WeatherWeek[];
  units: Units;
}) {
  const { u, amt } = fmt(units);
  return (
    <WxTable
      cols={["Week", ...COLS.slice(1)]}
      groups={weeks.map((w) => {
        const first = w.days[w.days.length - 1]?.date;
        const last = w.days[0]?.date;
        return {
          key: w.key,
          cells: [
            {
              v: `Week ${w.week}`,
              sub:
                first && last
                  ? `${shortDate(first)} – ${shortDate(last)}${w.days.length < 7 ? ` · ${w.days.length} days` : ""}`
                  : null,
            },
            {
              v: `${w.high ?? "—"}° / ${w.low ?? "—"}°`,
              sub: "week high / low",
              mono: true,
            },
            { v: amt(w.rain), sub: "total", mono: true },
            {
              v: w.gust != null ? `${w.gust} ${u.wind}` : "—",
              sub: "top gust",
              mono: true,
            },
            { v: plural(w.hailDays, "day") },
            { v: amt(w.et), sub: "total", mono: true },
            { v: plural(w.fogDays, "day") },
          ],
          rows: w.days.map((d) => ({
            key: d.date,
            cells: dayCells(d, units, dayName(d.date)),
          })),
        };
      })}
      empty="No weather history yet."
    />
  );
}

export function TodayTable({
  hours,
  units,
}: {
  hours: WeatherHour[];
  units: Units;
}) {
  const { u, amt } = fmt(units);
  return (
    <WxTable
      cols={["Hour", ...COLS.slice(1)]}
      rows={hours.map((h) => ({
        key: h.time,
        dim: h.forecast,
        cells: [
          { v: h.time, sub: h.forecast ? "forecast" : null },
          { v: h.temp != null ? `${h.temp}°` : "—", mono: true },
          { v: h.rain > 0 ? amt(h.rain) : "0", mono: true },
          {
            v: h.gust != null ? `${h.gust} ${u.wind} ${h.windDir ?? ""}` : "—",
            sub: h.gust != null ? "gust" : null,
            mono: true,
          },
          { v: h.hail ? "Yes" : "—" },
          { v: h.et.toFixed(units === "us" ? 3 : 2), mono: true },
          { v: h.fog ? "Fog" : "—" },
        ],
      }))}
      empty="No readings for today yet."
    />
  );
}

export function OutlookTable({
  days,
  units,
}: {
  days: WeatherDay[];
  units: Units;
}) {
  return (
    <WxTable
      cols={["Day", ...COLS.slice(1)]}
      rows={days.map((d) => ({
        key: d.date,
        cells: dayCells(d, units, dayName(d.date)),
      }))}
      empty="No forecast available."
    />
  );
}

// Rain against ET: what fell, what the turf used, and the difference.
export function BalanceTable({
  weeks,
  units,
}: {
  weeks: WeatherWeek[];
  units: Units;
}) {
  const { amt } = fmt(units);
  const signed = (n: number) => `${n >= 0 ? "+" : "−"}${amt(Math.abs(n))}`;
  return (
    <WxTable
      cols={["Week", "Rain", "ET", "Balance", "Irrigation"]}
      groups={weeks.map((w) => ({
        key: w.key,
        cells: [
          {
            v: `Week ${w.week}`,
            sub: w.days.length < 7 ? `${w.days.length} days` : null,
          },
          { v: amt(w.rain), sub: "total", mono: true },
          { v: amt(w.et), sub: "total", mono: true },
          {
            v: signed(w.rain - w.et),
            sub: w.rain >= w.et ? "surplus" : "deficit",
            mono: true,
          },
          { v: "—", sub: "needs irrigation central" },
        ],
        rows: w.days.map((d) => ({
          key: d.date,
          cells: [
            { v: dayName(d.date) },
            { v: amt(d.rain), mono: true },
            { v: amt(d.et), mono: true },
            { v: signed(d.rain - d.et), mono: true },
            { v: "—" },
          ],
        })),
      }))}
      empty="No weather history yet."
    />
  );
}
