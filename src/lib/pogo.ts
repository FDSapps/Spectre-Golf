import "server-only";
import { supabaseAdmin } from "@/lib/supabase";

// POGO TurfPro (Stevens Water) partner feed. POGO gives each course a feed
// link such as
//   https://api.pogoturfpro.com/api/partner/turflogic.ai/integration-1?key=…
// which returns the course's mapped zones with each zone's latest reading:
// moisture (VWC %), EC, salinity index, surface and soil temperature (°F),
// POGO's rating and color for each, and a heatmap image per measure.
//
// The link holds the key, so Spectre keeps it in Supabase Vault and never
// sends it to a browser: heatmaps are served through Spectre
// (/api/courses/[courseId]/pogo/image). If a link comes without a key,
// POGO_API_KEY (server only) is used.

export class PogoError extends Error {}

const HOST = /(^|\.)pogoturfpro\.com$/i;

// The measures POGO sends, in the order Spectre shows them. `attr` is the
// heatmap image's attribute code.
export const POGO_METRICS = [
  { key: "moisture", label: "Moisture", unit: "%", attr: "M", digits: 1 },
  { key: "ec", label: "EC", unit: "dS/m", attr: "E", digits: 2 },
  { key: "salinity_index", label: "Salinity index", unit: "", attr: "S", digits: 1 },
  { key: "surface_heat_f", label: "Surface temp", unit: "°F", attr: "T", digits: 0 },
  { key: "soil_temp_f", label: "Soil temp", unit: "°F", attr: null, digits: 0 },
] as const;
export type PogoMetric = (typeof POGO_METRICS)[number]["key"];

// Checks a pasted feed link. Returns it cleaned, or a reason it can't be used.
export function checkFeedLink(raw: string): { url?: string; error?: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { error: "That isn't a web link. Paste the whole POGO feed link, starting with https://." };
  }
  if (u.protocol !== "https:" || !HOST.test(u.hostname))
    return { error: "That link isn't POGO's (it should be on api.pogoturfpro.com)." };
  if (!u.pathname.includes("/partner/"))
    return { error: "That's not a POGO partner feed link. It looks like …/api/partner/…/integration-1?key=…" };
  if (!u.searchParams.get("key") && !process.env.POGO_API_KEY)
    return { error: "The link has no key in it (…?key=…), and Spectre has no POGO_API_KEY to add." };
  return { url: u.toString() };
}

const withKey = (url: string, key: string | null) => {
  const u = new URL(url);
  if (!u.searchParams.get("key")) {
    const k = key || process.env.POGO_API_KEY;
    if (k) u.searchParams.set("key", k);
  }
  return u.toString();
};
const withoutKey = (url: string) => {
  const u = new URL(url);
  u.searchParams.delete("key");
  return u.toString();
};
const keyOf = (url: string) => new URL(url).searchParams.get("key");

// ---- The feed ----

type Conditions = {
  timestamp: string;
  num_samples?: number | null;
  img_extent?: { min_lng: number; max_lng: number; min_lat: number; max_lat: number } | null;
  notes?: unknown[] | null;
} & Record<string, unknown>;

export type PogoFeed = {
  property_name?: string;
  property_link?: string;
  map_link?: string;
  zones: {
    zone_id?: number | null;
    zone_name: string;
    zone_type_name?: string | null;
    boundary?: string | null;
    conditions?: Conditions | null;
  }[];
};

async function getJson<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new PogoError(`Couldn't reach POGO (${(e as Error).message}).`);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const b = await res.json();
      detail = typeof b?.detail === "string" ? b.detail : typeof b?.message === "string" ? b.message : "";
    } catch {
      /* not JSON */
    }
    const why: Record<number, string> = {
      401: "POGO refused the key in the feed link (wrong, expired or revoked).",
      403: "POGO refused the key in the feed link (wrong, expired or revoked).",
      404: "POGO has no feed at that link.",
    };
    throw new PogoError(why[res.status] ?? `POGO answered ${res.status}${detail ? `: ${detail}` : ""}.`);
  }
  return (await res.json()) as T;
}

// integration-1: every zone with its latest reading (and its zone_id).
export async function fetchFeed(feedUrl: string): Promise<PogoFeed> {
  const u = new URL(withKey(feedUrl, null));
  u.searchParams.set("include_zone_ids", "true");
  const body = await getJson<PogoFeed>(u.toString());
  if (!body || !Array.isArray(body.zones)) throw new PogoError("POGO's answer had no zones in it.");
  return body;
}

// integration-2: one zone's sessions between two days (at most 90 days).
export async function fetchZoneHistory(
  feedUrl: string,
  zoneId: number,
  start: string,
  end: string,
): Promise<Conditions[]> {
  const u = new URL(withKey(feedUrl, null));
  u.pathname = u.pathname.replace(/integration-1\/?$/, "integration-2");
  if (!/integration-2$/.test(u.pathname)) throw new PogoError("Can't work out POGO's history link from the feed link.");
  u.searchParams.delete("include_zone_ids");
  u.searchParams.set("zone_id", String(zoneId));
  u.searchParams.set("start_date", start);
  u.searchParams.set("end_date", end);
  const body = await getJson<{ records?: Conditions[] }>(u.toString());
  return Array.isArray(body?.records) ? body.records.filter((r) => r?.timestamp) : [];
}

// WKT "POLYGON((lng lat, …), (…))" or "MULTIPOLYGON(((…)))" → GeoJSON.
type Poly = { type: "Polygon"; coordinates: number[][][] };
type Multi = { type: "MultiPolygon"; coordinates: number[][][][] };
export function wktToGeoJSON(wkt: string | null | undefined): Poly | Multi | null {
  const m = wkt?.trim().match(/^(MULTIPOLYGON|POLYGON)\s*(?:Z\s*)?(\([\s\S]*\))$/i);
  if (!m) return null;
  const json = m[2]
    .replace(/(-?[\d.]+(?:e[-+]?\d+)?)\s+(-?[\d.]+(?:e[-+]?\d+)?)(?:\s+-?[\d.]+(?:e[-+]?\d+)?)*/gi, "[$1,$2]")
    .replace(/\(/g, "[")
    .replace(/\)/g, "]");
  try {
    const coords = JSON.parse(json);
    return m[1].toUpperCase() === "POLYGON"
      ? { type: "Polygon", coordinates: coords }
      : { type: "MultiPolygon", coordinates: coords };
  } catch {
    return null;
  }
}

// "2026-12-16 06:44:20" in the course's time zone → a Date.
export function localToDate(local: string, tz: string): Date | null {
  const m = local.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) {
    const d = new Date(local);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const [y, mo, d, h, mi, se] = m.slice(1).map((v) => Number(v ?? 0));
  const wall = Date.UTC(y, mo - 1, d, h, mi, se);
  const offset = (t: number) => {
    try {
      const p = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          hourCycle: "h23",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
          .formatToParts(new Date(t))
          .map((x) => [x.type, x.value]),
      );
      return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
    } catch {
      return 0;
    }
  };
  let t = wall - offset(wall);
  t = wall - offset(t); // once more, across a daylight-saving change
  return new Date(t);
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : v != null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

// One zone's conditions → a pogo_readings row.
export function readingRow(
  courseId: string,
  zone: { zone_name: string; zone_type_name?: string | null },
  c: Conditions,
  tz: string,
) {
  const at = localToDate(String(c.timestamp), tz);
  if (!at) return null;
  const ratings: Record<string, string> = {};
  const colors: Record<string, string> = {};
  const images: Record<string, string> = {};
  const values: Record<string, number | null> = {};
  for (const m of POGO_METRICS) {
    values[m.key] = num(c[`${m.key}_avg`]);
    const r = str(c[`${m.key}_avg_rating`]);
    const col = str(c[`${m.key}_avg_color`]);
    const img = str(c[`${m.key}_img`]);
    if (r) ratings[m.key] = r;
    if (col) colors[m.key] = col;
    if (img) {
      try {
        const u = new URL(img);
        if (HOST.test(u.hostname)) images[m.attr ?? m.key] = withoutKey(img);
      } catch {
        /* not a link */
      }
    }
  }
  return {
    course_id: courseId,
    zone_name: zone.zone_name,
    zone_type: zone.zone_type_name ?? null,
    read_local: String(c.timestamp),
    read_at: at.toISOString(),
    num_samples: num(c.num_samples),
    moisture: values.moisture,
    ec: values.ec,
    salinity_index: values.salinity_index,
    surface_heat_f: values.surface_heat_f,
    soil_temp_f: values.soil_temp_f,
    ratings,
    colors,
    images,
    img_extent: c.img_extent ?? null,
    notes: Array.isArray(c.notes) && c.notes.length ? c.notes : null,
  };
}

// ---- Sync ----

export type PogoCounts = { zones: number; readings: number; new_readings: number };

async function feedLinkFor(integrationId: string): Promise<string> {
  const { data, error } = await supabaseAdmin().rpc("integration_read_secret", {
    p_integration: integrationId,
  });
  if (error) throw new PogoError(`Couldn't read the saved POGO link: ${error.message}`);
  if (!data) throw new PogoError("No POGO feed link is saved for this course.");
  return String(data);
}

// Adds readings, skipping any already kept. Returns how many were new.
async function saveReadings(rows: NonNullable<ReturnType<typeof readingRow>>[]): Promise<number> {
  const db = supabaseAdmin();
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await db
      .from("pogo_readings")
      .upsert(rows.slice(i, i + 500), { onConflict: "course_id,zone_name,read_local", ignoreDuplicates: true })
      .select("id");
    if (error) throw new PogoError(error.message);
    added += data?.length ?? 0;
  }
  return added;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => ymd(new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000));

// Runs fn over items, a few at a time.
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

async function courseTz(courseId: string) {
  const { data } = await supabaseAdmin().from("courses").select("timezone").eq("id", courseId).maybeSingle();
  return data?.timezone || "UTC";
}

async function syncCourse(courseId: string, integrationId: string, feedUrl: string): Promise<PogoCounts> {
  const db = supabaseAdmin();
  const tz = await courseTz(courseId);
  const feed = await fetchFeed(feedUrl);

  const now = new Date().toISOString();
  const zones = feed.zones
    .filter((z) => str(z.zone_name))
    .map((z) => ({
      course_id: courseId,
      zone_id: Number.isFinite(Number(z.zone_id)) && z.zone_id != null ? Number(z.zone_id) : null,
      zone_name: z.zone_name.trim(),
      zone_type: z.zone_type_name ?? null,
      boundary: wktToGeoJSON(z.boundary),
      updated_at: now,
    }));
  if (zones.length) {
    const { error } = await db.from("pogo_zones").upsert(zones, { onConflict: "course_id,zone_name" });
    if (error) throw new PogoError(error.message);
  }

  // What Spectre had for each zone before this sync.
  const { data: before } = await db
    .from("pogo_latest")
    .select("zone_name, read_local")
    .eq("course_id", courseId)
    .limit(5000);
  const had = new Map((before ?? []).map((b) => [b.zone_name as string, b.read_local as string]));

  const rows = feed.zones
    .filter((z) => str(z.zone_name) && z.conditions?.timestamp)
    .map((z) => readingRow(courseId, { ...z, zone_name: z.zone_name.trim() }, z.conditions!, tz))
    .filter((r): r is NonNullable<typeof r> => r !== null);
  let fresh = await saveReadings(rows);

  // A zone read more than once since the last sync: fetch the sessions in
  // between from the history endpoint.
  const gaps = feed.zones.filter((z) => {
    const last = had.get(z.zone_name.trim());
    const ts = z.conditions?.timestamp;
    return z.zone_id != null && last && ts && String(ts).slice(0, 10) > last.slice(0, 10);
  });
  await pool(gaps, 4, async (z) => {
    const start = had.get(z.zone_name.trim())!.slice(0, 10);
    const end = String(z.conditions!.timestamp).slice(0, 10);
    for (let s = start; s <= end; s = addDays(s, 90)) {
      const e = addDays(s, 89) < end ? addDays(s, 89) : end;
      try {
        const recs = await fetchZoneHistory(feedUrl, Number(z.zone_id), s, e);
        const n = await saveReadings(
          recs.map((c) => readingRow(courseId, { ...z, zone_name: z.zone_name.trim() }, c, tz)).filter((r): r is NonNullable<typeof r> => r !== null),
        );
        fresh += n; // (not "fresh += await", which loses counts across the pool)
      } catch {
        /* the backfill or the next sync fills it */
      }
    }
  });

  // Non-secret details shown on the Integrations card.
  const { data: cur } = await db.from("course_integrations").select("config").eq("id", integrationId).maybeSingle();
  await db
    .from("course_integrations")
    .update({
      config: {
        ...((cur?.config as object) ?? {}),
        property_name: feed.property_name ?? null,
        property_link: feed.property_link ?? null,
        map_link: feed.map_link ?? null,
        feed: withoutKey(feedUrl),
      },
    })
    .eq("id", integrationId);

  return { zones: zones.length, readings: rows.length, new_readings: fresh };
}

// ---- History backfill ----
//
// Walks each zone back from today in 90-day windows (POGO's limit) until a
// whole year comes back empty. Long histories take many requests, so a run
// stops when its time is up and the next run carries on where it left off.

export type BackfillResult = { zones: number; done: number; added: number; error?: string };

const OLDEST = "2012-01-01";
const EMPTY_WINDOWS_TO_STOP = 4;

export async function runPogoBackfill(integrationId: string, budgetMs = 240_000): Promise<BackfillResult> {
  const t0 = Date.now();
  const db = supabaseAdmin();
  const { data: link } = await db
    .from("course_integrations")
    .select("id, course_id")
    .eq("id", integrationId)
    .eq("source", "pogo")
    .maybeSingle();
  if (!link) return { zones: 0, done: 0, added: 0, error: "That POGO link wasn't found." };
  const courseId = link.course_id as string;
  let feedUrl: string;
  try {
    feedUrl = await feedLinkFor(link.id);
  } catch (e) {
    return { zones: 0, done: 0, added: 0, error: (e as Error).message };
  }
  const tz = await courseTz(courseId);
  const { data: zoneRows } = await db
    .from("pogo_zones")
    .select("id, zone_id, zone_name, zone_type, history_from, history_empty, history_done")
    .eq("course_id", courseId)
    .limit(5000);
  const all = (zoneRows ?? []).filter((z) => z.zone_id != null);
  const todo = all.filter((z) => !z.history_done);
  let added = 0;
  let error: string | undefined;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());

  await pool(todo, 4, async (z) => {
    let from: string | null = z.history_from;
    let empty: number = z.history_empty ?? 0;
    let done = false;
    while (!done && Date.now() - t0 < budgetMs) {
      const end = from ? addDays(from, -1) : today;
      const start = addDays(end, -89);
      let recs: Conditions[];
      try {
        recs = await fetchZoneHistory(feedUrl, Number(z.zone_id), start, end);
      } catch (e) {
        error = (e as Error).message;
        return;
      }
      const n = await saveReadings(
        recs.map((c) => readingRow(courseId, { zone_name: z.zone_name, zone_type_name: z.zone_type }, c, tz)).filter((r): r is NonNullable<typeof r> => r !== null),
      );
      added += n;
      from = start;
      empty = recs.length ? 0 : empty + 1;
      done = empty >= EMPTY_WINDOWS_TO_STOP || start <= OLDEST;
      await db
        .from("pogo_zones")
        .update({ history_from: from, history_empty: empty, history_done: done })
        .eq("id", z.id);
    }
  });

  const { count } = await db
    .from("pogo_zones")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId)
    .eq("history_done", true);
  return { zones: all.length, done: count ?? 0, added, error };
}

export async function runPogoSync(integrationId: string): Promise<{ counts?: PogoCounts; error?: string }> {
  const db = supabaseAdmin();
  const { data: row } = await db
    .from("course_integrations")
    .select("id, course_id, status")
    .eq("id", integrationId)
    .eq("source", "pogo")
    .maybeSingle();
  if (!row) return { error: "That POGO link wasn't found." };

  const { data: run } = await db
    .from("integration_runs")
    .insert({ integration_id: row.id, course_id: row.course_id })
    .select("id")
    .single();
  try {
    const counts = await syncCourse(row.course_id, row.id, await feedLinkFor(row.id));
    const end = new Date().toISOString();
    if (run) await db.from("integration_runs").update({ finished_at: end, counts }).eq("id", run.id);
    await db
      .from("course_integrations")
      .update({
        status: row.status === "paused" ? "paused" : "active",
        last_run_at: end,
        last_error: null,
        updated_at: end,
      })
      .eq("id", row.id);
    return { counts };
  } catch (e) {
    const error = (e as Error).message || "The sync failed.";
    const end = new Date().toISOString();
    if (run) await db.from("integration_runs").update({ finished_at: end, error }).eq("id", run.id);
    await db
      .from("course_integrations")
      .update({ status: "error", last_run_at: end, last_error: error, updated_at: end })
      .eq("id", row.id);
    return { error };
  }
}

// POGO's feed only holds the latest reading, so a course page that's opened
// more than an hour after the last sync asks for a fresh one (waiting a few
// seconds at most; the daily sync covers the rest).
export async function refreshPogoIfStale(courseId: string, maxAgeMin = 60, waitMs = 6000) {
  const { data } = await supabaseAdmin()
    .from("course_integrations")
    .select("id, status, last_run_at")
    .eq("course_id", courseId)
    .eq("source", "pogo")
    .maybeSingle();
  if (!data || data.status === "paused") return;
  if (data.last_run_at && Date.now() - new Date(data.last_run_at).getTime() < maxAgeMin * 60_000) return;
  await Promise.race([runPogoSync(data.id), new Promise((r) => setTimeout(r, waitMs))]);
}

// A heatmap image for one zone's latest reading, fetched with the course's
// key. Returns null when there's none.
export async function pogoImage(
  courseId: string,
  zoneName: string,
  attr: string,
): Promise<{ body: ArrayBuffer; type: string } | null> {
  const db = supabaseAdmin();
  const [{ data: reading }, { data: link }] = await Promise.all([
    db
      .from("pogo_readings")
      .select("images")
      .eq("course_id", courseId)
      .eq("zone_name", zoneName)
      .order("read_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db.from("course_integrations").select("id").eq("course_id", courseId).eq("source", "pogo").maybeSingle(),
  ]);
  const path = (reading?.images as Record<string, string> | null)?.[attr];
  if (!path || !link) return null;
  const u = new URL(path);
  if (!HOST.test(u.hostname)) return null;
  const feed = await feedLinkFor(link.id);
  const res = await fetch(withKey(path, keyOf(feed)), { cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  return { body: await res.arrayBuffer(), type: res.headers.get("content-type") || "image/png" };
}
