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
    zone_name: string;
    zone_type_name?: string | null;
    boundary?: string | null;
    conditions?: Conditions | null;
  }[];
};

export async function fetchFeed(feedUrl: string): Promise<PogoFeed> {
  let res: Response;
  try {
    res = await fetch(withKey(feedUrl, null), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    throw new PogoError(`Couldn't reach POGO (${(e as Error).message}).`);
  }
  if (!res.ok) {
    const why: Record<number, string> = {
      401: "POGO refused the key in the feed link (wrong, expired or revoked).",
      403: "POGO refused the key in the feed link (wrong, expired or revoked).",
      404: "POGO has no feed at that link.",
    };
    throw new PogoError(why[res.status] ?? `POGO answered ${res.status}.`);
  }
  const body = (await res.json()) as PogoFeed;
  if (!body || !Array.isArray(body.zones)) throw new PogoError("POGO's answer had no zones in it.");
  return body;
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

async function syncCourse(courseId: string, integrationId: string, feedUrl: string): Promise<PogoCounts> {
  const db = supabaseAdmin();
  const { data: course } = await db.from("courses").select("timezone").eq("id", courseId).maybeSingle();
  const tz = course?.timezone || "UTC";
  const feed = await fetchFeed(feedUrl);

  const now = new Date().toISOString();
  const zones = feed.zones
    .filter((z) => str(z.zone_name))
    .map((z) => ({
      course_id: courseId,
      zone_name: z.zone_name.trim(),
      zone_type: z.zone_type_name ?? null,
      boundary: wktToGeoJSON(z.boundary),
      updated_at: now,
    }));
  if (zones.length) {
    const { error } = await db.from("pogo_zones").upsert(zones, { onConflict: "course_id,zone_name" });
    if (error) throw new PogoError(error.message);
  }

  const rows = feed.zones
    .filter((z) => str(z.zone_name) && z.conditions?.timestamp)
    .map((z) => readingRow(courseId, { ...z, zone_name: z.zone_name.trim() }, z.conditions!, tz))
    .filter((r): r is NonNullable<typeof r> => r !== null);
  let fresh = rows.length;
  if (rows.length) {
    const { data: have } = await db
      .from("pogo_readings")
      .select("zone_name, read_local")
      .eq("course_id", courseId)
      .in("read_local", [...new Set(rows.map((r) => r.read_local))]);
    const seen = new Set((have ?? []).map((h) => `${h.zone_name}|${h.read_local}`));
    fresh = rows.filter((r) => !seen.has(`${r.zone_name}|${r.read_local}`)).length;
    const { error } = await db
      .from("pogo_readings")
      .upsert(rows, { onConflict: "course_id,zone_name,read_local" });
    if (error) throw new PogoError(error.message);
  }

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
