import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { LayoutMap, type MapLayer, type PogoZone } from "@/components/LayoutMap";
import { refreshPogoIfStale } from "@/lib/pogo";
import type { CourseFeature } from "@/lib/course-features";

export const dynamic = "force-dynamic";


// Michael (Dec 13 2026): a map of the course with overlays for whatever data
// we have. Each layer's detail cards come later.
const LAYERS: MapLayer[] = [
  {
    id: "heads",
    title: "Irrigation heads",
    color: "#38a9e8",
    count: 0,
    source: "the irrigation central control or an as-built map",
  },
  {
    id: "pipes",
    title: "Underground pipes",
    color: "#7c5cff",
    count: 0,
    source: "an irrigation as-built map",
  },
  {
    id: "valves",
    title: "Valve boxes",
    color: "#f0a33c",
    count: 0,
    source: "an irrigation as-built map",
  },
  {
    id: "moisture",
    title: "In-ground moisture sensors",
    color: "#2fb67c",
    count: 0,
    source: "the soil moisture sensor system",
  },
  {
    id: "drainage",
    title: "Drainage",
    color: "#e5484d",
    count: 0,
    source: "a drainage as-built map",
  },
];

export default async function LayoutPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (!access.modules)
    redirect(
      access.overview
        ? `/courses/${courseId}`
        : access.chat
          ? `/courses/${courseId}/chat`
          : "/",
    );

  const db = access.role ? await supabaseForUser() : supabaseAdmin();
  const { data: course } = await db
    .from("courses")
    .select("latitude, longitude")
    .eq("id", courseId)
    .maybeSingle();
  const { data: featureRows } = await db
    .from("course_features")
    .select("id, kind, hole, name, geom, area_m2, source")
    .eq("course_id", courseId)
    .limit(5000);
  const features = (featureRows ?? []) as CourseFeature[];
  const pogo = await pogoZones(courseId);
  const layers: MapLayer[] = pogo.length
    ? [
        {
          id: "pogo",
          title: "POGO readings",
          color: "#2D882D",
          count: pogo.filter((z) => z.readAt).length,
          source: "the POGO TurfPro moisture meter",
        },
        ...LAYERS,
      ]
    : LAYERS;

  const center =
    course?.latitude != null && course?.longitude != null
      ? { lat: course.latitude, lng: course.longitude }
      : null;

  return (
    <div className="px-4 py-6 md:px-6">
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">Layout</h1>
        <p className="text-[var(--ink-3)]">
          The course on a map: its drawing (greens, fairways, tees, bunkers,
          water) and layers for irrigation, sensors and drainage as their data
          comes in.
        </p>
      </div>
      <LayoutMap
        courseId={courseId}
        center={center}
        features={features}
        canEdit={access.settings}
        layers={layers}
        pogo={pogo}
        settingsHref={
          access.settings ? `/courses/${courseId}?section=details&edit=1` : null
        }
      />
    </div>
  );
}

// POGO zones with each zone's latest reading, for the heatmap layer.
async function pogoZones(courseId: string): Promise<PogoZone[]> {
  await refreshPogoIfStale(courseId);
  const admin = supabaseAdmin();
  const [{ data: zones }, { data: readings }] = await Promise.all([
    admin.from("pogo_zones").select("zone_name, zone_type, boundary").eq("course_id", courseId),
    admin
      .from("pogo_readings")
      .select("zone_name, read_at, num_samples, moisture, ec, salinity_index, surface_heat_f, soil_temp_f, ratings, colors, images, img_extent")
      .eq("course_id", courseId)
      .order("read_at", { ascending: false })
      .limit(2000),
  ]);
  const latest = new Map<string, NonNullable<typeof readings>[number]>();
  for (const r of readings ?? []) if (!latest.has(r.zone_name)) latest.set(r.zone_name, r);
  return (zones ?? []).map((z) => {
    const r = latest.get(z.zone_name);
    return {
      name: z.zone_name,
      type: z.zone_type,
      boundary: z.boundary,
      readAt: r?.read_at ?? null,
      samples: r?.num_samples ?? null,
      values: {
        moisture: r?.moisture ?? null,
        ec: r?.ec ?? null,
        salinity_index: r?.salinity_index ?? null,
        surface_heat_f: r?.surface_heat_f ?? null,
        soil_temp_f: r?.soil_temp_f ?? null,
      },
      ratings: (r?.ratings as Record<string, string>) ?? {},
      colors: (r?.colors as Record<string, string>) ?? {},
      images: Object.keys((r?.images as Record<string, string>) ?? {}),
      extent: r?.img_extent ?? null,
    };
  });
}
