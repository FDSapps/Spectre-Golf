// Daily weather history for a course, from its map coordinates.
//
// Source for now: Open-Meteo (modelled weather for the course's location,
// no key needed). Its free tier is for non-commercial use, so before launch
// this moves to a paid plan or the course's own weather station. Older days
// come from its historical archive, the last week from its forecast service
// (the archive runs a few days behind).

import { isoWeek } from "@/lib/schedule";

export type Units = "us" | "metric";

export type WeatherDay = {
  date: string; // YYYY-MM-DD, course time
  high: number | null;
  highAt: string | null; // "3 PM"
  low: number | null;
  lowAt: string | null;
  rain: number; // in or mm
  rainFrom: string | null; // first and last hour with rain
  rainTo: string | null;
  gust: number | null; // mph or km/h
  gustAt: string | null;
  windDir: string | null; // at the strongest gust
  hail: boolean;
  hailAt: string | null;
  et: number; // reference ET, in or mm
  fogFrom: string | null; // fog hours (reported or likely)
  fogTo: string | null;
};

export type WeatherWeek = {
  key: string; // "2026-W50"
  year: number;
  week: number;
  days: WeatherDay[]; // newest first
  high: number | null;
  low: number | null;
  rain: number;
  et: number;
  gust: number | null;
  hailDays: number;
  fogDays: number;
};

const HOURLY = [
  "temperature_2m",
  "precipitation",
  "weather_code",
  "wind_gusts_10m",
  "wind_direction_10m",
  "relative_humidity_2m",
  "wind_speed_10m",
  "et0_fao_evapotranspiration",
].join(",");

type Hourly = {
  time: string[];
  temperature_2m: (number | null)[];
  precipitation: (number | null)[];
  weather_code: (number | null)[];
  wind_gusts_10m: (number | null)[];
  wind_direction_10m: (number | null)[];
  relative_humidity_2m: (number | null)[];
  wind_speed_10m: (number | null)[];
  et0_fao_evapotranspiration: (number | null)[];
};

export function unitsFor(country: string | null): Units {
  const c = (country ?? "").trim().toLowerCase();
  return [
    "us",
    "usa",
    "united states",
    "united states of america",
    "liberia",
    "myanmar",
  ].includes(c)
    ? "us"
    : "metric";
}

export const unitLabels = (u: Units) =>
  u === "us"
    ? { temp: "°F", rain: "in", wind: "mph" }
    : { temp: "°C", rain: "mm", wind: "km/h" };

function hourLabel(iso: string): string {
  const h = Number(iso.slice(11, 13));
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const compass = (deg: number | null) =>
  deg == null ? null : DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function pull(url: string, wantInches: boolean): Promise<Hourly | null> {
  const res = await fetch(url, {
    next: { revalidate: 6 * 3600 },
    signal: AbortSignal.timeout(20_000),
    headers: { "User-Agent": "Spectre/1.0 (golf course weather)" },
  });
  if (!res.ok) throw new Error(`Weather service answered ${res.status}`);
  const json = (await res.json()) as {
    hourly?: Hourly;
    hourly_units?: Record<string, string>;
  };
  const h = json.hourly ?? null;
  // ET comes in mm on some feeds even when rain is asked for in inches.
  if (h && wantInches && json.hourly_units?.et0_fao_evapotranspiration === "mm")
    h.et0_fao_evapotranspiration = h.et0_fao_evapotranspiration.map((v) =>
      v == null ? v : v / 25.4,
    );
  return h;
}

export type WeatherHour = {
  time: string; // "3 PM"
  forecast: boolean; // later today: forecast, not yet happened
  temp: number | null;
  rain: number;
  gust: number | null;
  windDir: string | null;
  hail: boolean;
  et: number;
  fog: boolean;
};

export type WeatherData = {
  weeks: WeatherWeek[]; // history, newest first
  today: WeatherHour[]; // every hour of today
  outlook: WeatherDay[]; // the next 5 days (forecast)
};

// The last `days` days grouped into ISO weeks (newest first), today hour by
// hour, and the next five days.
export async function weatherData(opts: {
  lat: number;
  lng: number;
  timezone: string;
  units: Units;
  days?: number;
}): Promise<WeatherData> {
  const { lat, lng, timezone, units } = opts;
  const span = opts.days ?? 365;
  const today = new Date(
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date()),
  );
  const start = new Date(today.getTime() - span * 86400000);
  const archiveEnd = new Date(today.getTime() - 7 * 86400000);
  const q = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    hourly: HOURLY,
    timezone,
    ...(units === "us"
      ? {
          temperature_unit: "fahrenheit",
          wind_speed_unit: "mph",
          precipitation_unit: "inch",
        }
      : {}),
  });
  const archiveQ = new URLSearchParams(q);
  archiveQ.set("start_date", ymd(start));
  archiveQ.set("end_date", ymd(archiveEnd));
  const recentQ = new URLSearchParams(q);
  recentQ.set("past_days", "7");
  recentQ.set("forecast_days", "6");

  const [archive, recent] = await Promise.all([
    pull(
      `https://archive-api.open-meteo.com/v1/archive?${archiveQ}`,
      units === "us",
    ),
    pull(`https://api.open-meteo.com/v1/forecast?${recentQ}`, units === "us"),
  ]);

  // Merge hour by hour; the recent feed fills the archive's last days.
  const hours = new Map<string, number>();
  type Row = {
    t: string;
    temp: number | null;
    p: number;
    code: number | null;
    gust: number | null;
    dir: number | null;
    rh: number | null;
    wind: number | null;
    et: number;
  };
  const rows: Row[] = [];
  const nowHour = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  })
    .format(new Date())
    .replace(" ", "T");
  for (const h of [archive, recent]) {
    if (!h) continue;
    h.time.forEach((t, i) => {
      if (h.temperature_2m[i] == null && h.precipitation[i] == null) return;
      const row: Row = {
        t,
        temp: h.temperature_2m[i],
        p: h.precipitation[i] ?? 0,
        code: h.weather_code[i],
        gust: h.wind_gusts_10m[i],
        dir: h.wind_direction_10m[i],
        rh: h.relative_humidity_2m[i],
        wind: h.wind_speed_10m[i],
        et: h.et0_fao_evapotranspiration[i] ?? 0,
      };
      const at = hours.get(t);
      if (at == null) {
        hours.set(t, rows.length);
        rows.push(row);
      } else rows[at] = row;
    });
  }

  const isFuture = (r: Row) => r.t.slice(0, 13) > nowHour.slice(0, 13);
  const todayKey = nowHour.slice(0, 10);
  const group = (rs: Row[]) => {
    const m = new Map<string, Row[]>();
    for (const r of rs) {
      const d = r.t.slice(0, 10);
      (m.get(d) ?? m.set(d, []).get(d)!).push(r);
    }
    return m;
  };
  const byDay = group(
    rows.filter((r) => !isFuture(r) && r.t.slice(0, 10) >= ymd(start)),
  );

  const wet = units === "us" ? 0.005 : 0.1; // ignore a trace
  const calmWind = units === "us" ? 6 : 10;
  const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

  const isFog = (h: Row) =>
    h.code === 45 ||
    h.code === 48 ||
    (h.rh != null && h.rh >= 97 && (h.wind ?? 99) < calmWind && h.p < wet);
  const summarize = ([date, hs]: [string, Row[]]): WeatherDay => {
    hs.sort((a, b) => a.t.localeCompare(b.t));
    const withTemp = hs.filter((h) => h.temp != null);
    const hi = withTemp.reduce<Row | null>(
      (m, h) => (!m || h.temp! > m.temp! ? h : m),
      null,
    );
    const lo = withTemp.reduce<Row | null>(
      (m, h) => (!m || h.temp! < m.temp! ? h : m),
      null,
    );
    const rainy = hs.filter((h) => h.p >= wet);
    const gusty = hs
      .filter((h) => h.gust != null)
      .reduce<Row | null>((m, h) => (!m || h.gust! > m.gust! ? h : m), null);
    const hail = hs.filter((h) => h.code === 96 || h.code === 99);
    // Fog: reported fog codes, or near-saturated air with light wind.
    const fog = hs.filter(isFog);
    return {
      date,
      high: hi ? Math.round(hi.temp!) : null,
      highAt: hi ? hourLabel(hi.t) : null,
      low: lo ? Math.round(lo.temp!) : null,
      lowAt: lo ? hourLabel(lo.t) : null,
      rain: round(
        hs.reduce((s, h) => s + h.p, 0),
        units === "us" ? 2 : 1,
      ),
      rainFrom: rainy[0] ? hourLabel(rainy[0].t) : null,
      rainTo: rainy.length ? hourLabel(rainy[rainy.length - 1].t) : null,
      gust: gusty ? Math.round(gusty.gust!) : null,
      gustAt: gusty ? hourLabel(gusty.t) : null,
      windDir: gusty ? compass(gusty.dir) : null,
      hail: hail.length > 0,
      hailAt: hail[0] ? hourLabel(hail[0].t) : null,
      et: round(
        hs.reduce((s, h) => s + h.et, 0),
        units === "us" ? 2 : 1,
      ),
      fogFrom: fog.length >= 2 ? hourLabel(fog[0].t) : null,
      fogTo: fog.length >= 2 ? hourLabel(fog[fog.length - 1].t) : null,
    };
  };
  const days = [...byDay.entries()].map(summarize);

  const weeks = new Map<string, WeatherWeek>();
  for (const d of days.sort((a, b) => b.date.localeCompare(a.date))) {
    const { year, week } = isoWeek(new Date(`${d.date}T12:00:00Z`));
    const key = `${year}-W${String(week).padStart(2, "0")}`;
    const w =
      weeks.get(key) ??
      weeks
        .set(key, {
          key,
          year,
          week,
          days: [],
          high: null,
          low: null,
          rain: 0,
          et: 0,
          gust: null,
          hailDays: 0,
          fogDays: 0,
        })
        .get(key)!;
    w.days.push(d);
    if (d.high != null)
      w.high = w.high == null ? d.high : Math.max(w.high, d.high);
    if (d.low != null) w.low = w.low == null ? d.low : Math.min(w.low, d.low);
    w.rain += d.rain;
    w.et += d.et;
    if (d.gust != null)
      w.gust = w.gust == null ? d.gust : Math.max(w.gust, d.gust);
    if (d.hail) w.hailDays++;
    if (d.fogFrom) w.fogDays++;
  }
  const dp = units === "us" ? 2 : 1;
  const todayHours: WeatherHour[] = rows
    .filter((r) => r.t.slice(0, 10) === todayKey)
    .sort((a, b) => a.t.localeCompare(b.t))
    .map((r) => ({
      time: hourLabel(r.t),
      forecast: isFuture(r),
      temp: r.temp == null ? null : Math.round(r.temp),
      rain: round(r.p, dp),
      gust: r.gust == null ? null : Math.round(r.gust),
      windDir: compass(r.dir),
      hail: r.code === 96 || r.code === 99,
      et: round(r.et, dp + 1),
      fog: isFog(r),
    }));
  const outlook = [
    ...group(rows.filter((r) => r.t.slice(0, 10) > todayKey)).entries(),
  ]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(summarize);
  return {
    weeks: [...weeks.values()].map((w) => ({
      ...w,
      rain: round(w.rain, dp),
      et: round(w.et, dp),
    })),
    today: todayHours,
    outlook,
  };
}
