import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import { buildNav } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { findSource } from "@/lib/data-sources";
import { plural, tzOk } from "@/lib/course-cards";
import { AppShell } from "@/components/shell/AppShell";
import { SectionCards, type SectionCard } from "@/components/SectionCards";
import { PasskeyOffer } from "@/components/PasskeyOffer";

export const dynamic = "force-dynamic";

type Course = { id: string; name: string; timezone: string | null };
type Member = {
  course_id: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  added_at: string;
  person: { full_name: string } | null;
};
type FileRow = {
  course_id: string;
  source: string;
  file_name: string;
  uploaded_at: string;
  by: { full_name: string } | null;
};

const WEEK = 7 * 24 * 3600 * 1000;
const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// Home: what needs doing across the courses you can see, not the course
// list itself (that's Clients & Courses). Count tiles on top; each tile
// opens its section.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const me = await getMe();

  // Someone at a single course goes straight in: crew to Crew Chat,
  // everyone else to the course page.
  if (me && !me.isStaff && me.courses.length === 1)
    redirect(`/courses/${me.courses[0].courseId}`);

  if (!me)
    return (
      <AppShell me={me} nav={buildNav(me)}>
        <p className="px-4 py-6 text-[var(--ink-2)] md:px-6">
          You&apos;re signed in, but you haven&apos;t been added to Spectre. Ask
          your superintendent to add you.
        </p>
      </AppShell>
    );

  const { section } = await searchParams;
  const db = me.isStaff ? supabaseAdmin() : await supabaseForUser();
  const ids = me.courses.map((c) => c.courseId);
  const scope = ids.length ? ids : ["00000000-0000-0000-0000-000000000000"];
  let courseQ = db.from("courses").select("id, name, timezone").order("name");
  let memberQ = db
    .from("course_members")
    .select(
      "course_id, role, status, added_at, person:people!course_members_person_id_fkey(full_name)",
    )
    .neq("status", "deactivated");
  let fileQ = db
    .from("course_files")
    .select(
      "course_id, source, file_name, uploaded_at, by:people!course_files_uploaded_by_fkey(full_name)",
    )
    .neq("status", "uploading")
    .order("uploaded_at", { ascending: false })
    .limit(50);
  if (!me.isStaff) {
    courseQ = courseQ.in("id", scope);
    memberQ = memberQ.in("course_id", scope);
    fileQ = fileQ.in("course_id", scope);
  }
  const [{ data: courseRows }, { data: memberRows }, { data: fileRows }] =
    await Promise.all([courseQ, memberQ, fileQ]);
  const courses = (courseRows ?? []) as Course[];
  const members = (memberRows ?? []) as unknown as Member[];
  const files = (fileRows ?? []) as unknown as FileRow[];
  const courseName = (id: string) =>
    courses.find((c) => c.id === id)?.name ?? "A course";
  const now = Date.now();

  // Needs attention: one row per problem, across courses.
  const issues: { course: Course; what: string; fix: string; href: string }[] =
    [];
  for (const c of courses) {
    const ms = members.filter((m) => m.course_id === c.id);
    const supers = ms.filter((m) => m.role === "superintendent");
    if (!supers.length)
      issues.push({
        course: c,
        what: "No superintendent",
        fix: "Add one",
        href: `/courses/${c.id}/people`,
      });
    else if (supers.every((m) => m.status === "invited"))
      issues.push({
        course: c,
        what: "Superintendent hasn't signed in",
        fix: "See people",
        href: `/courses/${c.id}/people`,
      });
    if (!tzOk(c.timezone))
      issues.push({
        course: c,
        what: "Time zone not set",
        fix: "Fix",
        href: `/courses/${c.id}/settings`,
      });
    if (!files.some((f) => f.course_id === c.id))
      issues.push({
        course: c,
        what: "No data added yet",
        fix: "Add files",
        href: `/courses/${c.id}/data`,
      });
  }
  const notSignedIn = members.filter((m) => m.status === "invited");
  const recentFiles = files.filter(
    (f) => now - Date.parse(f.uploaded_at) < WEEK,
  );
  const newPeople = members.filter((m) => now - Date.parse(m.added_at) < WEEK);
  const urgent = issues.filter((i) => i.what !== "No data added yet").length;

  const cards: SectionCard[] = [
    {
      id: "attention",
      title: "Needs attention",
      subtitle: issues.length ? "across your courses" : "nothing open",
      pill: issues.length
        ? { label: String(issues.length), tone: urgent ? "bad" : "warn" }
        : { label: "All clear", tone: "ok" },
      facts: [],
      groups: [],
      tables: [
        {
          title: `Open items · ${issues.length}`,
          head: ["Course", "What", "Next step"],
          rows: issues.map((i) => [i.course.name, i.what, i.fix]),
          empty: "Nothing needs attention right now.",
        },
      ],
      actions: issues
        .slice(0, 6)
        .map((i) => ({ label: `${i.fix}: ${i.course.name}`, href: i.href })),
    },
    {
      id: "signin",
      title: "Not signed in yet",
      subtitle: "added but haven't used Spectre",
      pill: notSignedIn.length
        ? { label: String(notSignedIn.length), tone: "warn" }
        : { label: "Everyone in", tone: "ok" },
      facts: [],
      groups: [],
      tables: [
        {
          title: `People · ${notSignedIn.length}`,
          head: ["Name", "Course", "Role", "Added"],
          rows: notSignedIn.map((m) => [
            m.person?.full_name ?? "Unknown",
            courseName(m.course_id),
            ROLE_LABELS[m.role],
            date(m.added_at),
          ]),
          empty: "Everyone who was added has signed in.",
        },
      ],
    },
    {
      id: "files",
      title: "New data",
      subtitle: "files added in the last 7 days",
      pill: recentFiles.length
        ? { label: String(recentFiles.length), tone: "acc" }
        : { label: "None this week", tone: "wait" },
      facts: [],
      groups: [],
      tables: [
        {
          title: `Files · ${recentFiles.length}`,
          head: ["File", "Source", "Course", "Added"],
          rows: recentFiles.map((f) => [
            f.file_name,
            findSource(f.source)?.label ?? f.source,
            courseName(f.course_id),
            `${date(f.uploaded_at)}${f.by ? " · " + f.by.full_name : ""}`,
          ]),
          empty: "No files were added this week.",
        },
      ],
    },
    {
      id: "people",
      title: "New people",
      subtitle: "added in the last 7 days",
      pill: newPeople.length
        ? { label: String(newPeople.length), tone: "acc" }
        : { label: "None this week", tone: "wait" },
      facts: [],
      groups: [],
      tables: [
        {
          title: `People · ${newPeople.length}`,
          head: ["Name", "Course", "Role", "Status"],
          rows: newPeople.map((m) => [
            m.person?.full_name ?? "Unknown",
            courseName(m.course_id),
            ROLE_LABELS[m.role],
            m.status === "active" ? "Signed in" : "Not signed in yet",
          ]),
          empty: "Nobody new this week.",
        },
      ],
    },
  ];

  const tiles = [
    {
      label: "Needs attention",
      n: issues.length,
      tone: issues.length
        ? urgent
          ? ("bad" as const)
          : ("warn" as const)
        : undefined,
      section: "attention",
    },
    {
      label: "Not signed in",
      n: notSignedIn.length,
      tone: notSignedIn.length ? ("warn" as const) : undefined,
      section: "signin",
    },
    { label: "New data", n: recentFiles.length, section: "files" },
    { label: "New people", n: newPeople.length, section: "people" },
  ];

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="flex flex-col gap-4 px-4 py-5 md:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-[22px] font-bold">
            Good to see you, {me.fullName.split(" ")[0]}
          </h1>
          <span className="text-[var(--ink-3)]">
            What needs doing across {plural(courses.length, "course")}.
            {staffView(me) && (
              <>
                {" "}
                The course list is in{" "}
                <Link
                  href="/clients"
                  className="text-[var(--accent)] underline"
                >
                  Clients &amp; Courses
                </Link>
                .
              </>
            )}
          </span>
        </div>
        <PasskeyOffer />
        <SectionCards
          attention={[]}
          cards={cards}
          initial={section}
          tiles={tiles}
        />
      </div>
    </AppShell>
  );
}
