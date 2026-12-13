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
import { cleanSchedule, isoWeek, type ProgramTask } from "@/lib/schedule";
import { ROLE_LABELS } from "@/lib/access";

export const dynamic = "force-dynamic";

// Schedules (Michael, Dec 13 2026): the annual program is the year's best
// estimate, like a budget. It breaks down into a monthly calendar, a weekly
// plan and daily run sheets; actual work is compared back against it.
export default async function SchedulesPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ year?: string; section?: string }>;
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

  const now = new Date();
  const thisWeek = isoWeek(now);
  const askedYear = Number(sp.year);
  const year =
    Number.isInteger(askedYear) && askedYear >= 2020 && askedYear <= 2100
      ? askedYear
      : thisWeek.year;
  const today = now.toISOString().slice(0, 10);

  const userDb = await supabaseForUser();
  const db = access.role ? userDb : supabaseAdmin();
  const [
    { data: canEdit },
    { data: course },
    { data: taskRows },
    { data: plan },
    { data: memberRows },
    { data: offRows },
    { data: machineRows },
  ] = await Promise.all([
    userDb.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
    db.from("courses").select("open_months").eq("id", courseId).maybeSingle(),
    db
      .from("program_tasks")
      .select("id, year, name, category, areas, schedule, notes, sort")
      .eq("course_id", courseId)
      .eq("year", year)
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
        "person_id, role, work_days, hours_per_day, start_time, person:people!course_members_person_id_fkey(full_name)",
      )
      .eq("course_id", courseId)
      .eq("status", "active"),
    db
      .from("time_off")
      .select("id, person_id, starts_on, ends_on, reason")
      .eq("course_id", courseId)
      .gte("ends_on", today)
      .order("starts_on"),
    db
      .from("equipment")
      .select("id, name, kind, unit_no, make_model, status, notes")
      .eq("course_id", courseId)
      .order("kind")
      .order("name"),
  ]);

  const tasks: ProgramTask[] = (taskRows ?? []).map((t) => ({
    ...t,
    schedule: cleanSchedule(t.schedule, year),
  })) as ProgramTask[];

  const crew: CrewMember[] = (memberRows ?? [])
    .map((m) => {
      const person = (Array.isArray(m.person) ? m.person[0] : m.person) as {
        full_name: string;
      } | null;
      return {
        personId: m.person_id as string,
        name: person?.full_name ?? "Unnamed",
        role: ROLE_LABELS[m.role as keyof typeof ROLE_LABELS] ?? m.role,
        workDays: (m.work_days as number[]) ?? [1, 2, 3, 4, 5],
        hours: Number(m.hours_per_day ?? 8),
        start: String(m.start_time ?? "06:00").slice(0, 5),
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

  const machines = (machineRows ?? []) as Machine[];
  const inService = machines.filter((m) => m.status === "active").length;
  const offNow = crew.filter((c) =>
    c.timeOff.some((o) => o.from <= today && o.to >= today),
  ).length;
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
          v: String(crew.reduce((n, c) => n + c.timeOff.length, 0)),
        },
      ],
      groups: [],
      note: "Each person's normal days and hours, and their days off. Hours spent on each job are logged by the crew each day, not planned here.",
      extra: (
        <CrewAvailability courseId={courseId} crew={crew} canEdit={edit} />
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
      id: "week",
      title: "This week",
      pill: { label: "Coming next", tone: "wait" },
      facts: [{ k: "Week", v: `${thisWeek.week} of ${thisWeek.year}` }],
      groups: [],
      note: "The monthly calendar and weekly plan (mornings and afternoons, with crew capacity) are built from the annual program. This is the next step.",
    },
    {
      id: "today",
      title: "Today's run sheet",
      pill: { label: "Coming next", tone: "wait" },
      facts: [],
      groups: [],
      note: "Who goes where with which machine. The superintendent publishes it to the crew through Crew Chat, and the crew mark each job done or not done.",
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
        initial={sp.section ?? "program"}
      />
    </div>
  );
}
