"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  CATEGORIES,
  AREAS,
  EQUIPMENT_KINDS,
  cleanSchedule,
  climateFor,
  starterProgram,
  type ProgramSchedule,
} from "@/lib/schedule";

// Schedule changes. Superintendents, assistants (or anyone granted "Build the
// schedule") and Spectre staff can make them; writes go through the server.

async function canSchedule(courseId: string): Promise<string | null> {
  const db = await supabaseForUser();
  const [{ data: ok }, { data: me }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
    db.rpc("current_person_id"),
  ]);
  if (!ok)
    throw new Error(
      "Only the superintendent, assistants or Spectre staff can change the schedule.",
    );
  return (me as string | null) ?? null;
}

const done = (courseId: string) =>
  revalidatePath(`/courses/${courseId}/schedules`);
const text = (v: unknown, max: number) =>
  String(v ?? "")
    .trim()
    .slice(0, max);

// ---- Annual program ----

export type TaskInput = {
  name: string;
  category: string;
  areas: string[];
  schedule: ProgramSchedule;
  notes?: string | null;
};

function cleanTask(t: TaskInput, year: number) {
  const name = text(t.name, 80);
  if (!name) throw new Error("Give the task a name.");
  return {
    name,
    category: CATEGORIES.some((c) => c.key === t.category)
      ? t.category
      : "other",
    areas: (t.areas ?? []).filter((a) =>
      (AREAS as readonly string[]).includes(a),
    ),
    schedule: cleanSchedule(t.schedule, year),
    notes: text(t.notes, 500) || null,
  };
}

export async function saveProgramTaskAction(
  courseId: string,
  year: number,
  id: string | null,
  t: TaskInput,
) {
  const by = await canSchedule(courseId);
  const row = cleanTask(t, year);
  const db = supabaseAdmin();
  if (id) {
    const { error } = await db
      .from("program_tasks")
      .update({ ...row, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("course_id", courseId);
    if (error) throw new Error(error.message);
  } else {
    const { data: last } = await db
      .from("program_tasks")
      .select("sort")
      .eq("course_id", courseId)
      .eq("year", year)
      .order("sort", { ascending: false })
      .limit(1);
    const { error } = await db.from("program_tasks").insert({
      ...row,
      course_id: courseId,
      year,
      sort: (last?.[0]?.sort ?? -1) + 1,
      created_by: by,
    });
    if (error) throw new Error(error.message);
  }
  done(courseId);
}

export async function setTaskWeeksAction(
  courseId: string,
  year: number,
  id: string,
  weeks: number[],
) {
  await canSchedule(courseId);
  const db = supabaseAdmin();
  const { data } = await db
    .from("program_tasks")
    .select("schedule")
    .eq("id", id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) throw new Error("That task wasn't found.");
  const schedule = cleanSchedule({ ...(data.schedule as object), weeks }, year);
  const { error } = await db
    .from("program_tasks")
    .update({ schedule, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("course_id", courseId);
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function deleteProgramTaskAction(courseId: string, id: string) {
  await canSchedule(courseId);
  await supabaseAdmin()
    .from("program_tasks")
    .delete()
    .eq("id", id)
    .eq("course_id", courseId);
  done(courseId);
}

// Fills an empty year with the starter program, shaped by the course's
// season (open months) and climate (from its grass types).
export async function applyStarterAction(
  courseId: string,
  year: number,
): Promise<number> {
  const by = await canSchedule(courseId);
  const db = supabaseAdmin();
  const { count } = await db
    .from("program_tasks")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId)
    .eq("year", year);
  if (count)
    throw new Error(
      "This year already has tasks. Remove them first to start over.",
    );
  const [{ data: course }, { data: turf }] = await Promise.all([
    db.from("courses").select("open_months").eq("id", courseId).maybeSingle(),
    db.from("course_turf").select("turf_type").eq("course_id", courseId),
  ]);
  const climate = climateFor(
    (turf ?? []).map((t) => String(t.turf_type ?? "")),
  );
  const rows = starterProgram(
    year,
    (course?.open_months as number[] | null) ?? null,
    climate,
  ).map((t) => ({
    ...t,
    course_id: courseId,
    created_by: by,
  }));
  const { error } = await db.from("program_tasks").insert(rows);
  if (error) throw new Error(error.message);
  done(courseId);
  return rows.length;
}

// Saves today's program as "the plan" for the year, for plan vs actual.
export async function lockPlanAction(courseId: string, year: number) {
  const by = await canSchedule(courseId);
  const db = supabaseAdmin();
  const { data: tasks } = await db
    .from("program_tasks")
    .select("id, name, category, areas, schedule")
    .eq("course_id", courseId)
    .eq("year", year);
  if (!tasks?.length) throw new Error("Add tasks before locking the plan.");
  const { error } = await db.from("program_plans").upsert({
    course_id: courseId,
    year,
    snapshot: tasks,
    locked_by: by,
    locked_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  done(courseId);
}

// ---- Crew availability ----

async function isMember(courseId: string, personId: string) {
  const { data } = await supabaseAdmin()
    .from("course_members")
    .select("person_id")
    .eq("course_id", courseId)
    .eq("person_id", personId)
    .maybeSingle();
  if (!data) throw new Error("That person isn't at this course.");
}

export async function saveWorkPatternAction(
  courseId: string,
  personId: string,
  p: { days: number[]; hours: number; start: string },
) {
  await canSchedule(courseId);
  await isMember(courseId, personId);
  const days = [
    ...new Set((p.days ?? []).map(Number).filter((d) => d >= 0 && d <= 6)),
  ].sort();
  const hours = Math.min(16, Math.max(0, Number(p.hours) || 0));
  const start = /^\d{2}:\d{2}$/.test(p.start) ? p.start : "06:00";
  const { error } = await supabaseAdmin()
    .from("course_members")
    .update({ work_days: days, hours_per_day: hours, start_time: start })
    .eq("course_id", courseId)
    .eq("person_id", personId);
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function addTimeOffAction(
  courseId: string,
  personId: string,
  t: { from: string; to: string; reason?: string },
) {
  const by = await canSchedule(courseId);
  await isMember(courseId, personId);
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (!date.test(t.from) || !date.test(t.to || t.from))
    throw new Error("Pick the dates.");
  const to = t.to || t.from;
  if (to < t.from) throw new Error("The last day is before the first.");
  const { error } = await supabaseAdmin()
    .from("time_off")
    .insert({
      course_id: courseId,
      person_id: personId,
      starts_on: t.from,
      ends_on: to,
      reason: text(t.reason, 80) || null,
      created_by: by,
    });
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function deleteTimeOffAction(courseId: string, id: string) {
  await canSchedule(courseId);
  await supabaseAdmin()
    .from("time_off")
    .delete()
    .eq("id", id)
    .eq("course_id", courseId);
  done(courseId);
}

// ---- Equipment ----

export async function saveEquipmentAction(
  courseId: string,
  id: string | null,
  e: {
    name: string;
    kind: string;
    unit_no?: string;
    make_model?: string;
    status?: string;
    notes?: string;
  },
) {
  const by = await canSchedule(courseId);
  const name = text(e.name, 80);
  if (!name) throw new Error("Give the machine a name.");
  const row = {
    name,
    kind: EQUIPMENT_KINDS.some((k) => k.key === e.kind) ? e.kind : "other",
    unit_no: text(e.unit_no, 20) || null,
    make_model: text(e.make_model, 80) || null,
    status: ["active", "down", "retired"].includes(e.status ?? "")
      ? e.status
      : "active",
    notes: text(e.notes, 300) || null,
  };
  const db = supabaseAdmin();
  const { error } = id
    ? await db
        .from("equipment")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("course_id", courseId)
    : await db
        .from("equipment")
        .insert({ ...row, course_id: courseId, created_by: by });
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function deleteEquipmentAction(courseId: string, id: string) {
  await canSchedule(courseId);
  await supabaseAdmin()
    .from("equipment")
    .delete()
    .eq("id", id)
    .eq("course_id", courseId);
  done(courseId);
}
