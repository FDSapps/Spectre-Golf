import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { loadCrew } from "@/lib/crew-data";
import { CrewOverview } from "@/components/crew/CrewOverview";
import {
  addDays,
  dayLabel,
  isoWeek,
  weekDates,
  weekdayOf,
} from "@/lib/schedule";

export const dynamic = "force-dynamic";

// Crew overview: everyone's standard week as bars, for spotting coverage.
export default async function CrewOverviewPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access?.people) notFound();
  const db = access.role ? await supabaseForUser() : supabaseAdmin();

  const { data: course } = await db
    .from("courses")
    .select("timezone")
    .eq("id", courseId)
    .maybeSingle();
  let today: string;
  try {
    today = new Intl.DateTimeFormat("en-CA", {
      timeZone: course?.timezone || "UTC",
    }).format(new Date());
  } catch {
    today = new Date().toISOString().slice(0, 10);
  }
  const w = isoWeek(new Date(`${today}T12:00:00Z`));
  const week = weekDates(w.year, w.week);

  const [crew, { data: offRows }] = await Promise.all([
    loadCrew(db, courseId),
    supabaseAdmin()
      .from("time_off")
      .select("person_id, starts_on, ends_on")
      .eq("course_id", courseId)
      .lte("starts_on", week[6])
      .gte("ends_on", week[0]),
  ]);
  const people = crew.people.filter((p) => p.status !== "deactivated");
  const dates: Record<number, string> = {};
  for (const d of week) dates[weekdayOf(d)] = dayLabel(d, { day: "numeric" });
  const offOn: Record<string, number[]> = {};
  for (const o of offRows ?? [])
    for (let d = week[0]; d <= week[6]; d = addDays(d, 1))
      if (d >= o.starts_on && d <= o.ends_on)
        (offOn[o.person_id] ??= []).push(weekdayOf(d));

  return (
    <div className="flex flex-col gap-4 px-4 py-5 md:px-6">
      <nav className="flex items-center gap-2 text-[12.5px] text-[var(--ink-3)]">
        <Link
          href={`/courses/${courseId}?section=people`}
          className="text-[var(--accent)]"
        >
          People
        </Link>
        <span>/</span>
        <span>Crew overview</span>
      </nav>
      <div>
        <h1 className="text-[22px] font-bold">Crew overview</h1>
        <p className="text-[var(--ink-3)]">
          Everyone&rsquo;s standard week, this week (
          {dayLabel(week[0], { month: "short", day: "numeric" })} –{" "}
          {dayLabel(week[6], { month: "short", day: "numeric" })}).
        </p>
      </div>
      <CrewOverview
        courseId={courseId}
        people={people}
        groups={crew.groups}
        dates={dates}
        offOn={offOn}
      />
    </div>
  );
}
