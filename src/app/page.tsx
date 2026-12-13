import Link from "next/link";
import { redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { ROLE_LABELS } from "@/lib/access";
import { buildNav, chatOnly, getCourseAccess } from "@/lib/shell";
import { AppShell } from "@/components/shell/AppShell";
import { PasskeyOffer } from "@/components/PasskeyOffer";

export const dynamic = "force-dynamic";

export default async function Home() {
  const me = await getMe();

  // Crew go straight to Crew Chat.
  if (me && chatOnly(me) && me.courses.length === 1) redirect(`/courses/${me.courses[0].courseId}/chat`);

  // With one course, its screens sit in the menu from the start.
  const only = me && me.courses.length === 1 ? await getCourseAccess(me, me.courses[0].courseId) : null;

  return (
    <AppShell me={me} course={only?.course} nav={buildNav(me, only ?? undefined)}>
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        {me ? (
          <>
            <h1 className="text-[22px] font-bold">Welcome, {me.fullName.split(" ")[0]}</h1>
            <p className="text-[var(--ink-3)]">{me.courses.length === 1 ? "Your course" : "Your courses"}</p>
            <PasskeyOffer />
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {me.courses.map((c) => (
                <li key={c.courseId} className="card flex flex-col p-4">
                  <Link href={`/courses/${c.courseId}`} className="font-semibold hover:text-[var(--accent)]">
                    {c.courseName}
                  </Link>
                  <div className="text-sm text-[var(--ink-3)]">{ROLE_LABELS[c.role]}</div>
                  <div className="mt-3 flex gap-2">
                    <Link href={`/courses/${c.courseId}/chat`} className="btn-pri flex flex-1 items-center justify-center">
                      Crew Chat
                    </Link>
                    {c.role !== "crew" && (
                      <Link href={`/courses/${c.courseId}/people`} className="btn flex flex-1 items-center justify-center">
                        People
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {me.courses.length === 0 && !me.isStaff && (
              <p className="mt-4 text-[var(--ink-2)]">You haven&apos;t been added to a course yet.</p>
            )}
            {me.courses.length === 0 && me.isStaff && (
              <p className="mt-4 text-[var(--ink-2)]">
                You&apos;re not a member of any course. Open{" "}
                <Link href="/clients" className="text-[var(--accent)] underline">
                  Clients &amp; Courses
                </Link>{" "}
                to see every course.
              </p>
            )}
          </>
        ) : (
          <p className="text-[var(--ink-2)]">
            You&apos;re signed in, but you haven&apos;t been added to Spectre. Ask your superintendent to add you.
          </p>
        )}
      </div>
    </AppShell>
  );
}
