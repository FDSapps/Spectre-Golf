"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type * as Leaflet from "leaflet";
import type { Feature } from "geojson";
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import {
  acres,
  FEATURE_KINDS,
  geojsonToFeatures,
  kindInfo,
  osmToFeatures,
  overpassQuery,
  shapeArea,
  type CourseFeature,
  type FeatureKind,
  type Shape,
} from "@/lib/course-features";
import {
  clearDrawingAction,
  deleteFeatureAction,
  importFileAction,
  importOsmFeaturesAction,
  saveFeatureAction,
  type Result,
} from "@/app/courses/[courseId]/layout/actions";

// A server action's answer: its value, or its error shown as a message.
function must<T>(r: Result<T>): T {
  if (r.error) throw new Error(r.error);
  return r as T;
}

// Public OpenStreetMap data servers; the main one is often busy.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
async function fetchOsm(lat: number, lng: number): Promise<unknown> {
  const body = new URLSearchParams({ data: overpassQuery(lat, lng) });
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        body,
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return await res.json();
    } catch {
      // try the next server
    }
  }
  throw new Error(
    "The OpenStreetMap data service is busy right now. Try again in a minute, or draw or import outlines instead.",
  );
}

type Base = "satellite" | "map" | "drawing";
const BASES: Record<
  Base,
  { label: string; url?: string; options?: Leaflet.TileLayerOptions }
> = {
  satellite: {
    label: "Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
    },
  },
  // OpenStreetMap draws golf courses: fairways, greens, tees, bunkers, water.
  map: {
    label: "Map",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: {
      maxZoom: 21,
      maxNativeZoom: 19,
      attribution: "© OpenStreetMap contributors",
    },
  },
  // Only Spectre's own drawing of the course, on a plain background.
  drawing: { label: "Drawing" },
};

export type MapLayer = {
  id: string;
  title: string;
  color: string;
  count: number;
  source: string;
};

// POGO moisture meter zones with their latest reading (see pogo_readings).
export type PogoZone = {
  name: string;
  type: string | null;
  boundary: Feature["geometry"] | null;
  readAt: string | null;
  samples: number | null;
  values: Record<string, number | null>;
  ratings: Record<string, string>;
  colors: Record<string, string>;
  images: string[]; // attribute codes with a heatmap (M, E, S, T)
  extent: {
    min_lng: number;
    max_lng: number;
    min_lat: number;
    max_lat: number;
  } | null;
};
const POGO_MEASURES = [
  { attr: "M", key: "moisture", label: "Moisture", unit: "%", digits: 1 },
  { attr: "E", key: "ec", label: "EC", unit: " dS/m", digits: 2 },
  { attr: "S", key: "salinity_index", label: "Salinity", unit: "", digits: 1 },
  {
    attr: "T",
    key: "surface_heat_f",
    label: "Surface temp",
    unit: "°F",
    digits: 0,
  },
] as const;
const POGO_RATINGS = [
  ["Critically Low", "#AF4440"],
  ["Low", "#C2AE96"],
  ["Optimal", "#2D882D"],
  ["High", "#4EC3DA"],
  ["Critically High", "#1C5195"],
] as const;

const SOURCE_LABEL = {
  osm: "OpenStreetMap",
  drawn: "Drawn in Spectre",
  import: "Imported file",
  turflogic: "Turflogic",
} as const;

const fmtAcres = (m2: number) => {
  const a = acres(m2);
  return a >= 10 ? a.toFixed(1) : a.toFixed(2);
};

type Pending = { geom: Shape; layer: Leaflet.Layer };

// Course Layout: layer cards on the left (each can be shown or hidden), the
// map on the right. The course drawing (greens, fairways, tees, bunkers,
// water) is pulled from OpenStreetMap, imported from a file, or drawn here.
export function LayoutMap({
  courseId,
  center,
  layers,
  features,
  canEdit,
  settingsHref,
  pogo = [],
}: {
  courseId: string;
  center: { lat: number; lng: number } | null;
  layers: MapLayer[];
  features: CourseFeature[];
  canEdit: boolean;
  settingsHref: string | null;
  pogo?: PogoZone[];
}) {
  const router = useRouter();
  const [shown, setShown] = useState<Record<string, boolean>>(() => ({
    course: true,
    ...Object.fromEntries(layers.map((l) => [l.id, true])),
  }));
  const [open, setOpen] = useState<string | null>(null);
  const [base, setBase] = useState<Base>("satellite");
  const [ready, setReady] = useState(0); // bumps once the map exists
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [editing, setEditing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [expanded, setExpanded] = useState(false);

  const box = useRef<HTMLDivElement>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const tilesRef = useRef<Leaflet.TileLayer | null>(null);
  const shapesRef = useRef<Leaflet.GeoJSON | null>(null);
  const pogoRef = useRef<Leaflet.LayerGroup | null>(null);
  const [pogoAttr, setPogoAttr] =
    useState<(typeof POGO_MEASURES)[number]["attr"]>("M");
  const layerById = useRef(new Map<string, Leaflet.Path>());
  const fitted = useRef(false);

  const selected = features.find((f) => f.id === selectedId) ?? null;
  const totals = useMemo(() => {
    const t = new Map<FeatureKind, { n: number; m2: number }>();
    for (const f of features) {
      const cur = t.get(f.kind) ?? { n: 0, m2: 0 };
      cur.n += 1;
      cur.m2 += Number(f.area_m2 ?? 0);
      t.set(f.kind, cur);
    }
    return FEATURE_KINDS.filter((k) => t.has(k.key)).map((k) => ({
      ...k,
      ...t.get(k.key)!,
    }));
  }, [features]);

  // Create the map once a location is known.
  useEffect(() => {
    if (!center || !box.current) return;
    let map: Leaflet.Map | null = null;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      await import("@geoman-io/leaflet-geoman-free");
      if (cancelled || !box.current) return;
      LRef.current = L;
      map = L.map(box.current, { zoomControl: true, maxZoom: 21 }).setView(
        [center.lat, center.lng],
        16,
      );
      map.pm.setGlobalOptions({
        snappable: true,
        allowSelfIntersection: false,
      });
      mapRef.current = map;
      setReady((n) => n + 1);
    })();
    return () => {
      cancelled = true;
      map?.remove();
      mapRef.current = null;
      tilesRef.current = null;
      shapesRef.current = null;
      fitted.current = false;
    };
  }, [center]);

  // Leaflet must be told when its box changes size (taller window, expand).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !box.current) return;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [ready]);

  // Expanded: Esc returns to the page; the page behind stops scrolling.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !drawing) setExpanded(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded, drawing]);

  // Background: satellite photos, a street map, or nothing (drawing only).
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    tilesRef.current?.remove();
    tilesRef.current = null;
    const b = BASES[base];
    if (b.url) tilesRef.current = L.tileLayer(b.url, b.options).addTo(map);
    map.getContainer().style.background = base === "drawing" ? "#f3f5f0" : "";
  }, [base, ready]);

  // The course drawing.
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    shapesRef.current?.remove();
    layerById.current.clear();
    if (!shown.course || !features.length) return;
    const labelled = new Set<number>();
    const group = L.geoJSON(undefined, {
      style: (feat) => {
        const k = kindInfo(feat?.properties?.kind);
        const sel = feat?.properties?.id === selectedId;
        return {
          color: sel ? "#0f1f3a" : k.line,
          weight: sel ? 3 : 1.5,
          fillColor: k.fill,
          fillOpacity: base === "drawing" ? 0.95 : 0.6,
        };
      },
    });
    // Smaller shapes on top, so a green isn't hidden under its fairway.
    const order = [...features].sort(
      (a, b) => Number(b.area_m2 ?? 0) - Number(a.area_m2 ?? 0),
    );
    for (const f of order) {
      const feat: Feature<Shape> = {
        type: "Feature",
        properties: { id: f.id, kind: f.kind, hole: f.hole },
        geometry: f.geom,
      };
      group.addData(feat);
    }
    group.eachLayer((lyr) => {
      const path = lyr as Leaflet.Path & {
        feature?: {
          properties: { id: string; kind: string; hole: number | null };
        };
      };
      const p = path.feature?.properties;
      if (!p) return;
      layerById.current.set(p.id, path);
      path.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        if (pending || drawing) return;
        setSelectedId((cur) => (cur === p.id ? null : p.id));
        setOpen("course");
      });
      // Hole numbers on each hole's green.
      if (p.kind === "green" && p.hole && !labelled.has(p.hole)) {
        labelled.add(p.hole);
        path.bindTooltip(String(p.hole), {
          permanent: true,
          direction: "center",
          className: "hole-label",
        });
      }
    });
    group.addTo(map);
    shapesRef.current = group;
    if (!fitted.current) {
      fitted.current = true;
      const bounds = group.getBounds();
      if (bounds.isValid()) map.fitBounds(bounds, { padding: [24, 24] });
    }
  }, [features, shown.course, selectedId, base, ready, pending, drawing]);

  // POGO heatmaps (served through Spectre, so POGO's key stays on the
  // server) with each zone's outline in POGO's rating color.
  useEffect(() => {
    const map = mapRef.current;
    const L = LRef.current;
    if (!map || !L) return;
    pogoRef.current?.remove();
    pogoRef.current = null;
    if (!shown.pogo || !pogo.length) return;
    const m = POGO_MEASURES.find((x) => x.attr === pogoAttr)!;
    const group = L.layerGroup();
    for (const z of pogo) {
      const hasImg = z.extent && z.images.includes(m.attr);
      if (hasImg && z.extent) {
        const q = new URLSearchParams({
          zone: z.name,
          attr: m.attr,
          t: z.readAt ?? "",
        });
        L.imageOverlay(
          `/api/courses/${courseId}/pogo/image?${q}`,
          [
            [z.extent.min_lat, z.extent.min_lng],
            [z.extent.max_lat, z.extent.max_lng],
          ],
          { opacity: 0.9, interactive: false },
        ).addTo(group);
      }
      if (z.boundary) {
        const color = z.colors[m.key] ?? "#ffffff";
        const v = z.values[m.key];
        const outline = L.geoJSON(
          { type: "Feature", properties: {}, geometry: z.boundary } as Feature,
          {
            style: {
              color: hasImg ? "#ffffff" : color,
              weight: hasImg ? 1.5 : 2,
              fillColor: color,
              fillOpacity: hasImg ? 0 : v == null ? 0 : 0.45,
            },
          },
        );
        outline.bindTooltip(
          `<b>${escapeHtml(z.name)}</b><br>${m.label}: ${v == null ? "no reading" : `${v.toFixed(m.digits)}${m.unit}`}${z.ratings[m.key] ? ` · ${escapeHtml(z.ratings[m.key])}` : ""}${z.readAt ? `<br>${new Date(z.readAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}`,
          { sticky: true },
        );
        outline.addTo(group);
      }
    }
    group.addTo(map);
    pogoRef.current = group;
  }, [pogo, pogoAttr, shown.pogo, ready, courseId]);

  // Finished drawing a new shape: ask what it is.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onCreate = (e: { layer: Leaflet.Layer }) => {
      const geo = (e.layer as Leaflet.Polygon).toGeoJSON().geometry as Shape;
      setDrawing(false);
      setPending({ geom: geo, layer: e.layer });
      setSelectedId(null);
      setOpen("course");
    };
    map.on("pm:create", onCreate);
    return () => {
      map.off("pm:create", onCreate);
    };
  }, [ready]);

  const run = useCallback(
    async (fn: () => Promise<string | void>) => {
      setBusy(true);
      setMsg(null);
      try {
        const text = await fn();
        if (text) setMsg({ text });
        router.refresh();
      } catch (e) {
        setMsg({ text: (e as Error).message, bad: true });
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  const pullOsm = () =>
    run(async () => {
      if (!center) throw new Error("Add the course's coordinates first.");
      setOpen("course");
      const found = osmToFeatures(
        (await fetchOsm(center.lat, center.lng)) as Parameters<
          typeof osmToFeatures
        >[0],
      ).map((f) => ({ ...f, geom: roundShape(f.geom) }));
      if (!found.length)
        return "OpenStreetMap has no outlines for this course yet.";
      const { count } = must(await importOsmFeaturesAction(courseId, found));
      fitted.current = false;
      return `${count} outlines pulled from OpenStreetMap.`;
    });

  // Michael (Dec 14): the course should map itself. The first time the
  // Layout page opens with nothing drawn, pull the outlines automatically
  // (again at most once a day if OpenStreetMap had nothing).
  const autoTried = useRef(false);
  useEffect(() => {
    if (!ready || !canEdit || !center || features.length || autoTried.current)
      return;
    autoTried.current = true;
    const key = `spectre-osm-auto-${courseId}`;
    const last = Number(localStorage.getItem(key) ?? 0);
    if (Date.now() - last < 86_400_000) return;
    localStorage.setItem(key, String(Date.now()));
    pullOsm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, canEdit, center, features.length, courseId]);

  const startDraw = () => {
    const map = mapRef.current;
    if (!map) return;
    setOpen("course");
    setSelectedId(null);
    setDrawing(true);
    map.pm.enableDraw("Polygon", { finishOn: "dblclick" });
  };
  const cancelDraw = () => {
    mapRef.current?.pm.disableDraw();
    setDrawing(false);
    pending?.layer.remove();
    setPending(null);
  };

  const startEdit = () => {
    if (!selected) return;
    const path = layerById.current.get(selected.id) as
      | (Leaflet.Polygon & { pm: { enable: (o?: object) => void } })
      | undefined;
    path?.pm.enable({ allowSelfIntersection: false });
    setEditing(true);
  };
  const stopEdit = () => {
    if (!selected) return;
    const path = layerById.current.get(selected.id) as
      | (Leaflet.Polygon & { pm: { disable: () => void } })
      | undefined;
    path?.pm.disable();
    setEditing(false);
  };
  const editedShape = (): Shape | null => {
    if (!selected) return null;
    const path = layerById.current.get(selected.id) as
      | Leaflet.Polygon
      | undefined;
    return (path?.toGeoJSON().geometry as Shape) ?? null;
  };

  const onFile = async (file: File) => {
    await run(async () => {
      const name = file.name.toLowerCase();
      let data: unknown;
      if (name.endsWith(".zip")) {
        const shp = (await import("shpjs")).default;
        data = await shp(await file.arrayBuffer());
      } else if (name.endsWith(".kml")) {
        const { kml } = await import("@tmcw/togeojson");
        data = kml(
          new DOMParser().parseFromString(await file.text(), "text/xml"),
        );
      } else {
        data = JSON.parse(await file.text());
      }
      const found = geojsonToFeatures(data).map((f) => ({
        ...f,
        geom: roundShape(f.geom),
      }));
      if (!found.length)
        throw new Error(
          "No outlines found. Use a zipped shapefile (with its .prj), GeoJSON or KML with areas (polygons).",
        );
      const { count } = must(await importFileAction(courseId, found));
      fitted.current = false;
      const unknown = found.filter((f) => f.kind === "other").length;
      return `${count} outlines imported.${unknown ? ` ${unknown} couldn't be identified: click each one to set what it is.` : ""}`;
    });
  };

  const layerCard = (l: MapLayer) => {
    const on = open === l.id;
    return (
      <div key={l.id} className="sec-item" data-on={on}>
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col text-left"
          onClick={() => setOpen(on ? null : l.id)}
        >
          <span className="flex items-center gap-2 font-semibold">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: l.color }}
            />
            {l.title}
          </span>
          <span className="sec-item-sub text-[12.5px]">
            {l.count ? `${l.count} on the map` : "No data yet"}
          </span>
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={shown[l.id]}
          aria-label={`Show ${l.title}`}
          className="switch scale-90"
          onClick={() => setShown((s) => ({ ...s, [l.id]: !s[l.id] }))}
        />
      </div>
    );
  };

  const selectedLayer = layers.find((l) => l.id === open);
  const totalM2 = features.reduce((s, f) => s + Number(f.area_m2 ?? 0), 0);

  return (
    <div
      className={
        expanded
          ? "fixed inset-0 z-[100] flex flex-col overflow-hidden bg-white md:flex-row"
          : "card flex flex-col overflow-hidden md:flex-row"
      }
    >
      <div
        className={`flex w-full shrink-0 flex-col gap-2 border-[var(--hair)] p-3 md:w-[300px] md:border-r ${expanded ? "max-h-[30vh] overflow-y-auto md:max-h-none" : ""}`}
      >
        <span className="lbl px-1">Layers</span>
        {layerCard({
          id: "course",
          title: "Course drawing",
          color: "#5cbf5c",
          count: features.length,
          source: "",
        })}
        {layers.map(layerCard)}
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          className={`relative bg-[#dfe5eb] ${expanded ? "min-h-[300px] flex-1" : "h-[max(460px,calc(100dvh-220px))]"}`}
        >
          {center ? (
            <>
              <div ref={box} className="absolute inset-0" />
              <div
                role="group"
                aria-label="Map style"
                className="absolute right-3 top-3 z-[500] flex rounded-full bg-white p-0.5 text-[12.5px] font-semibold shadow"
              >
                {(Object.keys(BASES) as Base[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={base === k}
                    onClick={() => setBase(k)}
                    className={`min-h-[30px] rounded-full px-3 ${base === k ? "bg-[var(--accent)] text-white" : "text-[var(--ink-2)]"}`}
                  >
                    {BASES[k].label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-pressed={expanded}
                title={
                  expanded
                    ? "Back to page (Esc)"
                    : "Expand map to fill the screen"
                }
                className="absolute right-3 top-[52px] z-[500] inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-semibold text-[var(--ink-2)] shadow"
              >
                <svg
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {expanded ? (
                    <path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" />
                  ) : (
                    <path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4" />
                  )}
                </svg>
                {expanded ? "Exit full screen" : "Expand"}
              </button>
              {canEdit && !drawing && !pending && (
                <div className="absolute bottom-6 left-3 z-[500] flex flex-wrap gap-1.5 rounded-xl bg-white p-1.5 shadow">
                  <button
                    type="button"
                    className="btn-pri min-h-[32px] px-3 text-[13px]"
                    disabled={busy}
                    onClick={startDraw}
                  >
                    Draw an outline
                  </button>
                  <button
                    type="button"
                    className="btn min-h-[32px] px-3 text-[13px]"
                    disabled={busy}
                    onClick={pullOsm}
                  >
                    {busy ? "Working…" : "Pull from OpenStreetMap"}
                  </button>
                  <label className="btn inline-flex min-h-[32px] cursor-pointer items-center px-3 text-[13px]">
                    Import file
                    <input
                      type="file"
                      accept=".zip,.geojson,.json,.kml"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) {
                          setOpen("course");
                          onFile(f);
                        }
                      }}
                    />
                  </label>
                </div>
              )}
              {drawing && (
                <div className="absolute left-1/2 top-3 z-[500] -translate-x-1/2 rounded-full bg-[#0f1f3a] px-4 py-2 text-[12.5px] text-white shadow">
                  Click points around the edge. Click the first point again, or
                  double-click, to finish.{" "}
                  <button className="ml-2 underline" onClick={cancelDraw}>
                    Cancel
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-[var(--ink-2)]">
              <span className="font-semibold">
                The map needs the course&rsquo;s location.
              </span>
              <span className="text-sm">
                Add it under Map location in the course&rsquo;s settings.
              </span>
              {settingsHref && (
                <a
                  href={settingsHref}
                  className="btn-pri mt-1 inline-flex items-center"
                >
                  Add map location
                </a>
              )}
            </div>
          )}
        </div>

        <div
          className={
            expanded ? "max-h-[40vh] shrink-0 overflow-y-auto" : "contents"
          }
        >
          {open === "course" && (
            <div className="flex flex-col gap-3 border-t border-[var(--hair)] p-4">
              {pending ? (
                <FeatureForm
                  title="New outline"
                  area={shapeArea(pending.geom)}
                  busy={busy}
                  onCancel={cancelDraw}
                  onSave={(kind, hole, name) =>
                    run(async () => {
                      must(
                        await saveFeatureAction(courseId, null, {
                          kind,
                          hole,
                          name,
                          geom: roundShape(pending.geom),
                        }),
                      );
                      pending.layer.remove();
                      setPending(null);
                      return `${kindInfo(kind).label} saved.`;
                    })
                  }
                />
              ) : selected ? (
                <FeatureForm
                  key={selected.id}
                  title={`${kindInfo(selected.kind).label}${selected.hole ? ` · Hole ${selected.hole}` : ""}`}
                  subtitle={SOURCE_LABEL[selected.source]}
                  area={Number(selected.area_m2 ?? 0)}
                  initial={selected}
                  busy={busy}
                  readOnly={!canEdit}
                  editing={editing}
                  onEditShape={startEdit}
                  onCancel={() => {
                    if (editing) {
                      stopEdit();
                      router.refresh();
                    }
                    setSelectedId(null);
                  }}
                  onDelete={() =>
                    run(async () => {
                      must(await deleteFeatureAction(courseId, selected.id));
                      setSelectedId(null);
                      return "Outline removed.";
                    })
                  }
                  onSave={(kind, hole, name) =>
                    run(async () => {
                      const geom = editing ? editedShape() : selected.geom;
                      if (editing) stopEdit();
                      must(
                        await saveFeatureAction(courseId, selected.id, {
                          kind,
                          hole,
                          name,
                          geom: roundShape(geom ?? selected.geom),
                        }),
                      );
                      return "Saved.";
                    })
                  }
                />
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Course drawing</span>
                    <span className="text-sm text-[var(--ink-3)]">
                      {features.length
                        ? `${features.length} outlines · ${fmtAcres(totalM2)} acres`
                        : "Nothing drawn yet"}
                    </span>
                  </div>
                  {totals.length > 0 && (
                    <table className="w-full max-w-[420px] text-sm">
                      <thead>
                        <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--ink-3)]">
                          <th className="py-1 font-medium">Feature</th>
                          <th className="py-1 text-right font-medium">Count</th>
                          <th className="py-1 text-right font-medium">Acres</th>
                        </tr>
                      </thead>
                      <tbody>
                        {totals.map((t) => (
                          <tr
                            key={t.key}
                            className="border-t border-[var(--hair)]"
                          >
                            <td className="py-1.5">
                              <span
                                className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                                style={{
                                  background: t.fill,
                                  border: `1px solid ${t.line}`,
                                }}
                              />
                              {t.label}
                            </td>
                            <td className="mono py-1.5 text-right">{t.n}</td>
                            <td className="mono py-1.5 text-right">
                              {fmtAcres(t.m2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {canEdit && center && features.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {features.length > 0 && (
                        <button
                          className="btn text-[var(--bad)]"
                          disabled={busy}
                          onClick={() => {
                            if (confirm("Remove the whole course drawing?"))
                              run(async () => {
                                must(await clearDrawingAction(courseId));
                                return "Drawing cleared.";
                              });
                          }}
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                  ) : null}
                  <p className="text-xs text-[var(--ink-3)]">
                    Pulling from OpenStreetMap replaces earlier OpenStreetMap
                    outlines. Importing a file (a zipped shapefile, GeoJSON or
                    KML, such as Turflogic&rsquo;s traced features) replaces the
                    last import. Outlines drawn here are kept. Click any outline
                    to set what it is, its hole, or reshape it.
                  </p>
                </>
              )}
              {msg && (
                <p
                  role={msg.bad ? "alert" : "status"}
                  className={`text-sm ${msg.bad ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
                >
                  {msg.text}
                </p>
              )}
            </div>
          )}

          {open === "pogo" && pogo.length > 0 && (
            <div className="flex flex-col gap-3 border-t border-[var(--hair)] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">POGO readings</span>
                <span className="text-sm text-[var(--ink-3)]">
                  Latest reading of each zone, with POGO&rsquo;s heatmap
                </span>
              </div>
              <div
                role="group"
                aria-label="Measure"
                className="flex flex-wrap gap-1.5"
              >
                {POGO_MEASURES.map((m) => (
                  <button
                    key={m.attr}
                    type="button"
                    aria-pressed={pogoAttr === m.attr}
                    onClick={() => setPogoAttr(m.attr)}
                    className={`min-h-[32px] rounded-full border px-3 text-[13px] font-semibold ${pogoAttr === m.attr ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--hair)] text-[var(--ink-2)]"}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-2)]">
                {POGO_RATINGS.map(([label, color]) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ background: color }}
                    />
                    {label}
                  </span>
                ))}
              </div>
              <p className="text-xs text-[var(--ink-3)]">
                Ratings use the course&rsquo;s targets in POGO TurfPro. Hover a
                zone for its reading. Full tables are under Intelligence.
              </p>
            </div>
          )}

          {selectedLayer && selectedLayer.id !== "pogo" && (
            <div className="border-t border-[var(--hair)] p-4">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ background: selectedLayer.color }}
                />
                <span className="font-semibold">{selectedLayer.title}</span>
              </div>
              <p className="mt-1 text-sm text-[var(--ink-3)]">
                Nothing on the map yet. This layer fills in from{" "}
                {selectedLayer.source}. More detail for each item is coming.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FeatureForm({
  title,
  subtitle,
  area,
  initial,
  busy,
  readOnly,
  editing,
  onSave,
  onCancel,
  onDelete,
  onEditShape,
}: {
  title: string;
  subtitle?: string;
  area: number;
  initial?: CourseFeature;
  busy: boolean;
  readOnly?: boolean;
  editing?: boolean;
  onSave: (kind: FeatureKind, hole: number | null, name: string | null) => void;
  onCancel: () => void;
  onDelete?: () => void;
  onEditShape?: () => void;
}) {
  const [kind, setKind] = useState<FeatureKind>(initial?.kind ?? "green");
  const [hole, setHole] = useState(initial?.hole ? String(initial.hole) : "");
  const [name, setName] = useState(initial?.name ?? "");
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold">{title}</span>
        <span className="mono text-sm text-[var(--ink-3)]">
          {fmtAcres(area)} acres · {Math.round(area * 10.7639).toLocaleString()}{" "}
          sq ft
        </span>
        {subtitle && (
          <span className="text-xs text-[var(--ink-3)]">· {subtitle}</span>
        )}
      </div>
      {readOnly ? null : (
        <>
          <div className="grid max-w-[560px] gap-3 sm:grid-cols-3">
            <label className="grid gap-1">
              <span className="text-sm text-[var(--ink-2)]">What it is</span>
              <select
                className="field w-full"
                value={kind}
                onChange={(e) => setKind(e.target.value as FeatureKind)}
              >
                {FEATURE_KINDS.map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              <span className="text-sm text-[var(--ink-2)]">Hole</span>
              <input
                className="field w-full"
                inputMode="numeric"
                value={hole}
                onChange={(e) =>
                  setHole(e.target.value.replace(/\D/g, "").slice(0, 2))
                }
                placeholder="None"
              />
            </label>
            <label className="grid gap-1">
              <span className="text-sm text-[var(--ink-2)]">
                Name (optional)
              </span>
              <input
                className="field w-full"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Practice green"
              />
            </label>
          </div>
          {editing && (
            <p className="text-xs text-[var(--ink-3)]">
              Drag the white points to reshape. Click a point to remove it, or
              drag a middle point to add one. Then Save.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-pri"
              disabled={busy}
              onClick={() =>
                onSave(
                  kind,
                  hole ? parseInt(hole, 10) : null,
                  name.trim() || null,
                )
              }
            >
              {busy ? "Saving…" : "Save"}
            </button>
            {onEditShape && !editing && (
              <button className="btn" disabled={busy} onClick={onEditShape}>
                Reshape
              </button>
            )}
            <button className="btn" disabled={busy} onClick={onCancel}>
              {editing ? "Cancel" : "Close"}
            </button>
            {onDelete && (
              <button
                className="btn text-[var(--bad)]"
                disabled={busy}
                onClick={onDelete}
              >
                Remove
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// Seven decimal places is about 1 cm: plenty, and keeps files small.
function roundShape(g: Shape): Shape {
  const r = (n: number) => Math.round(n * 1e7) / 1e7;
  const ring = (pts: number[][]) => pts.map((p) => [r(p[0]), r(p[1])]);
  return g.type === "Polygon"
    ? { type: "Polygon", coordinates: g.coordinates.map(ring) }
    : {
        type: "MultiPolygon",
        coordinates: g.coordinates.map((poly) => poly.map(ring)),
      };
}

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
