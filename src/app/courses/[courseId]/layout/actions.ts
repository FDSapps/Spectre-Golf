"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  isShape,
  KIND_KEYS,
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

// Production hides the message of an error thrown in a server action, so
// every action here returns { error } with a plain message instead.
export type Result<T> = (T & { error?: undefined }) | { error: string };
async function safe<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return (await fn()) as Result<T>;
  } catch (e) {
    console.error("layout action", e);
    return { error: (e as Error).message || "That didn't work. Try again." };
  }
}

// OpenStreetMap outlines, looked up by the person's browser (the public map
// service often refuses or times out for servers) and saved here. They
// replace any earlier OpenStreetMap outlines; drawn and imported ones stay.
export async function importOsmFeaturesAction(
  courseId: string,
  features: NewFeature[],
) {
  return safe(async () => {
    const by = await canManage(courseId);
    if (!Array.isArray(features)) throw new Error("Nothing to save.");
    const count = await replaceSource(
      courseId,
      "osm",
      features.slice(0, MAX_FEATURES).map((f) => clean(f, "osm", courseId, by)),
    );
    return { count };
  });
}

export async function importFileAction(
  courseId: string,
  features: NewFeature[],
) {
  return safe(async () => {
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
  });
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
) {
  return safe(async () => {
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
  });
}

export async function deleteFeatureAction(courseId: string, id: string) {
  return safe(async () => {
    await canManage(courseId);
    await supabaseAdmin()
      .from("course_features")
      .delete()
      .eq("id", id)
      .eq("course_id", courseId);
    revalidatePath(`/courses/${courseId}/layout`);
    return {};
  });
}

export async function clearDrawingAction(courseId: string) {
  return safe(async () => {
    await canManage(courseId);
    await supabaseAdmin()
      .from("course_features")
      .delete()
      .eq("course_id", courseId);
    revalidatePath(`/courses/${courseId}/layout`);
    return {};
  });
}
