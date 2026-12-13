"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  isShape,
  KIND_KEYS,
  osmToFeatures,
  overpassQuery,
  shapeArea,
  type FeatureKind,
  type NewFeature,
  type Shape,
} from "@/lib/course-features";

// The drawn course: pull outlines from OpenStreetMap, import a file's shapes,
// or draw and edit them by hand. Only people who manage the course (or
// Spectre staff) can change it.

async function canManage(courseId: string) {
  const db = await supabaseForUser();
  const [{ data: ok }, { data: me }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "manage_course" }),
    db.rpc("current_person_id"),
  ]);
  if (!ok)
    throw new Error(
      "Only the superintendent or Spectre staff can change the course drawing.",
    );
  return (me as string | null) ?? null;
}

const MAX_FEATURES = 2000;

function clean(
  f: NewFeature,
  source: "osm" | "drawn" | "import",
  courseId: string,
  by: string | null,
) {
  if (!isShape(f.geom)) return null;
  const kind: FeatureKind = KIND_KEYS.includes(f.kind) ? f.kind : "other";
  const hole =
    f.hole != null && f.hole >= 1 && f.hole <= 72 ? Math.round(f.hole) : null;
  return {
    course_id: courseId,
    kind,
    hole,
    name: f.name ? String(f.name).slice(0, 80) : null,
    geom: f.geom,
    area_m2: Math.round(shapeArea(f.geom)),
    source,
    source_ref: f.source_ref ? String(f.source_ref).slice(0, 80) : null,
    created_by: by,
  };
}

async function replaceSource(
  courseId: string,
  source: "osm" | "import",
  rows: ReturnType<typeof clean>[],
) {
  const db = supabaseAdmin();
  const { error: delErr } = await db
    .from("course_features")
    .delete()
    .eq("course_id", courseId)
    .eq("source", source);
  if (delErr) throw new Error(delErr.message);
  const good = rows.filter((r): r is NonNullable<typeof r> => !!r);
  for (let i = 0; i < good.length; i += 500) {
    const { error } = await db
      .from("course_features")
      .insert(good.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  revalidatePath(`/courses/${courseId}/layout`);
  return good.length;
}

export async function importOsmAction(
  courseId: string,
): Promise<{ count: number }> {
  const by = await canManage(courseId);
  const { data: course } = await supabaseAdmin()
    .from("courses")
    .select("latitude, longitude")
    .eq("id", courseId)
    .maybeSingle();
  if (course?.latitude == null || course?.longitude == null)
    throw new Error("Add the course's map location first.");
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Spectre/1.0 (golf course map)",
    },
    body: new URLSearchParams({
      data: overpassQuery(course.latitude, course.longitude),
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(40_000),
  });
  if (!res.ok)
    throw new Error(
      `The map data service is busy (${res.status}). Try again in a minute.`,
    );
  const found = osmToFeatures(await res.json()).slice(0, MAX_FEATURES);
  const count = await replaceSource(
    courseId,
    "osm",
    found.map((f) => clean(f, "osm", courseId, by)),
  );
  return { count };
}

export async function importFileAction(
  courseId: string,
  features: NewFeature[],
): Promise<{ count: number }> {
  const by = await canManage(courseId);
  if (!Array.isArray(features) || !features.length)
    throw new Error("No outlines were found in that file.");
  if (features.length > MAX_FEATURES)
    throw new Error(
      `That file has ${features.length} shapes; the limit is ${MAX_FEATURES}.`,
    );
  const count = await replaceSource(
    courseId,
    "import",
    features.map((f) => clean(f, "import", courseId, by)),
  );
  if (!count) throw new Error("No usable outlines were found in that file.");
  return { count };
}

export async function saveFeatureAction(
  courseId: string,
  id: string | null,
  f: {
    kind: FeatureKind;
    hole: number | null;
    name?: string | null;
    geom: Shape;
  },
): Promise<{ id: string; area_m2: number }> {
  const by = await canManage(courseId);
  const row = clean({ ...f, name: f.name ?? null }, "drawn", courseId, by);
  if (!row) throw new Error("That outline isn't a valid shape.");
  const db = supabaseAdmin();
  if (id) {
    // Editing keeps where a shape came from (OpenStreetMap, a file or drawn).
    const { source: _s, created_by: _c, source_ref: _r, ...rest } = row;
    void _s;
    void _c;
    void _r;
    const { data, error } = await db
      .from("course_features")
      .update({ ...rest, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("course_id", courseId)
      .select("id, area_m2")
      .single();
    if (error) throw new Error(error.message);
    revalidatePath(`/courses/${courseId}/layout`);
    return { id: data.id, area_m2: Number(data.area_m2) };
  }
  const { data, error } = await db
    .from("course_features")
    .insert(row)
    .select("id, area_m2")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath(`/courses/${courseId}/layout`);
  return { id: data.id, area_m2: Number(data.area_m2) };
}

export async function deleteFeatureAction(courseId: string, id: string) {
  await canManage(courseId);
  await supabaseAdmin()
    .from("course_features")
    .delete()
    .eq("id", id)
    .eq("course_id", courseId);
  revalidatePath(`/courses/${courseId}/layout`);
}

export async function clearDrawingAction(courseId: string) {
  await canManage(courseId);
  await supabaseAdmin()
    .from("course_features")
    .delete()
    .eq("course_id", courseId);
  revalidatePath(`/courses/${courseId}/layout`);
}
