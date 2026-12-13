import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import { AppShell } from "@/components/shell/AppShell";
import { AddClientForm } from "@/components/AddClientForm";
import { CourseForm } from "@/components/CourseForm";
import { createCourseAction, renameClientAction } from "./actions";

export const dynamic = "force-dynamic";

type Course = { id: string; name: string; country: string | null; holes: number | null; organization_id: string | null };

// Spectre staff: clients (ownership groups) and each of their courses.
export default async function ClientsPage() {
  const me = await getMe();
  if (!me?.isStaff) redirect("/");
  const db = await supabaseForUser();
  const [{ data: clients }, { data: courses }] = await Promise.all([
    db.from("organizations").select("id, name").order("name"),
    db.from("courses").select("id, name, country, holes, organization_id").order("name"),
  ]);
  const all = (courses ?? []) as Course[];
  const loose = all.filter((c) => !c.organization_id || !(clients ?? []).some((o) => o.id === c.organization_id));

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
        <h1 className="text-[22px] font-bold">Clients and courses</h1>
        <p className="text-[var(--ink-3)]">
          {(clients ?? []).length} {(clients ?? []).length === 1 ? "client" : "clients"} · {all.length}{" "}
          {all.length === 1 ? "course" : "courses"}
        </p>

        <div className="mt-5 grid gap-4">
          {(clients ?? []).map((o) => {
            const theirs = all.filter((c) => c.organization_id === o.id);
            return (
              <section key={o.id} className="card overflow-hidden">
                <div className="flex flex-wrap items-center gap-3 border-b border-[var(--hair)] px-4 py-3">
                  <h2 className="text-[15px] font-semibold">{o.name}</h2>
                  <span className="mono text-xs text-[var(--ink-3)]">
                    {theirs.length} {theirs.length === 1 ? "course" : "courses"}
                  </span>
                  <details className="ml-auto">
                    <summary className="cursor-pointer list-none text-sm text-[var(--accent)]">Rename</summary>
                    <form action={renameClientAction.bind(null, o.id)} className="mt-2 flex gap-2">
                      <input name="clientName" defaultValue={o.name} required className="field" aria-label="Client name" />
                      <button className="btn">Save</button>
                    </form>
                  </details>
                </div>
                <CourseRows courses={theirs} empty="No courses yet. Add one below and pick this client." />
              </section>
            );
          })}

          {(loose.length > 0 || (clients ?? []).length === 0) && (
            <section className="card overflow-hidden">
              <div className="border-b border-[var(--hair)] px-4 py-3">
                <h2 className="text-[15px] font-semibold">Courses without a client</h2>
              </div>
              <CourseRows courses={loose} empty="No courses yet." />
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-4 text-[15px] font-semibold">Add a course</h2>
            <CourseForm
              action={createCourseAction}
              clients={clients ?? []}
              withSuperintendent
              submitLabel="Create course"
              pendingLabel="Creating…"
            />
          </section>

          <section className="card p-5">
            <h2 className="mb-1 text-[15px] font-semibold">Add a client</h2>
            <p className="mb-4 text-sm text-[var(--ink-3)]">An owner or ownership group. A client can have one course or many.</p>
            <AddClientForm />
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function CourseRows({ courses, empty }: { courses: Course[]; empty: string }) {
  if (courses.length === 0) return <p className="px-4 py-3 text-[var(--ink-2)]">{empty}</p>;
  return (
    <ul className="divide-y divide-[var(--hair)]">
      {courses.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
          <Link href={`/courses/${c.id}`} className="flex min-h-12 min-w-[200px] flex-1 flex-col justify-center">
            <span className="font-medium">{c.name}</span>
            <span className="text-sm text-[var(--ink-3)]">
              {[c.country, c.holes && `${c.holes} holes`].filter(Boolean).join(" · ") || "No details yet"}
            </span>
          </Link>
          <Link href={`/courses/${c.id}/people`} className="btn flex items-center text-sm">
            People
          </Link>
          <Link href={`/courses/${c.id}/settings`} className="btn flex items-center text-sm">
            Settings
          </Link>
        </li>
      ))}
    </ul>
  );
}
