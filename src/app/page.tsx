import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { ROLE_LABELS } from "@/lib/access";
import { buildNav } from "@/lib/shell";
import { supabaseForUser } from "@/lib/supabase";
import { courseCard, plural, tzOk, type Client, type Course, type Member } from "@/lib/course-cards";
import { AppShell } from "@/components/shell/AppShell";
import { SectionCards, type Attention, type SectionCard } from "@/components/SectionCards";
import { PasskeyOffer } from "@/components/PasskeyOffer";

export const dynamic = "force-dynamic";

// Home: a card for each course the person can see (every course for
// Spectre staff); picking one opens its details beside the cards.
export default async function Home({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const me = await getMe();

  // Someone at a single course goes straight in: crew to Crew Chat,
  // everyone else to the course page.
  if (me && !me.isStaff && me.courses.length === 1) redirect(`/courses/${me.courses[0].courseId}`);

  if (!me)
    return (
      <AppShell me={me} nav={buildNav(me)}>
        <p className="mx-auto max-w-3xl px-4 py-6 text-[var(--ink-2)] md:px-6">
          You&apos;re signed in, but you haven&apos;t been added to Spectre. Ask your superintendent to add you.
        </p>
      </AppShell>
    );

  const { section } = await searchParams;
  const db = await supabaseForUser();
  const ids = me.courses.map((c) => c.courseId);
  const courseQuery = db.from("courses").select("id, name, country, holes, timezone, organization_id, created_at").order("name");
  const memberQuery = db
    .from("course_members")
    .select("course_id, role, status, person:people!course_members_person_id_fkey(full_name)")
    .neq("status", "deactivated");
  const [{ data: courseRows }, { data: clientRows }, { data: memberRows }] = await Promise.all([
    me.isStaff ? courseQuery : courseQuery.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
    db.from("organizations").select("id, name, created_at"),
    me.isStaff ? memberQuery : memberQuery.in("course_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]),
  ]);
  const courses = (courseRows ?? []) as Course[];
  const clients = (clientRows ?? []) as Client[];
  const members = (memberRows ?? []) as unknown as Member[];
  const membersOf = (id: string) => members.filter((m) => m.course_id === id);

  const cards: SectionCard[] = courses.map((c) => {
    const mine = me.courses.find((m) => m.courseId === c.id);
    const card = courseCard(
      c,
      clients.find((o) => o.id === c.organization_id) ?? null,
      membersOf(c.id),
      me.isStaff
        ? undefined
        : [
            ...(mine?.role !== "crew" ? [{ label: "Open course", href: `/courses/${c.id}`, primary: true }] : []),
            { label: "Crew Chat", href: `/courses/${c.id}/chat`, primary: mine?.role === "crew" },
          ],
    );
    return mine ? { ...card, subtitle: `${ROLE_LABELS[mine.role]}${card.subtitle ? " · " + card.subtitle : ""}` } : card;
  });

  const attention: Attention[] = [];
  if (me.isStaff) {
    const noSuper = courses.filter((c) => !membersOf(c.id).some((m) => m.role === "superintendent"));
    const badTz = courses.filter((c) => !tzOk(c.timezone));
    if (noSuper.length)
      attention.push({
        title: `${plural(noSuper.length, "course")} without a superintendent`,
        detail: noSuper.map((c) => c.name).join(", "),
        tone: "bad",
        go: { label: "See", section: noSuper[0].id },
      });
    if (badTz.length)
      attention.push({
        title: `${plural(badTz.length, "course")} without a time zone`,
        detail: badTz.map((c) => c.name).join(", "),
        tone: "warn",
        go: { label: "Fix", href: `/courses/${badTz[0].id}/settings` },
      });
  }

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
        <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-[22px] font-bold">Welcome, {me.fullName.split(" ")[0]}</h1>
          <span className="mono text-sm text-[var(--ink-3)]">{plural(courses.length, "course")}</span>
          <p className="w-full text-[var(--ink-3)]">
            {me.isStaff ? "Every course in Spectre. Pick one to see how it's doing." : "Your courses. Pick one to see how it's doing."}
          </p>
        </div>
        <PasskeyOffer />
        {courses.length ? (
          <SectionCards attention={attention} cards={cards} initial={section} />
        ) : me.isStaff ? (
          <p className="text-[var(--ink-2)]">
            No courses yet. Add one in{" "}
            <Link href="/clients" className="text-[var(--accent)] underline">
              Clients &amp; Courses
            </Link>
            .
          </p>
        ) : (
          <p className="text-[var(--ink-2)]">You haven&apos;t been added to a course yet.</p>
        )}
      </div>
    </AppShell>
  );
}
