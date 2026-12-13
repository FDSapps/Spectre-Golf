"use server";

import { revalidatePath } from "next/cache";
import { supabaseForUser } from "@/lib/supabase";
import { TURF_FEATURES, type TurfException, type TurfSpec } from "@/lib/turf";
import type { FormState } from "@/app/clients/actions";

type Payload = {
  all: (TurfSpec & { feature: string })[];
  exceptions: TurfException[];
};

const month = (n: unknown) =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 12
    ? (n as number)
    : null;

// Saves a course's turf: the grass for each area on every hole (hole 0), and
// the holes that differ. Grass names must come from the official list; the
// database refuses anything else. Only Spectre staff and people with "Edit
// course settings" can save.
export async function saveTurfAction(
  courseId: string,
  holes: number,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  let data: Payload;
  try {
    data = JSON.parse(String(form.get("turf") ?? "{}")) as Payload;
  } catch {
    return { error: "Something went wrong reading the form. Try again." };
  }
  const features = new Set<string>(TURF_FEATURES.map((f) => f.key));
  const clean = (s: TurfSpec) => {
    const overseed = s.overseed || null;
    const from = overseed ? month(s.overseed_from) : null;
    const to = overseed ? month(s.overseed_to) : null;
    return {
      grass: String(s.grass ?? ""),
      overseed: overseed && from && to ? overseed : null,
      overseed_from: overseed && from && to ? from : null,
      overseed_to: overseed && from && to ? to : null,
    };
  };

  const rows = new Map<
    string,
    ReturnType<typeof clean> & {
      course_id: string;
      hole: number;
      feature: string;
    }
  >();
  for (const a of data.all ?? []) {
    if (!features.has(a.feature) || !a.grass) continue;
    rows.set(`0|${a.feature}`, {
      course_id: courseId,
      hole: 0,
      feature: a.feature,
      ...clean(a),
    });
  }
  // Later entries win when two cover the same hole and area.
  for (const e of data.exceptions ?? []) {
    if (!features.has(e.feature) || !e.grass) continue;
    for (const h of e.holes ?? []) {
      if (!Number.isInteger(h) || h < 1 || h > Math.min(holes, 72)) continue;
      rows.set(`${h}|${e.feature}`, {
        course_id: courseId,
        hole: h,
        feature: e.feature,
        ...clean(e),
      });
    }
  }
  const list = [...rows.values()];

  const db = await supabaseForUser();
  const [{ data: allowed }, { data: staff }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "manage_course" }),
    db.rpc("is_spectre_staff"),
  ]);
  if (!allowed && !staff)
    return { error: "You don't have permission to edit this course." };

  const { error: delErr } = await db
    .from("course_turf")
    .delete()
    .eq("course_id", courseId);
  if (delErr) return { error: delErr.message };
  if (list.length) {
    const { error } = await db.from("course_turf").insert(list);
    if (error)
      return {
        error: error.message.includes("foreign key")
          ? "One of the grass names isn't on the official list."
          : error.message,
      };
  }
  revalidatePath(`/courses/${courseId}`);
  return { ok: "Saved." };
}
