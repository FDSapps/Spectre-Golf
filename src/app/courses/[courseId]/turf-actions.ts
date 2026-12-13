"use server";

import { revalidatePath } from "next/cache";
import { supabaseForUser } from "@/lib/supabase";
import { TURF_FEATURES } from "@/lib/turf";
import type { FormState } from "@/app/clients/actions";

// Saves the whole turf grid: t_<hole>_<feature> fields, hole 0 = all holes.
// The database only lets Spectre staff and "Edit course settings" do this.
export async function saveTurfAction(
  courseId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const keys = new Set<string>(TURF_FEATURES.map((f) => f.key));
  const rows: {
    course_id: string;
    hole: number;
    feature: string;
    turf_type: string;
  }[] = [];
  for (const [name, value] of form.entries()) {
    const m = /^t_(\d{1,2})_([a-z]+)$/.exec(name);
    const turf = String(value).trim().slice(0, 80);
    if (!m || !turf || !keys.has(m[2])) continue;
    const hole = Number(m[1]);
    if (hole > 72) continue;
    rows.push({ course_id: courseId, hole, feature: m[2], turf_type: turf });
  }
  // A hole entry that matches the default adds nothing: keep the grid tidy.
  const kept = rows.filter(
    (r) =>
      r.hole === 0 ||
      rows.find((d) => d.hole === 0 && d.feature === r.feature)?.turf_type !==
        r.turf_type,
  );

  const db = await supabaseForUser();
  const { data: allowed } = await db.rpc("has_course_permission", {
    c: courseId,
    p: "manage_course",
  });
  const { data: staff } = await db.rpc("is_spectre_staff");
  if (!allowed && !staff)
    return { error: "You don't have permission to edit this course." };

  const { error: delErr } = await db
    .from("course_turf")
    .delete()
    .eq("course_id", courseId);
  if (delErr) return { error: delErr.message };
  if (kept.length) {
    const { error } = await db.from("course_turf").insert(kept);
    if (error) return { error: error.message };
  }
  revalidatePath(`/courses/${courseId}`);
  return { ok: "Saved." };
}
