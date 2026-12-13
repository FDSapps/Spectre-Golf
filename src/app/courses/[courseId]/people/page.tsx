import { notFound } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import {
  PERMISSION_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_LABELS,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";
import { AddPersonForm } from "@/components/AddPersonForm";
import { findCountry } from "@/lib/countries";
import { addPersonAction, setPermissionAction, setStatusAction } from "./actions";

// Extra permissions worth offering per role (what the role doesn't already have).
const GRANTABLE: CoursePermission[] = ["add_people", "view_crew_chat", "manage_channels", "view_reports"];

type Row = {
  person_id: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  added_at: string;
  person: { full_name: string; phone: string | null; email: string | null; preferred_language: string } | null;
  added_by_person: { full_name: string } | null;
};

export default async function PeoplePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const db = await supabaseForUser();

  const { data: course } = await db.from("courses").select("id, name, country").eq("id", courseId).maybeSingle();
  if (!course) notFound();

  const [{ data: canAdd }, { data: isStaff }, { data: rows }, { data: grants }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "add_people" }),
    db.rpc("is_spectre_staff"),
    db
      .from("course_members")
      .select(
        "person_id, role, status, added_at, person:people!course_members_person_id_fkey(full_name, phone, email, preferred_language), added_by_person:people!course_members_added_by_fkey(full_name)",
      )
      .eq("course_id", courseId)
      .order("added_at"),
    db.from("member_permissions").select("person_id, permission").eq("course_id", courseId),
  ]);

  const members = (rows ?? []) as unknown as Row[];
  const extra = new Map<string, Set<CoursePermission>>();
  for (const g of grants ?? []) {
    if (!extra.has(g.person_id)) extra.set(g.person_id, new Set());
    extra.get(g.person_id)!.add(g.permission as CoursePermission);
  }
  const roles: CourseRole[] = isStaff
    ? ["superintendent", "assistant", "owner_gm", "crew"]
    : ["assistant", "owner_gm", "crew"];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <h1 className="text-[22px] font-bold">People</h1>
      <p className="text-[var(--ink-3)]">Who can sign in to {course.name}, and what they can do</p>

      {canAdd && (
        <section className="card mt-5 p-5">
          <h2 className="mb-4 text-[15px] font-semibold">Add someone</h2>
          <AddPersonForm action={addPersonAction.bind(null, courseId)} roles={roles} defaultCountry={findCountry(course.country)?.code} />
        </section>
      )}

      <ul className="card mt-4 divide-y divide-[var(--hair)] overflow-hidden">
        {members.map((m) => {
          const own = new Set(ROLE_DEFAULT_PERMISSIONS[m.role]);
          const theirs = extra.get(m.person_id) ?? new Set<CoursePermission>();
          const offer = GRANTABLE.filter((p) => !own.has(p));
          const off = m.status === "deactivated";
          return (
            <li key={m.person_id} className={`px-4 py-4 ${off ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <div className="font-semibold">{m.person?.full_name}</div>
                  <div className="text-sm text-[var(--ink-2)]">
                    {ROLE_LABELS[m.role]} · {m.person?.phone ?? m.person?.email}
                    {m.status === "invited" && " · hasn't signed in yet"}
                    {off && " · deactivated"}
                  </div>
                  <div className="text-xs text-[var(--ink-3)]">
                    Added {new Date(m.added_at).toLocaleDateString()}
                    {m.added_by_person && ` by ${m.added_by_person.full_name}`}
                  </div>
                </div>
                {canAdd && (m.role !== "superintendent" || isStaff) && (
                  <form action={setStatusAction.bind(null, courseId, m.person_id, off)}>
                    <button className="btn text-sm">
                      {off ? "Reactivate" : "Deactivate"}
                    </button>
                  </form>
                )}
              </div>
              {canAdd && !off && offer.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {offer.map((p) => {
                    const has = theirs.has(p);
                    return (
                      <form key={p} action={setPermissionAction.bind(null, courseId, m.person_id, p, !has)}>
                        <button
                          aria-pressed={has}
                          className={`min-h-9 rounded-full px-3 text-xs ${
                            has ? "bg-[var(--accent)] text-white" : "border border-[var(--hair-2)] text-[var(--ink-2)]"
                          }`}
                        >
                          {has ? "✓ " : "+ "}
                          {PERMISSION_LABELS[p]}
                        </button>
                      </form>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
        {members.length === 0 && <li className="px-4 py-4 text-[var(--ink-2)]">No one has been added yet.</li>}
      </ul>
    </div>
  );
}
