import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import { LANGUAGES } from "@/lib/i18n";
import { AppShell } from "@/components/shell/AppShell";
import { StaffForm } from "@/components/StaffForms";
import { addStaffAction, removeStaffAction, updateStaffAction } from "./actions";

export const dynamic = "force-dynamic";

// Spectre staff: the people who run Spectre. Clients and courses have their
// own page.
export default async function StaffPage() {
  const me = await getMe();
  if (!me?.isStaff) redirect("/");
  const db = await supabaseForUser();
  const { data: staff } = await db
    .from("people")
    .select("id, full_name, phone, email, preferred_language, clerk_user_id, created_at")
    .eq("is_spectre_staff", true)
    .order("full_name");

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
        <h1 className="text-[22px] font-bold">Spectre staff</h1>
        <p className="text-[var(--ink-3)]">People who run Spectre. Staff can see and manage every client and course.</p>

        <section className="card mt-5 overflow-hidden">
          <h2 className="border-b border-[var(--hair)] px-4 py-3 text-[15px] font-semibold">
            Staff <span className="mono ml-1 text-xs font-normal text-[var(--ink-3)]">{(staff ?? []).length}</span>
          </h2>
          <ul className="divide-y divide-[var(--hair)]">
            {(staff ?? []).map((s) => (
              <li key={s.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-[200px] flex-1">
                    <div className="font-semibold">
                      {s.full_name}
                      {s.id === me.personId && <span className="ml-2 text-xs font-normal text-[var(--ink-3)]">(you)</span>}
                    </div>
                    <div className="text-sm text-[var(--ink-2)]">
                      {[s.phone, s.email].filter(Boolean).join(" · ")} ·{" "}
                      {LANGUAGES.find((l) => l.code === s.preferred_language)?.label ?? s.preferred_language}
                    </div>
                  </div>
                  {s.id !== me.personId && (
                    <form action={removeStaffAction.bind(null, s.id)}>
                      <button className="btn text-sm">Remove from staff</button>
                    </form>
                  )}
                </div>
                <details className="mt-1">
                  <summary className="inline-flex min-h-9 cursor-pointer list-none items-center text-sm text-[var(--accent)]">Edit</summary>
                  <div className="pt-2">
                    <StaffForm
                      action={updateStaffAction.bind(null, s.id)}
                      initial={{ fullName: s.full_name, phone: s.phone, email: s.email, language: s.preferred_language }}
                      submitLabel="Save"
                    />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </section>

        <section className="card mt-4 p-5">
          <h2 className="mb-4 text-[15px] font-semibold">Add a staff member</h2>
          <StaffForm action={addStaffAction} submitLabel="Add to staff" />
        </section>
      </div>
    </AppShell>
  );
}
