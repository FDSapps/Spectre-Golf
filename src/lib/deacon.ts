// USGA Deacon: green testing data (soil, roll, drop, clipping yield).
//
// Deacon has no export or public API yet. Its web app reads JSON from
// deacon.usga.org/api behind the user's sign-in, so a script run in a
// browser signed in to Deacon (public/deacon-pull.js) collects the records
// and posts them, as Deacon sent them, to /api/integrations/deacon. This
// file turns those records into Spectre rows. When Deacon publishes an API,
// only the collecting changes; these shapes and tables stay.

import type { SupabaseClient } from "@supabase/supabase-js";

// ---- Deacon's records, as its web app receives them ----

type Point = { longitude: number; latitude: number };

export type DeaconSoilTest = {
  id: string;
  date: string;
  surfaceId: string;
  courseVersionId?: string;
  tineSize?: string;
  measurements: {
    epsilon?: number;
    soilMoisture?: number; // fraction, 0.30 = 30%
    soilSalinity?: number; // dS/m
    soilTemperature?: number; // °F
    coordinates?: Point;
    serialNumber?: string;
    date?: string;
  }[];
};

export type DeaconRollTest = {
  id: string;
  date: string;
  surfaceId: string;
  measurements: {
    id?: number;
    greenSpeed?: number; // inches
    trueness?: number;
    smoothness?: number;
    geoPosition?: Point;
    attempts?: {
      fileName?: string;
      serialNumber?: string;
      greenSpeed?: number;
      trueness?: number;
      smoothness?: number;
    }[];
  }[];
};

export type DeaconDropTest = {
  id: string;
  date: string;
  surfaceId: string;
  measurements: {
    fileName?: string;
    geoPosition?: Point;
    firmness?: number;
    serialNumber?: string;
  }[];
};

export type DeaconMetric = {
  id: string;
  dateTime: string;
  metricData: {
    type: string; // ClippingYield, ...
    values: { surfaceId: string; value: number | null; unit?: number }[];
  };
};

type SurfaceFields = {
  name?: string;
  holeNumber?: number;
  surfaceType?: number;
  polygon?: unknown;
  center?: unknown;
  area?: number; // acres
};
// Deacon serves surfaces flat ({id, name, ...}) to a plain request and as
// JSON:API ({id, attributes: {...}}) to its own app; both are accepted.
export type DeaconSurface = { id: string; attributes?: SurfaceFields } & SurfaceFields;

export type DeaconTarget = {
  id: string;
  type: string;
  startDate?: string;
  low?: number;
  high?: number;
};

// What the browser script posts. Any part may be missing; a pull sends
// surfaces and targets once, then tests in chunks.
export type DeaconPayload = {
  from?: string; // YYYY-MM-DD, the days this chunk covers
  to?: string;
  courseVersionId?: string;
  versionPath?: string;
  surfaces?: DeaconSurface[];
  targets?: DeaconTarget[];
  soil?: DeaconSoilTest[];
  roll?: DeaconRollTest[];
  drop?: DeaconDropTest[];
  metrics?: DeaconMetric[];
  done?: boolean; // last chunk of a pull
};

// ---- Spectre rows ----

// Deacon's surfaceType numbers, as seen at Temple Terrace. Unknown numbers
// fall back to the surface's name ("Green 9" -> green).
const SURFACE_KIND: Record<number, string> = {
  0: "rough",
  1: "green",
  2: "tee",
  3: "bunker",
  4: "fairway",
  8: "other",
};
function surfaceKind(s: SurfaceFields): string {
  const known = SURFACE_KIND[s.surfaceType ?? -1];
  if (known) return known;
  const n = (s.name ?? "").toLowerCase();
  for (const k of ["green", "fairway", "tee", "rough", "bunker", "water", "approach"])
    if (n.includes(k)) return k;
  return "other";
}

// Deacon's unit code for clipping yield at Temple Terrace (course set to oz).
const UNIT: Record<number, string> = { 536875009: "oz" };

const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number" && isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const round = (x: number | null, dp: number) =>
  x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp;

type SurfaceInfo = { name: string | null; hole: number | null };

export type TestRow = {
  course_id: string;
  source: "deacon";
  external_id: string;
  kind: "soil" | "roll" | "drop" | "clipping_yield";
  surface_external_id: string | null;
  surface_name: string | null;
  hole: number | null;
  tested_at: string;
  device_serial: string | null;
  reading_count: number;
  moisture_pct?: number | null;
  temperature_f?: number | null;
  salinity_ds_m?: number | null;
  green_speed_in?: number | null;
  smoothness?: number | null;
  trueness?: number | null;
  firmness?: number | null;
  clipping_yield?: number | null;
  clipping_yield_unit?: string | null;
  raw: unknown;
};

export type ReadingRow = {
  seq: number;
  measured_at?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  moisture_pct?: number | null;
  temperature_f?: number | null;
  salinity_ds_m?: number | null;
  epsilon?: number | null;
  green_speed_in?: number | null;
  smoothness?: number | null;
  trueness?: number | null;
  firmness?: number | null;
  attempts?: unknown;
};

export type Normalized = { test: TestRow; readings: ReadingRow[] }[];

export function normalizeTests(
  courseId: string,
  p: DeaconPayload,
  surfaces: Map<string, SurfaceInfo>,
): Normalized {
  const base = (id: string, surfaceId: string | null, at: string) => {
    const s = surfaceId ? surfaces.get(surfaceId) : undefined;
    return {
      course_id: courseId,
      source: "deacon" as const,
      external_id: id,
      surface_external_id: surfaceId,
      surface_name: s?.name ?? null,
      hole: s?.hole ?? null,
      tested_at: at,
    };
  };
  const out: Normalized = [];

  for (const t of p.soil ?? []) {
    const m = t.measurements ?? [];
    const readings: ReadingRow[] = m.map((r, i) => ({
      seq: i + 1,
      measured_at: r.date ?? null,
      latitude: r.coordinates?.latitude ?? null,
      longitude: r.coordinates?.longitude ?? null,
      moisture_pct: r.soilMoisture == null ? null : round(r.soilMoisture * 100, 3),
      temperature_f: r.soilTemperature ?? null,
      salinity_ds_m: r.soilSalinity ?? null,
      epsilon: r.epsilon ?? null,
    }));
    out.push({
      test: {
        ...base(t.id, t.surfaceId, t.date),
        kind: "soil",
        device_serial: m.find((r) => r.serialNumber)?.serialNumber ?? null,
        reading_count: m.length,
        moisture_pct: round(avg(readings.map((r) => r.moisture_pct)), 3),
        temperature_f: round(avg(readings.map((r) => r.temperature_f)), 2),
        salinity_ds_m: round(avg(readings.map((r) => r.salinity_ds_m)), 4),
        raw: t,
      },
      readings,
    });
  }

  for (const t of p.roll ?? []) {
    const m = t.measurements ?? [];
    const readings: ReadingRow[] = m.map((r, i) => ({
      seq: i + 1,
      latitude: r.geoPosition?.latitude ?? null,
      longitude: r.geoPosition?.longitude ?? null,
      green_speed_in: r.greenSpeed ?? null,
      smoothness: r.smoothness ?? null,
      trueness: r.trueness ?? null,
      attempts: r.attempts ?? null,
    }));
    out.push({
      test: {
        ...base(t.id, t.surfaceId, t.date),
        kind: "roll",
        device_serial:
          m.flatMap((r) => r.attempts ?? []).find((a) => a.serialNumber)
            ?.serialNumber ?? null,
        reading_count: m.length,
        green_speed_in: round(avg(readings.map((r) => r.green_speed_in)), 2),
        smoothness: round(avg(readings.map((r) => r.smoothness)), 4),
        trueness: round(avg(readings.map((r) => r.trueness)), 4),
        raw: t,
      },
      readings,
    });
  }

  for (const t of p.drop ?? []) {
    const m = t.measurements ?? [];
    const readings: ReadingRow[] = m.map((r, i) => ({
      seq: i + 1,
      latitude: r.geoPosition?.latitude ?? null,
      longitude: r.geoPosition?.longitude ?? null,
      firmness: r.firmness ?? null,
      // The GS3 names each drop's file with its time; keep it for reference.
      attempts: r.fileName ? { fileName: r.fileName } : null,
    }));
    out.push({
      test: {
        ...base(t.id, t.surfaceId, t.date),
        kind: "drop",
        device_serial: m.find((r) => r.serialNumber)?.serialNumber ?? null,
        reading_count: m.length,
        firmness: round(avg(readings.map((r) => r.firmness)), 4),
        raw: t,
      },
      readings,
    });
  }

  for (const e of p.metrics ?? []) {
    if (e.metricData?.type !== "ClippingYield") continue;
    for (const v of e.metricData.values ?? []) {
      if (v.value == null) continue;
      out.push({
        test: {
          ...base(`${e.id}:${v.surfaceId}`, v.surfaceId, e.dateTime),
          kind: "clipping_yield",
          device_serial: null,
          reading_count: 1,
          clipping_yield: v.value,
          clipping_yield_unit: v.unit != null ? (UNIT[v.unit] ?? String(v.unit)) : null,
          raw: { entryId: e.id, ...v },
        },
        readings: [],
      });
    }
  }
  return out;
}

export type IngestCounts = Partial<
  Record<"surfaces" | "targets" | "soil" | "roll" | "drop" | "clipping_yield", number>
>;

// Saves one posted chunk. Uses the service-role client (caller checks the
// token). Re-sending the same records replaces them.
export async function ingestDeacon(
  admin: SupabaseClient,
  courseId: string,
  p: DeaconPayload,
): Promise<IngestCounts> {
  const counts: IngestCounts = {};
  const now = new Date().toISOString();

  if (p.surfaces?.length) {
    const rows = p.surfaces.map((x) => {
      const s: SurfaceFields = x.attributes ?? x;
      return {
        course_id: courseId,
        source: "deacon",
        external_id: x.id,
        name: s.name ?? null,
        kind: surfaceKind(s),
        hole: s.holeNumber ?? null,
        area_acres: s.area ?? null,
        geom: s.polygon ?? null,
        center: s.center ?? null,
        raw: { surfaceType: s.surfaceType ?? null },
        updated_at: now,
      };
    });
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await admin
        .from("external_surfaces")
        .upsert(rows.slice(i, i + 200), { onConflict: "course_id,source,external_id" });
      if (error) throw new Error(`surfaces: ${error.message}`);
    }
    counts.surfaces = rows.length;
  }

  if (p.targets?.length) {
    const rows = p.targets.map((t) => ({
      course_id: courseId,
      source: "deacon",
      external_id: t.id,
      metric: t.type,
      start_date: t.startDate ?? null,
      low: t.low ?? null,
      high: t.high ?? null,
      raw: t,
      updated_at: now,
    }));
    const { error } = await admin
      .from("external_targets")
      .upsert(rows, { onConflict: "course_id,source,external_id" });
    if (error) throw new Error(`targets: ${error.message}`);
    counts.targets = rows.length;
  }

  const hasTests =
    (p.soil?.length ?? 0) + (p.roll?.length ?? 0) + (p.drop?.length ?? 0) + (p.metrics?.length ?? 0);
  if (!hasTests) return counts;

  // Surface names and holes, so each test reads "Green 9".
  const { data: sRows, error: sErr } = await admin
    .from("external_surfaces")
    .select("external_id, name, hole")
    .eq("course_id", courseId)
    .eq("source", "deacon");
  if (sErr) throw new Error(`surfaces: ${sErr.message}`);
  const surfaces = new Map<string, SurfaceInfo>(
    (sRows ?? []).map((s) => [s.external_id as string, { name: s.name, hole: s.hole }]),
  );

  const tests = normalizeTests(courseId, p, surfaces);
  for (let i = 0; i < tests.length; i += 100) {
    const chunk = tests.slice(i, i + 100);
    const { data: saved, error } = await admin
      .from("green_tests")
      .upsert(
        chunk.map((t) => ({ ...t.test, imported_at: now })),
        { onConflict: "course_id,source,external_id" },
      )
      .select("id, external_id");
    if (error) throw new Error(`tests: ${error.message}`);
    const idOf = new Map((saved ?? []).map((r) => [r.external_id as string, r.id as string]));
    const ids = [...idOf.values()];
    if (ids.length) {
      const { error: dErr } = await admin.from("green_test_readings").delete().in("test_id", ids);
      if (dErr) throw new Error(`readings: ${dErr.message}`);
    }
    const readings = chunk.flatMap((t) => {
      const id = idOf.get(t.test.external_id);
      return id ? t.readings.map((r) => ({ ...r, test_id: id })) : [];
    });
    for (let j = 0; j < readings.length; j += 500) {
      const { error: rErr } = await admin
        .from("green_test_readings")
        .insert(readings.slice(j, j + 500));
      if (rErr) throw new Error(`readings: ${rErr.message}`);
    }
    for (const t of chunk) counts[t.test.kind] = (counts[t.test.kind] ?? 0) + 1;
  }
  return counts;
}

// ---- Display helpers ----

// 78 inches -> 6′6″
export function feetInches(inches: number | null | undefined): string {
  if (inches == null) return "";
  const total = Math.round(inches);
  return `${Math.floor(total / 12)}′${total % 12}″`;
}

export const DEACON_KIND_LABEL: Record<TestRow["kind"], string> = {
  soil: "Soil test",
  roll: "Roll test",
  drop: "Drop test",
  clipping_yield: "Clipping yield",
};
