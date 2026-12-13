import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { LayoutMap, type MapLayer } from "@/components/LayoutMap";
import type { CourseFeature } from "@/lib/course-features";

export const dynamic = "force-dynamic";
// Room for the OpenStreetMap pull to try a mirror if the main server is slow.
export const maxDuration = 60;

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
        layers={LAYERS}
        settingsHref={
          access.settings ? `/courses/${courseId}?section=details&edit=1` : null
        }
      />
    </div>
  );
}
