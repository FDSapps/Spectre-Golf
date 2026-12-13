import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cleanSchedule,
  weekDates,
  weeksInYear,
  type ActualJob,
  type PlanTask,
} from "@/lib/schedule";

// The plan a year is measured against: the locked plan if there is one,
// otherwise the program as it stands.
export async function loadPlan(
  db: SupabaseClient,
  courseId: string,
  year: number,
): Promise<{ plan: PlanTask[]; lockedAt: string | null }> {
  const { data: locked } = await db
    .from("program_plans")
    .select("snapshot, locked_at")
    .eq("course_id", courseId)
    .eq("year", year)
    .maybeSingle();
  const raw =
    (locked?.snapshot as PlanTask[] | null) ??
    (
      await db
        .from("program_tasks")
        .select("id, name, category, areas, schedule, notes")
        .eq("course_id", courseId)
        .eq("year", year)
    ).data ??
    [];
  return {
    plan: (raw as PlanTask[]).map((t) => ({
      ...t,
      schedule: cleanSchedule(t.schedule, year),
    })),
    lockedAt: (locked?.locked_at as string | null) ?? null,
  };
}

// Every job on a run sheet in a year (ISO weeks), with how it went.
export async function loadActuals(
  db: SupabaseClient,
  courseId: string,
  year: number,
): Promise<ActualJob[]> {
  const from = weekDates(year, 1)[0];
  const to = weekDates(year, weeksInYear(year))[6];
  const { data } = await db
    .from("jobs")
    .select(
      "work_date, name, category, areas, program_task_id, job_assignments(status, reason, hours)",
    )
    .eq("course_id", courseId)
    .gte("work_date", from)
    .lte("work_date", to)
    .limit(20000);
  return (data ?? []).map((j) => {
    const lines = (j.job_assignments ?? []) as {
      status: string;
      reason: string | null;
      hours: number | null;
    }[];
    const done = lines.some((l) => l.status === "done");
    return {
      date: j.work_date,
      name: j.name,
      category: j.category,
      areas: j.areas ?? [],
      programTaskId: j.program_task_id,
      done,
      notDone: !done && lines.some((l) => l.status === "not_done"),
      hours: lines.reduce((s, l) => s + Number(l.hours ?? 0), 0),
      reasons: lines.flatMap((l) =>
        l.status === "not_done" && l.reason ? [l.reason] : [],
      ),
    };
  });
}
