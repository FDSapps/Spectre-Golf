import area from "@turf/area";
import centroid from "@turf/centroid";
import pointToLineDistance from "@turf/point-to-line-distance";
import type {
  Feature,
  LineString,
  MultiPolygon,
  Polygon,
  Position,
} from "geojson";

// The drawn course: one outline per green, fairway, tee, bunker, pond and
// so on. Shared by the server (imports) and the map (drawing, styles).

export const FEATURE_KINDS = [
  { key: "green", label: "Green", fill: "#5cbf5c", line: "#2f8a2f" },
  { key: "fairway", label: "Fairway", fill: "#9ed98a", line: "#5ea94a" },
  { key: "tee", label: "Tee", fill: "#7fcf7f", line: "#3f9a3f" },
  { key: "approach", label: "Approach", fill: "#b5e3a1", line: "#74b35e" },
  { key: "rough", label: "Rough", fill: "#cfe8c0", line: "#9cc487" },
  { key: "bunker", label: "Bunker", fill: "#f1e3b5", line: "#c9a95b" },
  { key: "water", label: "Water", fill: "#9cc9ee", line: "#4a8fc9" },
  { key: "path", label: "Cart path", fill: "#d9d9d9", line: "#9a9a9a" },
  { key: "building", label: "Building", fill: "#c9c3bb", line: "#8a8178" },
  { key: "other", label: "Other", fill: "#e6e6e6", line: "#a0a0a0" },
] as const;

export type FeatureKind = (typeof FEATURE_KINDS)[number]["key"];
export const KIND_KEYS = FEATURE_KINDS.map((k) => k.key) as FeatureKind[];
export const kindInfo = (k: string) =>
  FEATURE_KINDS.find((x) => x.key === k) ??
  FEATURE_KINDS[FEATURE_KINDS.length - 1];

export type Shape = Polygon | MultiPolygon;
export type CourseFeature = {
  id: string;
  kind: FeatureKind;
  hole: number | null;
  name: string | null;
  geom: Shape;
  area_m2: number | null;
  source: "osm" | "drawn" | "import" | "turflogic";
};
export type NewFeature = Omit<CourseFeature, "id" | "area_m2" | "source"> & {
  source_ref?: string | null;
};

export const ACRE_M2 = 4046.8564224;
export const acres = (m2: number) => m2 / ACRE_M2;

export function shapeArea(geom: Shape): number {
  return area({ type: "Feature", properties: {}, geometry: geom });
}

export function isShape(g: unknown): g is Shape {
  const x = g as Shape;
  if (
    !x ||
    (x.type !== "Polygon" && x.type !== "MultiPolygon") ||
    !Array.isArray(x.coordinates)
  )
    return false;
  const rings = x.type === "Polygon" ? x.coordinates : x.coordinates.flat();
  return (
    rings.length > 0 &&
    rings.every(
      (r) =>
        Array.isArray(r) &&
        r.length >= 4 &&
        r.every(
          (p) =>
            Array.isArray(p) &&
            typeof p[0] === "number" &&
            typeof p[1] === "number" &&
            Math.abs(p[0]) <= 180 &&
            Math.abs(p[1]) <= 90,
        ),
    )
  );
}

// ---- Guessing what an imported shape is, from its attributes ----

const WORDS: [FeatureKind, RegExp][] = [
  ["bunker", /bunker|sand|trap/i],
  ["water", /water|pond|lake|hazard|creek|stream/i],
  ["green", /\bgreens?\b|putting/i],
  ["tee", /\btees?\b|tee ?box/i],
  ["approach", /approach|collar|apron|surround/i],
  ["fairway", /fairway/i],
  ["rough", /rough/i],
  ["path", /path|cart/i],
  ["building", /building|clubhouse|shed|barn/i],
];

export function guessKind(
  props: Record<string, unknown> | null | undefined,
): FeatureKind {
  if (!props) return "other";
  const golf = typeof props.golf === "string" ? props.golf : null;
  if (golf) {
    const m: Record<string, FeatureKind> = {
      green: "green",
      fairway: "fairway",
      tee: "tee",
      bunker: "bunker",
      water_hazard: "water",
      lateral_water_hazard: "water",
      rough: "rough",
      driving_range: "other",
      cartpath: "path",
      path: "path",
      clubhouse: "building",
    };
    if (m[golf]) return m[golf];
  }
  if (props.natural === "water" || props.water) return "water";
  if (props.natural === "sand") return "bunker";
  if (props.building) return "building";
  const text = Object.values(props)
    .filter((v) => typeof v === "string")
    .join(" ");
  for (const [k, re] of WORDS) if (re.test(text)) return k;
  return "other";
}

export function guessHole(
  props: Record<string, unknown> | null | undefined,
): number | null {
  if (!props) return null;
  for (const key of Object.keys(props)) {
    if (!/^(hole|hole_?no|hole_?num(ber)?|ref)$/i.test(key)) continue;
    const n = parseInt(String(props[key]), 10);
    if (n >= 1 && n <= 72) return n;
  }
  const name = Object.values(props).find(
    (v) => typeof v === "string" && /hole\s*#?\s*\d+/i.test(v),
  ) as string | undefined;
  if (name) {
    const n = parseInt(name.replace(/.*hole\s*#?\s*/i, ""), 10);
    if (n >= 1 && n <= 72) return n;
  }
  return null;
}

// Turns any GeoJSON (a FeatureCollection, Feature or bare geometry, or a
// list of collections as a multi-layer shapefile gives) into course features.
// Lines and points are skipped: only areas are kept.
export function geojsonToFeatures(input: unknown): NewFeature[] {
  const out: NewFeature[] = [];
  const visit = (x: unknown) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) return x.forEach(visit);
    const o = x as {
      type?: string;
      features?: unknown[];
      geometry?: unknown;
      properties?: Record<string, unknown>;
      geometries?: unknown[];
    };
    if (o.type === "FeatureCollection") return o.features?.forEach(visit);
    if (o.type === "GeometryCollection")
      return o.geometries?.forEach((g) =>
        visit({ type: "Feature", geometry: g, properties: {} }),
      );
    if (o.type === "Feature") {
      const g = o.geometry as { type?: string };
      if (g?.type === "GeometryCollection") {
        (g as { geometries?: unknown[] }).geometries?.forEach((gg) =>
          visit({ type: "Feature", geometry: gg, properties: o.properties }),
        );
        return;
      }
      if (!isShape(g)) return;
      const props = o.properties ?? {};
      const name = ["name", "Name", "NAME", "label", "Label"]
        .map((k) => props[k])
        .find((v) => typeof v === "string") as string | undefined;
      out.push({
        kind: guessKind(props),
        hole: guessHole(props),
        name: name?.slice(0, 80) ?? null,
        geom: g as Shape,
      });
      return;
    }
    if (isShape(o))
      out.push({ kind: "other", hole: null, name: null, geom: o as Shape });
  };
  visit(input);
  return out;
}

// ---- OpenStreetMap (Overpass "out geom" JSON) ----

type OsmEl = {
  type: "way" | "relation" | "node";
  id: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
  members?: {
    type: string;
    role: string;
    geometry?: { lat: number; lon: number }[];
  }[];
};

const ring = (pts: { lat: number; lon: number }[]): Position[] =>
  pts.map((p) => [p.lon, p.lat]);
const closed = (r: Position[]) =>
  r.length >= 4 &&
  r[0][0] === r[r.length - 1][0] &&
  r[0][1] === r[r.length - 1][1];

// Joins way pieces of a multipolygon relation into closed rings.
function joinRings(parts: Position[][]): Position[][] {
  const rings: Position[][] = [];
  const pool = parts.map((p) => [...p]);
  while (pool.length) {
    let cur = pool.shift()!;
    let grew = true;
    while (!closed(cur) && grew) {
      grew = false;
      const end = cur[cur.length - 1];
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const same = (a: Position, b: Position) =>
          a[0] === b[0] && a[1] === b[1];
        if (same(p[0], end)) cur = cur.concat(p.slice(1));
        else if (same(p[p.length - 1], end))
          cur = cur.concat([...p].reverse().slice(1));
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (closed(cur)) rings.push(cur);
  }
  return rings;
}

export function osmToFeatures(json: { elements?: OsmEl[] }): NewFeature[] {
  const els = json.elements ?? [];
  const holes = els
    .filter(
      (e) =>
        e.type === "way" &&
        e.tags?.golf === "hole" &&
        e.geometry &&
        e.geometry.length >= 2,
    )
    .map((e) => ({
      n: parseInt(e.tags?.ref ?? "", 10),
      line: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: ring(e.geometry!) },
      } as Feature<LineString>,
    }))
    .filter((h) => h.n >= 1 && h.n <= 72);

  const out: NewFeature[] = [];
  for (const e of els) {
    const tags = e.tags ?? {};
    const kind = guessKind(tags);
    if (kind === "other" && !tags.golf) continue;
    if (tags.golf === "hole" || tags.golf === "pin") continue;
    let geom: Shape | null = null;
    if (e.type === "way" && e.geometry) {
      const r = ring(e.geometry);
      if (closed(r)) geom = { type: "Polygon", coordinates: [r] };
    } else if (e.type === "relation" && e.members) {
      const outer = joinRings(
        e.members
          .filter((m) => m.role !== "inner" && m.geometry)
          .map((m) => ring(m.geometry!)),
      );
      const inner = joinRings(
        e.members
          .filter((m) => m.role === "inner" && m.geometry)
          .map((m) => ring(m.geometry!)),
      );
      if (outer.length === 1)
        geom = { type: "Polygon", coordinates: [outer[0], ...inner] };
      else if (outer.length > 1)
        geom = { type: "MultiPolygon", coordinates: outer.map((o) => [o]) };
    }
    if (!geom) continue;
    out.push({
      kind,
      hole: guessHole(tags) ?? nearestHole(geom, holes),
      name: tags.name?.slice(0, 80) ?? null,
      geom,
      source_ref: `${e.type}/${e.id}`,
    });
  }
  return out;
}

// The hole whose centre line passes closest (within 60 m) to the shape.
function nearestHole(
  geom: Shape,
  holes: { n: number; line: Feature<LineString> }[],
): number | null {
  if (!holes.length) return null;
  const c = centroid({ type: "Feature", properties: {}, geometry: geom });
  let best: { n: number; d: number } | null = null;
  for (const h of holes) {
    const d = pointToLineDistance(c, h.line, { units: "meters" });
    if (!best || d < best.d) best = { n: h.n, d };
  }
  return best && best.d <= 60 ? best.n : null;
}

// One Overpass query: every golf feature within ~1.5 km of the course, plus
// ponds and sand inside the course boundary (not every lake nearby).
export function overpassQuery(lat: number, lng: number, radius = 1500): string {
  const a = `(around:${radius},${lat.toFixed(6)},${lng.toFixed(6)})`;
  return [
    "[out:json][timeout:25];",
    `(way["leisure"="golf_course"]${a};relation["leisure"="golf_course"]${a};)->.gc;`,
    ".gc map_to_area->.a;",
    `(way["golf"]${a};relation["golf"]${a};way["natural"="water"](area.a);relation["natural"="water"](area.a);way["natural"="sand"](area.a););`,
    "out tags geom;",
  ].join("");
}
