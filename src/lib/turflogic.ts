import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { shapeArea, isShape, type FeatureKind } from "@/lib/course-features";

// Turflogic's integration API (Turfscore). Spectre holds one read-only key
// for every Turflogic customer, kept on the server only (TURFLOGIC_API_KEY).
// Each Spectre course is linked to its Turflogic course on the Integrations
// page, and a sync copies that course's flights and Turfscores, moisture
// surveys, prescriptions, mapped outlines and irrigation heads.
//
// Turfscores belong to Turflogic: Spectre shows the numbers it is sent and
// never recomputes or explains them.

const BASE = (
  process.env.TURFLOGIC_API_URL || "https://staging.turfscore.ai/api/integrations/v1"
).replace(/\/+$/, "");

export const turflogicConfigured = () => Boolean(process.env.TURFLOGIC_API_KEY);

export class TurflogicError extends Error {}

async function get<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const key = process.env.TURFLOGIC_API_KEY;
  if (!key) throw new TurflogicError("Spectre's Turflogic key isn't set up yet.");
  const url = new URL(`${BASE}/${path.replace(/^\/+/, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  return fetchJson<T>(url.toString(), key);
}

async function fetchJson<T>(url: string, key: string, tries = 3): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (res.status === 429 && tries > 1) {
    const wait = Math.min(30, Number(res.headers.get("retry-after")) || 5);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return fetchJson<T>(url, key, tries - 1);
  }
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      detail = typeof body?.detail === "string" ? body.detail : JSON.stringify(body).slice(0, 200);
    } catch {
      /* not JSON */
    }
    const why: Record<number, string> = {
      401: "Turflogic refused Spectre's key (missing, expired or revoked).",
      403: "Spectre's Turflogic key isn't allowed this data, or the course has that feature off.",
      404: "Turflogic has no such course, or Spectre's key can't reach it.",
    };
    throw new TurflogicError(why[res.status] ?? `Turflogic answered ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  return (await res.json()) as T;
}

type Page<T> = { count: number; next: string | null; results: T[] };
type GeoPage<T> = { count: number; next: string | null; features: T[] };

// Follows "next" until it's null. The next link is Turflogic's own, so only
// ever follow one on the same host.
async function all<T>(path: string, params: Record<string, string | number>, geo = false): Promise<T[]> {
  const key = process.env.TURFLOGIC_API_KEY!;
  const out: T[] = [];
  let page = await get<Page<T> & GeoPage<T>>(path, { page_size: geo ? 200 : 1000, ...params });
  for (let i = 0; i < 200; i++) {
    out.push(...((geo ? page.features : page.results) ?? []));
    if (!page.next) break;
    if (new URL(page.next).host !== new URL(BASE).host) break;
    page = await fetchJson<Page<T> & GeoPage<T>>(page.next, key);
  }
  return out;
}

// ---- Courses (for linking) ----

export type TurflogicCourse = {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
  centroid: [number, number] | null;
  latest_flight_date: string | null;
  features: Record<string, boolean>;
};

export async function listTurflogicCourses(): Promise<TurflogicCourse[]> {
  const rows = await all<TurflogicCourse & { contact?: unknown }>("courses/", {});
  // Contacts aren't needed and aren't kept.
  return rows
    .map(({ id, name, city, state, centroid, latest_flight_date, features }) => ({
      id,
      name,
      city,
      state,
      centroid,
      latest_flight_date,
      features,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Best guesses first: name words in common, then distance.
export function rankMatches(
  courses: TurflogicCourse[],
  spectre: { name: string; latitude: number | null; longitude: number | null },
) {
  const words = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/[^a-z0-9 ]+/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !["golf", "club", "country", "the", "course"].includes(w)),
    );
  const mine = words(spectre.name);
  const miles = (c: TurflogicCourse) => {
    if (!c.centroid || spectre.latitude == null || spectre.longitude == null) return null;
    const [lon, lat] = c.centroid;
    const r = Math.PI / 180;
    const d =
      Math.acos(
        Math.min(
          1,
          Math.sin(lat * r) * Math.sin(spectre.latitude * r) +
            Math.cos(lat * r) * Math.cos(spectre.latitude * r) * Math.cos((lon - spectre.longitude) * r),
        ),
      ) * 3959;
    return d;
  };
  return courses
    .map((c) => {
      const w = words(c.name);
      const common = [...mine].filter((x) => w.has(x)).length;
      const d = miles(c);
      const score = common * 10 + (d == null ? 0 : d < 2 ? 15 : d < 25 ? 3 : 0);
      return { course: c, score, miles: d };
    })
    .sort((a, b) => b.score - a.score || a.course.name.localeCompare(b.course.name));
}

// ---- Sync ----

const KIND: Record<string, FeatureKind> = {
  green: "green",
  fairway: "fairway",
  teebox: "tee",
  rough: "rough",
  bunker: "bunker",
  water: "water",
  path: "path",
};

type GeoFeature = {
  id: string | number;
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown>;
};

export type SyncCounts = {
  flights: number;
  turfscores: number;
  moisture_surveys: number;
  prescriptions: number;
  outlines: number;
  irrigation_heads: number;
};

const day = (s: unknown) => (typeof s === "string" && s ? s.slice(0, 10) : null);

// Copies everything Turflogic has for one course. Full reloads each time:
// the API leaves deleted rows out of updated_since, and one course's data
// is small enough (a few thousand rows) to replace daily.
export async function syncTurflogicCourse(courseId: string, tlCourseId: number): Promise<SyncCounts> {
  const q = { course_id: tlCourseId };
  const now = new Date().toISOString();

  const [flights, scores] = await Promise.all([
    all<{ id: number; flight_date: string; status: string; updated_at: string }>("flights/", q),
    all<{
      flight_id: number;
      flight_date: string;
      course: unknown;
      holes: unknown;
      updated_at: string;
    }>("turfscores/", q),
  ]);
  const byFlight = new Map(scores.map((s) => [s.flight_id, s]));
  const flightRows = flights.map((f) => {
    const s = byFlight.get(f.id);
    return {
      course_id: courseId,
      flight_id: f.id,
      flight_date: day(f.flight_date) ?? day(s?.flight_date)!,
      status: f.status,
      scores: (s?.course ?? null) as object | null,
      holes: (s?.holes ?? null) as object | null,
      updated_at: s?.updated_at ?? f.updated_at,
      imported_at: now,
    };
  });
  // Scores for a flight the flight list didn't return (shouldn't happen).
  for (const s of scores)
    if (!flights.some((f) => f.id === s.flight_id))
      flightRows.push({
        course_id: courseId,
        flight_id: s.flight_id,
        flight_date: day(s.flight_date)!,
        status: "completed",
        scores: s.course as object | null,
        holes: s.holes as object | null,
        updated_at: s.updated_at,
        imported_at: now,
      });
  await replace("turflogic_flights", courseId, flightRows.filter((r) => r.flight_date));

  // Moisture surveys: only for courses with that feature on.
  let surveys: Record<string, unknown>[] = [];
  try {
    surveys = await all<Record<string, unknown>>("moisture-surveys/", q);
  } catch (e) {
    if (!(e instanceof TurflogicError) || !/feature/.test(e.message)) throw e;
  }
  await replace(
    "turflogic_moisture_surveys",
    courseId,
    surveys.map((s) => ({
      course_id: courseId,
      survey_id: s.id as number,
      survey_date: day(s.survey_date),
      pass_number: (s.pass_number as number) ?? null,
      area_sq_ft: (s.area_sq_ft as number) ?? null,
      bounds: s.bounds ?? null,
      layers: s.layers ?? null,
      updated_at: (s.updated_at as string) ?? null,
      imported_at: now,
    })),
  );

  // Prescriptions and their areas.
  let rx: Record<string, unknown>[] = [];
  let areas: GeoFeature[] = [];
  try {
    [rx, areas] = await Promise.all([
      all<Record<string, unknown>>("prescriptions/", q),
      all<GeoFeature>("application-areas/", q, true),
    ]);
  } catch (e) {
    if (!(e instanceof TurflogicError) || !/feature/.test(e.message)) throw e;
  }
  await replace(
    "turflogic_prescriptions",
    courseId,
    rx.map((p) => ({
      course_id: courseId,
      prescription_id: p.id as number,
      name: (p.name as string) ?? null,
      notes: (p.notes as string) || null,
      product_name: (p.product_name as string) ?? null,
      product_type: (p.product_type as string) ?? null,
      rate: (p.rate as number) ?? null,
      unit: (p.unit as string) ?? null,
      area_count: (p.application_area_count as number) ?? null,
      total_area_sq_ft: (p.total_area_sq_ft as number) ?? null,
      areas: {
        type: "FeatureCollection",
        features: areas.filter((a) => a.properties.prescription_id === p.id),
      },
      created_at: (p.created_at as string) ?? null,
      updated_at: (p.updated_at as string) ?? null,
      imported_at: now,
    })),
  );

  // Mapped outlines join the drawn course as source 'turflogic'.
  const features = await all<GeoFeature>("features/", q, true);
  const outlines = features
    .filter((f) => isShape(f.geometry))
    .map((f) => {
      const t = String(f.properties.feature_type ?? "");
      const hole = Number(f.properties.hole_number);
      const geom = f.geometry as Parameters<typeof shapeArea>[0];
      return {
        course_id: courseId,
        kind: KIND[t] ?? "other",
        hole: Number.isInteger(hole) && hole >= 1 && hole <= 72 ? hole : null,
        name: KIND[t] ? null : t === "maint_veg" ? "Maintained vegetation" : t === "waste" ? "Waste area" : t || null,
        geom,
        area_m2: Math.round(shapeArea(geom)),
        source: "turflogic",
        source_ref: String(f.id).slice(0, 80),
      };
    });
  await replace("course_features", courseId, outlines, { source: "turflogic" });

  const heads = await all<GeoFeature>("irrigation/", q, true);
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  await replace(
    "irrigation_heads",
    courseId,
    heads
      .filter((h) => h.geometry?.type === "Point")
      .map((h) => {
        const [lon, lat] = h.geometry!.coordinates as [number, number];
        const p = h.properties;
        return {
          course_id: courseId,
          source: "turflogic",
          external_id: String(h.id),
          longitude: lon,
          latitude: lat,
          radius_ft: num(p.radius_ft),
          head_type: str(p.head_type),
          nozzle_type: str(p.nozzle_type),
          zone: str(p.irrigation_zone),
          station: str(p.station_number),
          satellite: str(p.satellite_address),
          pump_station: str(p.pump_station),
          arc_degrees: num(p.swath_degrees),
          facing_degrees: num(p.centerline_degrees),
          updated_at: str(p.updated_at),
        };
      }),
    { source: "turflogic" },
  );

  return {
    flights: flightRows.length,
    turfscores: scores.length,
    moisture_surveys: surveys.length,
    prescriptions: rx.length,
    outlines: outlines.length,
    irrigation_heads: heads.length,
  };
}

// Replaces a course's rows in one table with a fresh copy.
async function replace(
  table: string,
  courseId: string,
  rows: Record<string, unknown>[],
  match: Record<string, string> = {},
) {
  const db = supabaseAdmin();
  let del = db.from(table).delete().eq("course_id", courseId);
  for (const [k, v] of Object.entries(match)) del = del.eq(k, v);
  const { error: delErr } = await del;
  if (delErr) throw new Error(`${table}: ${delErr.message}`);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from(table).insert(rows.slice(i, i + 500));
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

// Runs a sync for one integration row and records it, as Deacon pulls are.
export async function runTurflogicSync(integrationId: string): Promise<{ counts?: SyncCounts; error?: string }> {
  const db = supabaseAdmin();
  const { data: row } = await db
    .from("course_integrations")
    .select("id, course_id, config, status")
    .eq("id", integrationId)
    .eq("source", "turflogic")
    .maybeSingle();
  if (!row) return { error: "That Turflogic link wasn't found." };
  const tl = Number((row.config as { turflogic_course_id?: number })?.turflogic_course_id);
  if (!Number.isInteger(tl)) return { error: "No Turflogic course is linked." };

  const { data: run } = await db
    .from("integration_runs")
    .insert({ integration_id: row.id, course_id: row.course_id })
    .select("id")
    .single();
  try {
    const counts = await syncTurflogicCourse(row.course_id, tl);
    const end = new Date().toISOString();
    if (run)
      await db.from("integration_runs").update({ finished_at: end, counts }).eq("id", run.id);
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
    const finished = new Date().toISOString();
    if (run)
      await db.from("integration_runs").update({ finished_at: finished, error }).eq("id", run.id);
    await db
      .from("course_integrations")
      .update({ status: "error", last_run_at: finished, last_error: error, updated_at: finished })
      .eq("id", row.id);
    return { error };
  }
}
