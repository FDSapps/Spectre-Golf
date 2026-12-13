import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import { AppShell } from "@/components/shell/AppShell";
import { CreateCourseForm } from "@/components/CreateCourseForm";

export default async function AdminPage() {
  const me = await getMe();
  if (!me?.isStaff) redirect("/");
  const db = await supabaseForUser();
  const { data: courses } = await db.from("courses").select("id, name, country, holes").order("name");

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        <h1 className="text-[22px] font-bold">Spectre staff</h1>
        <p className="text-[var(--ink-3)]">Courses and their first superintendents</p>

        <section className="card mt-5 p-5">
          <h2 className="mb-4 text-[15px] font-semibold">New course</h2>
          <CreateCourseForm />
        </section>

        <section className="card mt-4 overflow-hidden">
          <h2 className="border-b border-[var(--hair)] px-4 py-3 text-[15px] font-semibold">All courses</h2>
          <ul className="divide-y divide-[var(--hair)]">
            {(courses ?? []).map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-2">
                <Link href={`/courses/${c.id}/people`} className="flex min-h-12 flex-1 flex-col justify-center">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-sm text-[var(--ink-3)]">
                    {[c.country, c.holes && `${c.holes} holes`].filter(Boolean).join(" · ")}
                  </span>
                </Link>
                <Link href={`/courses/${c.id}/chat`} className="btn flex items-center text-sm">
                  Crew Chat
                </Link>
              </li>
            ))}
            {(courses ?? []).length === 0 && <li className="px-4 py-3 text-[var(--ink-2)]">No courses yet.</li>}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}
