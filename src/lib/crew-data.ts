import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import { cleanTemplate, type WeekTemplate } from "@/lib/crew";

export type CrewPerson = {
  personId: string;
  name: string;
  role: CourseRole;
  roleLabel: string;
  status: "invited" | "active" | "deactivated";
  phone: string | null;
  email: string | null;
  language: string;
  template: WeekTemplate;
  skills: string[];
  groupIds: string[];
};
export type CrewGroup = { id: string; name: string };

const ROLE_ORDER: CourseRole[] = [
  "superintendent",
  "assistant",
  "owner_gm",
  "crew",
];

// A course's people with their crew groups, skills and weekly template,
// sorted superintendent first, then by name.
export async function loadCrew(
  db: SupabaseClient,
  courseId: string,
): Promise<{ people: CrewPerson[]; groups: CrewGroup[] }> {
  const [{ data: rows }, { data: groups }, { data: links }] = await Promise.all(
    [
      db
        .from("course_members")
        .select(
          "person_id, role, status, week_template, skills, person:people!course_members_person_id_fkey(full_name, phone, email, preferred_language)",
        )
        .eq("course_id", courseId),
      db
        .from("crew_groups")
        .select("id, name")
        .eq("course_id", courseId)
        .order("sort")
        .order("name"),
      db
        .from("crew_group_members")
        .select("group_id, person_id")
        .eq("course_id", courseId),
    ],
  );
  const people = (rows ?? []).map((r) => {
    const p = (Array.isArray(r.person) ? r.person[0] : r.person) as {
      full_name: string;
      phone: string | null;
      email: string | null;
      preferred_language: string;
    } | null;
    return {
      personId: r.person_id as string,
      name: p?.full_name ?? "Unknown",
      role: r.role as CourseRole,
      roleLabel: ROLE_LABELS[r.role as CourseRole] ?? r.role,
      status: r.status as CrewPerson["status"],
      phone: p?.phone ?? null,
      email: p?.email ?? null,
      language: p?.preferred_language ?? "en",
      template: cleanTemplate(r.week_template),
      skills: (r.skills as string[] | null) ?? [],
      groupIds: (links ?? [])
        .filter((l) => l.person_id === r.person_id)
        .map((l) => l.group_id as string),
    };
  });
  people.sort(
    (a, b) =>
      Number(a.status === "deactivated") - Number(b.status === "deactivated") ||
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      a.name.localeCompare(b.name),
  );
  return { people, groups: (groups ?? []) as CrewGroup[] };
}
