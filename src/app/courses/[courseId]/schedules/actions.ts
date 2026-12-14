"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  CATEGORIES,
  AREAS,
  EQUIPMENT_KINDS,
  cleanSchedule,
  type Climate,
  starterProgram,
  programJobsForWeek,
  suggestNextYear,
  weekDates,
  dayLabel,
  type ProgramSchedule,
  type ProgramTask,
  type Slot,
} from "@/lib/schedule";
import { chatConfigured, postToAllCrew } from "@/lib/stream";
import { loadActuals, loadPlan } from "./data";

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
    db.from("course_turf").select("grass").eq("course_id", courseId),
  ]);
  const ids = [...new Set((turf ?? []).map((t) => String(t.grass)))];
  const { data: grasses } = ids.length
    ? await db.from("turf_grasses").select("season").in("id", ids)
    : { data: [] as { season: string }[] };
  const climate: Climate = (grasses ?? []).some((g) => g.season === "warm")
    ? "warm"
    : "cool";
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

// ---- Weekly plan: the jobs on each day ----

export type JobInput = {
  date: string;
  slot: Slot;
  name: string;
  category: string;
  areas: string[];
  notes?: string | null;
};

const isDate = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));

export async function saveJobAction(
  courseId: string,
  id: string | null,
  j: JobInput,
) {
  const by = await canSchedule(courseId);
  const name = text(j.name, 80);
  if (!name) throw new Error("Give the job a name.");
  if (!isDate(j.date)) throw new Error("Pick a day for the job.");
  const row = {
    work_date: j.date,
    slot: j.slot === "pm" ? "pm" : "am",
    name,
    category: CATEGORIES.some((c) => c.key === j.category)
      ? j.category
      : "other",
    areas: (j.areas ?? []).filter((a) =>
      (AREAS as readonly string[]).includes(a),
    ),
    notes: text(j.notes, 500) || null,
  };
  const db = supabaseAdmin();
  const { error } = id
    ? await db.from("jobs").update(row).eq("id", id).eq("course_id", courseId)
    : await db
        .from("jobs")
        .insert({ ...row, course_id: courseId, created_by: by });
  if (error) throw new Error(error.message);
  done(courseId);
}

// Sets or clears a job's start time ("06:30"); the slot follows it.
export async function setJobTimeAction(
  courseId: string,
  id: string,
  time: string | null,
) {
  await canSchedule(courseId);
  const t = time && /^\d{2}:\d{2}$/.test(time) ? time : null;
  const patch: { start_time: string | null; slot?: string } = {
    start_time: t,
  };
  if (t) patch.slot = t < "12:00" ? "am" : "pm";
  const { error } = await supabaseAdmin()
    .from("jobs")
    .update(patch)
    .eq("id", id)
    .eq("course_id", courseId);
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function deleteJobAction(courseId: string, id: string) {
  await canSchedule(courseId);
  await supabaseAdmin()
    .from("jobs")
    .delete()
    .eq("id", id)
    .eq("course_id", courseId);
  done(courseId);
}

// Adds the annual program's jobs for one week. Jobs already there (from an
// earlier fill, even if moved to another day) are not added twice.
export async function fillWeekAction(
  courseId: string,
  year: number,
  week: number,
): Promise<string> {
  const by = await canSchedule(courseId);
  const db = supabaseAdmin();
  const dates = weekDates(year, week);
  const [{ data: taskRows }, { data: existing }] = await Promise.all([
    db
      .from("program_tasks")
      .select("id, year, name, category, areas, schedule, notes, sort")
      .eq("course_id", courseId)
      .eq("year", year),
    db
      .from("jobs")
      .select("program_task_id")
      .eq("course_id", courseId)
      .gte("work_date", dates[0])
      .lte("work_date", dates[6])
      .not("program_task_id", "is", null),
  ]);
  const tasks = (taskRows ?? []).map((t) => ({
    ...t,
    schedule: cleanSchedule(t.schedule, year),
  })) as ProgramTask[];
  // How many of each task are already in the week.
  const have = new Map<string, number>();
  for (const e of existing ?? [])
    have.set(e.program_task_id, (have.get(e.program_task_id) ?? 0) + 1);
  const rows = programJobsForWeek(tasks, year, week).flatMap((j) => {
    const n = have.get(j.task.id) ?? 0;
    if (n > 0) {
      have.set(j.task.id, n - 1);
      return [];
    }
    return [
      {
        course_id: courseId,
        work_date: j.date,
        slot: j.slot,
        program_task_id: j.task.id,
        name: j.task.name,
        category: j.task.category,
        areas: j.task.areas,
        notes: j.task.notes,
        sort: j.task.sort,
        created_by: by,
      },
    ];
  });
  if (rows.length) {
    const { error } = await db.from("jobs").insert(rows);
    if (error) throw new Error(error.message);
  }
  done(courseId);
  return rows.length
    ? `Added ${rows.length} job${rows.length === 1 ? "" : "s"} from the annual program.`
    : "This week already has every job from the annual program.";
}

// ---- Daily run sheet: who does each job, with which machine ----

async function jobAt(courseId: string, jobId: string) {
  const { data } = await supabaseAdmin()
    .from("jobs")
    .select("id")
    .eq("id", jobId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) throw new Error("That job wasn't found.");
}

async function machineAt(courseId: string, equipmentId: string | null) {
  if (!equipmentId) return null;
  const { data } = await supabaseAdmin()
    .from("equipment")
    .select("id")
    .eq("id", equipmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) throw new Error("That machine wasn't found.");
  return equipmentId;
}

export async function assignAction(
  courseId: string,
  jobId: string,
  personId: string,
  equipmentId: string | null,
) {
  await canSchedule(courseId);
  await jobAt(courseId, jobId);
  const db = supabaseAdmin();
  const { data: member } = await db
    .from("course_members")
    .select("person_id")
    .eq("course_id", courseId)
    .eq("person_id", personId)
    .eq("status", "active")
    .maybeSingle();
  if (!member) throw new Error("That person isn't on this course.");
  const { error } = await db.from("job_assignments").upsert(
    {
      job_id: jobId,
      course_id: courseId,
      person_id: personId,
      equipment_id: await machineAt(courseId, equipmentId),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "job_id,person_id" },
  );
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function setMachineAction(
  courseId: string,
  assignmentId: string,
  equipmentId: string | null,
) {
  await canSchedule(courseId);
  const { error } = await supabaseAdmin()
    .from("job_assignments")
    .update({
      equipment_id: await machineAt(courseId, equipmentId),
      updated_at: new Date().toISOString(),
    })
    .eq("id", assignmentId)
    .eq("course_id", courseId);
  if (error) throw new Error(error.message);
  done(courseId);
}

export async function unassignAction(courseId: string, assignmentId: string) {
  await canSchedule(courseId);
  await supabaseAdmin()
    .from("job_assignments")
    .delete()
    .eq("id", assignmentId)
    .eq("course_id", courseId);
  done(courseId);
}

// The superintendent publishes the day's run sheet (no approval step). It
// goes to the crew in the course's All crew chat.
export async function publishRunSheetAction(
  courseId: string,
  date: string,
): Promise<string> {
  const by = await canSchedule(courseId);
  if (!isDate(date)) throw new Error("Pick a day.");
  const db = supabaseAdmin();
  const { data: jobRows } = await db
    .from("jobs")
    .select(
      "id, slot, name, sort, job_assignments(person_id, person:people(full_name), machine:equipment(name, unit_no))",
    )
    .eq("course_id", courseId)
    .eq("work_date", date)
    .order("slot")
    .order("sort");
  type Line = {
    person_id: string;
    person: { full_name: string } | { full_name: string }[] | null;
    machine:
      | { name: string; unit_no: string | null }
      | { name: string; unit_no: string | null }[]
      | null;
  };
  const one = <T>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v) ?? null;
  const byPerson = new Map<string, { name: string; jobs: string[] }>();
  for (const j of jobRows ?? []) {
    for (const a of (j.job_assignments ?? []) as Line[]) {
      const p = one(a.person);
      const m = one(a.machine);
      const entry = byPerson.get(a.person_id) ?? {
        name: p?.full_name ?? "Someone",
        jobs: [],
      };
      entry.jobs.push(
        `${j.slot === "am" ? "AM" : "PM"} ${j.name}${m ? ` (${m.unit_no ? `${m.unit_no} ` : ""}${m.name})` : ""}`,
      );
      byPerson.set(a.person_id, entry);
    }
  }
  if (!byPerson.size)
    throw new Error("Assign at least one person to a job before publishing.");

  const { error } = await db.from("run_sheets").upsert(
    {
      course_id: courseId,
      work_date: date,
      published_at: new Date().toISOString(),
      published_by: by,
    },
    { onConflict: "course_id,work_date" },
  );
  if (error) throw new Error(error.message);

  let sent = false;
  if (chatConfigured()) {
    const lines = [...byPerson.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `${p.name}: ${p.jobs.join(", ")}`);
    try {
      await postToAllCrew(
        courseId,
        [
          `Run sheet for ${dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}`,
          ...lines,
          "Mark each job done or not done in Spectre.",
        ].join("\n"),
      );
      sent = true;
    } catch {
      // The run sheet is still published; the chat post can be retried.
    }
  }
  done(courseId);
  return sent
    ? "Published and sent to the crew in Crew Chat."
    : "Published. It couldn't be posted to Crew Chat just now; publish again to retry.";
}

// ---- Crew: marking their own run sheet lines ----

export async function markLineAction(
  courseId: string,
  assignmentId: string,
  m: {
    status: "open" | "done" | "not_done";
    reason?: string;
    hours?: number | null;
  },
) {
  const userDb = await supabaseForUser();
  const [{ data: me }, { data: manager }] = await Promise.all([
    userDb.rpc("current_person_id"),
    userDb.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
  ]);
  const db = supabaseAdmin();
  const { data: line } = await db
    .from("job_assignments")
    .select("person_id")
    .eq("id", assignmentId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!line) throw new Error("That job wasn't found.");
  if (line.person_id !== me && !manager)
    throw new Error("You can only mark your own jobs.");
  const status = ["open", "done", "not_done"].includes(m.status)
    ? m.status
    : "open";
  const reason = text(m.reason, 300) || null;
  if (status === "not_done" && !reason)
    throw new Error("Say why it wasn't done.");
  const hours =
    m.hours == null || Number.isNaN(Number(m.hours))
      ? null
      : Math.round(Math.min(24, Math.max(0, Number(m.hours))) * 4) / 4;
  const { error } = await db
    .from("job_assignments")
    .update({
      status,
      reason: status === "not_done" ? reason : null,
      hours,
      updated_at: new Date().toISOString(),
    })
    .eq("id", assignmentId);
  if (error) throw new Error(error.message);
  revalidatePath(`/courses/${courseId}/my-day`);
  done(courseId);
}

// ---- Next year's suggested plan, built from this year's actual work ----

export async function buildNextYearAction(
  courseId: string,
  year: number,
): Promise<string> {
  const by = await canSchedule(courseId);
  const db = supabaseAdmin();
  const { count } = await db
    .from("program_tasks")
    .select("id", { count: "exact", head: true })
    .eq("course_id", courseId)
    .eq("year", year + 1);
  if (count)
    throw new Error(
      `${year + 1} already has a program. Remove its tasks first to rebuild it.`,
    );
  const today = new Date().toISOString().slice(0, 10);
  const [{ plan }, all] = await Promise.all([
    loadPlan(db, courseId, year),
    loadActuals(db, courseId, year),
  ]);
  const jobs = all.filter((j) => j.date <= today); // only work that has happened
  const rows = suggestNextYear(plan, jobs, year).map((t) => ({
    ...t,
    course_id: courseId,
    created_by: by,
  }));
  if (!rows.length)
    throw new Error(
      `There's no plan or finished work in ${year} to build from yet.`,
    );
  const { error } = await db.from("program_tasks").insert(rows);
  if (error) throw new Error(error.message);
  done(courseId);
  return `${rows.length} tasks suggested for ${year + 1}, from ${jobs.length ? "this year's actual work" : "this year's plan"}. Review them in the ${year + 1} annual program.`;
}
