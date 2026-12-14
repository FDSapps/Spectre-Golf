import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { SectionCards, type SectionCard } from "@/components/SectionCards";
import { ProgramGrid } from "@/components/schedule/ProgramGrid";
import {
  CrewAvailability,
  type CrewMember,
} from "@/components/schedule/CrewAvailability";
import {
  EquipmentList,
  type Machine,
} from "@/components/schedule/EquipmentList";
import {
  addDays,
  cleanSchedule,
  isoWeek,
  parseWeekKey,
  programJobsForWeek,
  shiftWeek,
  weekDates,
  weekKey,
  weekdayOf,
  comparePlan,
  dayLabel,
  weeksInYear,
  type ProgramTask,
  type Slot,
} from "@/lib/schedule";
import { WeekPlan } from "@/components/schedule/WeekPlan";
import { RunSheet } from "@/components/schedule/RunSheet";
import { MonthCalendar } from "@/components/schedule/MonthCalendar";
import type { DayCrew, PlanJob } from "@/components/schedule/types";
import { PlanActual } from "@/components/schedule/PlanActual";
import { loadActuals, loadPlan } from "./data";
import { ROLE_LABELS } from "@/lib/access";
import { cleanTemplate, hoursOn } from "@/lib/crew";

export const dynamic = "force-dynamic";

// Schedules (Michael, Dec 13 2026): the annual program is the year's best
// estimate, like a budget. It breaks down into a monthly calendar, a weekly
// plan and daily run sheets; actual work is compared back against it.
export default async function SchedulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{
    year?: string;
    section?: string;
    week?: string;
    day?: string;
    month?: string;
  }>;
}) {
  const { courseId } = await params;
  const sp = await searchParams;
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

  const userDb = await supabaseForUser();
  const db = access.role ? userDb : supabaseAdmin();
  const { data: course } = await db
    .from("courses")
    .select("open_months, timezone")
    .eq("id", courseId)
    .maybeSingle();

  // "Today" is the course's own date, in its time zone.
  let today: string;
  try {
    today = new Intl.DateTimeFormat("en-CA", {
      timeZone: course?.timezone || "UTC",
    }).format(new Date());
  } catch {
    today = new Date().toISOString().slice(0, 10);
  }
  const thisWeek = isoWeek(new Date(`${today}T12:00:00Z`));
  const askedYear = Number(sp.year);
  const year =
    Number.isInteger(askedYear) && askedYear >= 2020 && askedYear <= 2100
      ? askedYear
      : thisWeek.year;
  const week = parseWeekKey(sp.week) ?? thisWeek;
  const dates = weekDates(week.year, week.week);
  const day =
    /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") && !isNaN(Date.parse(sp.day!))
      ? sp.day!
      : today;
  const mm = /^(\d{4})-(\d{2})$/.exec(sp.month ?? "");
  const month =
    mm && Number(mm[2]) >= 1 && Number(mm[2]) <= 12
      ? { year: Number(mm[1]), month: Number(mm[2]) }
      : { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  const monthFirst = `${month.year}-${String(month.month).padStart(2, "0")}-01`;
  const monthLast = addDays(
    month.month === 12
      ? `${month.year + 1}-01-01`
      : `${month.year}-${String(month.month + 1).padStart(2, "0")}-01`,
    -1,
  );
  // One fetch covers the week, the day and the month (with its edges).
  const from = [dates[0], day, addDays(monthFirst, -6), today].sort()[0];
  const to = [dates[6], day, addDays(monthLast, 6)].sort().reverse()[0];

  const [
    { data: canEdit },
    { data: taskRows },
    { data: plan },
    { data: memberRows },
    { data: offRows },
    { data: machineRows },
    { data: jobRows },
    { data: sheet },
  ] = await Promise.all([
    userDb.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
    db
      .from("program_tasks")
      .select("id, year, name, category, areas, schedule, notes, sort")
      .eq("course_id", courseId)
      .gte("year", Math.min(year, week.year, month.year) - 1)
      .lte("year", Math.max(year, week.year, month.year) + 1)
      .order("sort")
      .order("name"),
    db
      .from("program_plans")
      .select("locked_at")
      .eq("course_id", courseId)
      .eq("year", year)
      .maybeSingle(),
    db
      .from("course_members")
      .select(
        "person_id, role, week_template, person:people!course_members_person_id_fkey(full_name)",
      )
      .eq("course_id", courseId)
      .eq("status", "active"),
    db
      .from("time_off")
      .select("id, person_id, starts_on, ends_on, reason")
      .eq("course_id", courseId)
      .gte("ends_on", from)
      .lte("starts_on", to)
      .order("starts_on"),
    db
      .from("equipment")
      .select("id, name, kind, unit_no, make_model, status, notes")
      .eq("course_id", courseId)
      .order("kind")
      .order("name"),
    db
      .from("jobs")
      .select(
        "id, work_date, slot, start_time, name, category, areas, notes, program_task_id, sort, job_assignments(id, person_id, equipment_id, status, reason, hours, person:people(full_name), machine:equipment(name, unit_no))",
      )
      .eq("course_id", courseId)
      .gte("work_date", from)
      .lte("work_date", to)
      .order("sort")
      .order("created_at"),
    db
      .from("run_sheets")
      .select("published_at")
      .eq("course_id", courseId)
      .eq("work_date", day)
      .maybeSingle(),
  ]);

  const allTasks: ProgramTask[] = (taskRows ?? []).map((t) => ({
    ...t,
    schedule: cleanSchedule(t.schedule, t.year),
  })) as ProgramTask[];
  const tasks = allTasks.filter((t) => t.year === year);

  // Plan vs actual for the year shown, through today (or the year's end).
  const [{ plan: baseline, lockedAt: baselineLocked }, actualAll] =
    await Promise.all([
      loadPlan(db, courseId, year),
      loadActuals(db, courseId, year),
    ]);
  const actual = actualAll.filter((j) => j.date <= today);
  const uptoWeek =
    year < thisWeek.year
      ? weeksInYear(year)
      : year === thisWeek.year
        ? thisWeek.week
        : 0;
  const compare = comparePlan(baseline, actual, uptoWeek);
  const nextYearExists = allTasks.some((t) => t.year === year + 1);
  const doneCount = compare.reduce((s, r) => s + r.done, 0);
  const plannedSoFar = compare.reduce((s, r) => s + r.plannedToDate, 0);

  const crew: CrewMember[] = (memberRows ?? [])
    .map((m) => {
      const person = (Array.isArray(m.person) ? m.person[0] : m.person) as {
        full_name: string;
      } | null;
      return {
        personId: m.person_id as string,
        name: person?.full_name ?? "Unnamed",
        role: ROLE_LABELS[m.role as keyof typeof ROLE_LABELS] ?? m.role,
        template: cleanTemplate(m.week_template),
        timeOff: (offRows ?? [])
          .filter((o) => o.person_id === m.person_id)
          .map((o) => ({
            id: o.id as string,
            from: o.starts_on as string,
            to: o.ends_on as string,
            reason: (o.reason as string | null) ?? null,
          })),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const one = <T,>(v: T | T[] | null | undefined) =>
    (Array.isArray(v) ? v[0] : v) ?? null;
  const jobs: PlanJob[] = (jobRows ?? []).map((j) => ({
    id: j.id,
    date: j.work_date,
    slot: j.slot as Slot,
    name: j.name,
    category: j.category,
    areas: j.areas ?? [],
    notes: j.notes,
    startTime: j.start_time ? String(j.start_time).slice(0, 5) : null,
    fromProgram: !!j.program_task_id,
    assignments: (j.job_assignments ?? [])
      .map((a) => {
        const p = one(a.person as unknown as { full_name: string } | null);
        const m = one(
          a.machine as unknown as {
            name: string;
            unit_no: string | null;
          } | null,
        );
        return {
          id: a.id,
          personId: a.person_id,
          personName: p?.full_name ?? "Unnamed",
          equipmentId: a.equipment_id,
          equipmentName: m
            ? `${m.unit_no ? `${m.unit_no} · ` : ""}${m.name}`
            : null,
          status: a.status as "open" | "done" | "not_done",
          reason: a.reason,
          hours: a.hours == null ? null : Number(a.hours),
        };
      })
      .sort((x, y) => x.personName.localeCompare(y.personName)),
  }));
  const crewOn = (d: string): DayCrew => ({
    date: d,
    people: crew.map((c) => ({
      personId: c.personId,
      name: c.name,
      hours: hoursOn(c.template, weekdayOf(d)),
      working: !!c.template[String(weekdayOf(d))],
      off: c.timeOff.some((o) => o.from <= d && o.to >= d),
    })),
  });
  const weekJobs = jobs.filter((j) => dates.includes(j.date));
  const dayJobs = jobs.filter((j) => j.date === day);
  const programCount = programJobsForWeek(
    allTasks.filter((t) => t.year === week.year),
    week.year,
    week.week,
  ).length;
  const plannedByDate: Record<string, number> = {};
  for (const j of jobs)
    plannedByDate[j.date] = (plannedByDate[j.date] ?? 0) + 1;
  const offByDate: Record<string, string[]> = {};
  for (
    let d = addDays(monthFirst, -6);
    d <= addDays(monthLast, 6);
    d = addDays(d, 1)
  )
    offByDate[d] = crewOn(d)
      .people.filter((p) => p.off)
      .map((p) => p.name);
  const crewUpcoming = crew.map((c) => ({
    ...c,
    timeOff: c.timeOff.filter((o) => o.to >= today),
  }));

  const machines = (machineRows ?? []) as Machine[];
  const inService = machines.filter((m) => m.status === "active").length;
  const offNow = crew.filter((c) =>
    c.timeOff.some((o) => o.from <= today && o.to >= today),
  ).length;
  const prevWeek = shiftWeek(week.year, week.week, -1);
  const nextWeek = shiftWeek(week.year, week.week, 1);
  const plannedWeeks = new Set(tasks.flatMap((t) => t.schedule.weeks)).size;
  const edit = Boolean(canEdit);

  const cards: SectionCard[] = [
    {
      id: "program",
      title: `Annual program ${year}`,
      pill: plan?.locked_at
        ? { label: "Plan locked", tone: "ok" }
        : tasks.length
          ? { label: "Draft", tone: "warn" }
          : { label: "Not started", tone: "wait" },
      facts: [
        { k: "Tasks", v: String(tasks.length) },
        { k: "Weeks with work", v: tasks.length ? String(plannedWeeks) : null },
      ],
      groups: [],
      note: "The year's best estimate of what gets done and when. Once it is locked, the actual work is compared against it.",
      extra: (
        <ProgramGrid
          courseId={courseId}
          year={year}
          tasks={tasks}
          canEdit={edit}
          currentWeek={thisWeek.year === year ? thisWeek.week : null}
          openMonths={(course?.open_months as number[] | null) ?? null}
          lockedAt={(plan?.locked_at as string | null) ?? null}
        />
      ),
    },
    {
      id: "crew",
      title: "Crew & availability",
      pill: offNow
        ? { label: `${offNow} off today`, tone: "warn" }
        : { label: `${crew.length} people`, tone: "acc" },
      facts: [
        { k: "People", v: String(crew.length) },
        {
          k: "Days off booked",
          v: String(crewUpcoming.reduce((n, c) => n + c.timeOff.length, 0)),
        },
      ],
      groups: [],
      note: "Each person's normal days and hours, and their days off. Hours spent on each job are logged by the crew each day, not planned here.",
      extra: (
        <CrewAvailability
          courseId={courseId}
          crew={crewUpcoming}
          canEdit={edit}
        />
      ),
    },
    {
      id: "equipment",
      title: "Equipment",
      pill: machines.length
        ? { label: `${inService} in service`, tone: "ok" }
        : { label: "None listed", tone: "wait" },
      facts: [
        { k: "Machines", v: String(machines.length) },
        {
          k: "Down for repair",
          v: String(machines.filter((m) => m.status === "down").length),
        },
      ],
      groups: [],
      note: "The machines the run sheet can assign.",
      extra: (
        <EquipmentList courseId={courseId} machines={machines} canEdit={edit} />
      ),
    },
    {
      id: "month",
      title: "Monthly calendar",
      pill: {
        label: `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month.month - 1]} ${month.year}`,
        tone: "acc",
      },
      facts: [],
      groups: [],
      note: "What the annual program puts on each day. Click a day to open that week's plan.",
      extra: (
        <MonthCalendar
          year={month.year}
          month={month.month}
          tasks={allTasks}
          plannedByDate={plannedByDate}
          offByDate={offByDate}
          today={today}
        />
      ),
    },
    {
      id: "week",
      title: dates.includes(today) ? "This week" : `Week ${week.week}`,
      pill: weekJobs.length
        ? { label: `${weekJobs.length} jobs`, tone: "acc" }
        : programCount
          ? { label: "Not filled in", tone: "warn" }
          : { label: "Nothing planned", tone: "wait" },
      facts: [],
      groups: [],
      extra: (
        <WeekPlan
          courseId={courseId}
          week={week}
          dates={dates}
          jobs={weekJobs}
          crew={dates.map(crewOn)}
          canEdit={edit}
          today={today}
          programCount={programCount}
          nav={{
            prev: weekKey(prevWeek.year, prevWeek.week),
            next: weekKey(nextWeek.year, nextWeek.week),
            now: weekKey(thisWeek.year, thisWeek.week),
          }}
        />
      ),
    },
    {
      id: "day",
      title: day === today ? "Today's run sheet" : "Run sheet",
      subtitle: day === today ? undefined : day,
      pill: sheet?.published_at
        ? { label: "Published", tone: "ok" }
        : dayJobs.length
          ? { label: "Not published", tone: "warn" }
          : { label: "No jobs", tone: "wait" },
      facts: [],
      groups: [],
      extra: (
        <RunSheet
          courseId={courseId}
          date={day}
          jobs={dayJobs}
          crew={crewOn(day)}
          machines={machines}
          publishedAt={(sheet?.published_at as string | null) ?? null}
          canEdit={edit}
          today={today}
          nav={{ prev: addDays(day, -1), next: addDays(day, 1) }}
        />
      ),
    },
    {
      id: "actual",
      title: `Plan vs actual ${year}`,
      pill: plannedSoFar
        ? {
            label: `${Math.round((doneCount / plannedSoFar) * 100)}% of plan done`,
            tone: doneCount >= plannedSoFar * 0.9 ? "ok" : "warn",
          }
        : doneCount
          ? { label: `${doneCount} jobs done`, tone: "acc" }
          : { label: "No data yet", tone: "wait" },
      facts: [
        { k: "Planned so far", v: String(plannedSoFar) },
        { k: "Done", v: String(doneCount) },
        {
          k: "Hours logged",
          v: String(
            Math.round(compare.reduce((s, r) => s + r.hours, 0) * 10) / 10,
          ),
        },
      ],
      groups: [],
      extra: (
        <PlanActual
          courseId={courseId}
          year={year}
          rows={compare}
          lockedAt={baselineLocked}
          throughLabel={
            year < thisWeek.year
              ? "year end"
              : dayLabel(today, { month: "short", day: "numeric" })
          }
          canEdit={edit}
          nextYearExists={nextYearExists}
        />
      ),
    },
  ];

  return (
    <div className="px-4 py-6 md:px-6">
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">Schedules</h1>
        <p className="text-[var(--ink-3)]">
          The annual program, who is available, and the machines to assign.
        </p>
      </div>
      <SectionCards
        attention={[]}
        cards={cards}
        initial={sp.section ?? (tasks.length ? "program" : "day")}
      />
    </div>
  );
}
