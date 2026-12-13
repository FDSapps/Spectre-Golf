import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { CreateCourseForm } from "@/components/CreateCourseForm";

export default async function AdminPage() {
  const me = await getMe();
  if (!me?.isStaff) redirect("/");
  const db = await supabaseForUser();
  const { data: courses } = await db.from("courses").select("id, name, country, holes").order("name");

  return (
    <main className="mx-auto max-w-3xl px-5 py-8">
      <Link href="/" className="text-sm text-sky-300">
        ← Home
      </Link>
      <h1 className="mt-3 font-[family-name:var(--font-inter-tight)] text-3xl font-semibold">Spectre staff</h1>

      <section className="mt-6 rounded-xl bg-[var(--navy-deep)] p-5">
        <h2 className="mb-4 font-semibold">New course</h2>
        <CreateCourseForm />
      </section>

      <h2 className="mt-8 font-semibold">All courses</h2>
      <ul className="mt-2 divide-y divide-white/10">
        {(courses ?? []).map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2">
            <Link href={`/courses/${c.id}/people`} className="flex min-h-12 flex-1 flex-col justify-center">
              <span>{c.name}</span>
              <span className="text-sm text-slate-400">
                {[c.country, c.holes && `${c.holes} holes`].filter(Boolean).join(" · ")}
              </span>
            </Link>
            <Link href={`/courses/${c.id}/chat`} className="flex min-h-11 items-center rounded-lg border border-white/30 px-3 text-sm">
              Crew Chat
            </Link>
          </li>
        ))}
        {(courses ?? []).length === 0 && <li className="py-3 text-slate-300">No courses yet.</li>}
      </ul>
    </main>
  );
}
