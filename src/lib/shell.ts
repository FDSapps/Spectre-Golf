import "server-only";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { effectivePermissions, type CoursePermission, type CourseRole } from "@/lib/access";
import type { Me } from "@/lib/people";
import type { NavItem } from "@/components/shell/nav";

export type ShellCourse = { id: string; name: string; holes: number | null; timezone: string | null };

export type CourseAccess = {
  course: ShellCourse;
  role: CourseRole | null; // null: Spectre staff who isn't a member here
  chat: boolean;
  people: boolean;
  settings: boolean;
};

// What the signed-in person can open at one course. Null when the course
// doesn't exist or they can't see it.
export async function getCourseAccess(me: Me, courseId: string): Promise<CourseAccess | null> {
  const membership = me.courses.find((c) => c.courseId === courseId);
  if (!membership && !me.isStaff) return null;

  const db = membership ? await supabaseForUser() : supabaseAdmin();
  const [{ data: course }, { data: grants }] = await Promise.all([
    db.from("courses").select("id, name, holes, timezone").eq("id", courseId).maybeSingle(),
    membership
      ? db.from("member_permissions").select("permission").eq("course_id", courseId).eq("person_id", me.personId)
      : Promise.resolve({ data: [] as { permission: string }[] }),
  ]);
  if (!course) return null;

  if (!membership) return { course, role: null, chat: true, people: true, settings: true };

  const perms = effectivePermissions(
    membership.role,
    (grants ?? []).map((g) => g.permission as CoursePermission),
  );
  return {
    course,
    role: membership.role,
    // Same rule as inChat() in chat-rules: owners/GMs only with "See crew chat".
    chat: membership.role !== "owner_gm" || perms.has("view_crew_chat"),
    people: perms.has("add_people"),
    settings: perms.has("manage_course"),
  };
}

// Crew who only ever see Crew Chat: no home screen in their menu.
export function chatOnly(me: Me): boolean {
  return !me.isStaff && me.courses.length > 0 && me.courses.every((c) => c.role === "crew");
}

// The rail, in order. Module pages from the mockup (Intelligence, Ground
// Sensors, ...) join here as each one is built.
export function buildNav(me: Me | null, access?: CourseAccess): NavItem[] {
  const items: NavItem[] = [];
  if (!me || !chatOnly(me)) items.push({ href: "/", label: "Home", icon: "home" });
  if (access) {
    const base = `/courses/${access.course.id}`;
    if (access.chat) items.push({ href: `${base}/chat`, label: "Crew Chat", icon: "chat" });
    if (access.people) items.push({ href: `${base}/people`, label: "People", icon: "people" });
    if (access.settings) items.push({ href: `${base}/settings`, label: "Course settings", icon: "settings" });
  }
  if (me?.isStaff) {
    items.push({ href: "/clients", label: "Clients & Courses", icon: "clients" });
    items.push({ href: "/admin", label: "Spectre staff", icon: "admin" });
  }
  return items;
}
