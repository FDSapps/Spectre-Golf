import "server-only";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  effectivePermissions,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";
import { staffView, type Me } from "@/lib/people";
import type { NavItem } from "@/components/shell/nav";
import {
  INTEGRATIONS_MODULE,
  LAYOUT_MODULE,
  MODULES,
  RAIL,
} from "@/lib/modules";

export type ShellCourse = {
  id: string;
  name: string;
  holes: number | null;
  timezone: string | null;
  clientName: string | null;
};

export type CourseAccess = {
  course: ShellCourse;
  role: CourseRole | null; // null: Spectre staff who isn't a member here
  overview: boolean; // the course page (everyone but crew)
  modules: boolean; // Intelligence, Weather, ... (needs "See reports and dashboards")
  chat: boolean;
  people: boolean;
  settings: boolean;
};

// What the signed-in person can open at one course. Null when the course
// doesn't exist or they can't see it.
export async function getCourseAccess(
  me: Me,
  courseId: string,
): Promise<CourseAccess | null> {
  const membership = me.courses.find((c) => c.courseId === courseId);
  if (!membership && !me.isStaff) return null;

  const db = membership ? await supabaseForUser() : supabaseAdmin();
  const [{ data: row }, { data: grants }] = await Promise.all([
    db
      .from("courses")
      .select("id, name, holes, timezone, organizations(name)")
      .eq("id", courseId)
      .maybeSingle(),
    membership
      ? db
          .from("member_permissions")
          .select("permission")
          .eq("course_id", courseId)
          .eq("person_id", me.personId)
      : Promise.resolve({ data: [] as { permission: string }[] }),
  ]);
  if (!row) return null;
  const org = row.organizations as unknown as { name: string } | null;
  const course: ShellCourse = {
    id: row.id,
    name: row.name,
    holes: row.holes,
    timezone: row.timezone,
    clientName: org?.name ?? null,
  };

  if (!membership && !me.viewAs)
    return {
      course,
      role: null,
      overview: true,
      modules: true,
      chat: true,
      people: true,
      settings: true,
    };

  // Staff using "View as" get the role's standard permissions, nothing extra.
  const role = me.viewAs ?? membership!.role;
  const perms = me.viewAs
    ? effectivePermissions(me.viewAs)
    : effectivePermissions(
        role,
        (grants ?? []).map((g) => g.permission as CoursePermission),
      );
  return {
    course,
    role: membership ? membership.role : null,
    overview: role !== "crew",
    modules: role !== "crew" && perms.has("view_reports"),
    // Same rule as inChat() in chat-rules: owners/GMs only with "See crew chat".
    chat: role !== "owner_gm" || perms.has("view_crew_chat"),
    people: perms.has("add_people"),
    settings: perms.has("manage_course"),
  };
}

// Crew who only ever see Crew Chat: no home screen in their menu.
export function chatOnly(me: Me): boolean {
  if (me.viewAs) return me.viewAs === "crew";
  return (
    !me.isStaff &&
    me.courses.length > 0 &&
    me.courses.every((c) => c.role === "crew")
  );
}

// The rail, in order. Inside a course: the course and its modules (in the
// mockup's order), then the way back out.
export function buildNav(me: Me | null, access?: CourseAccess): NavItem[] {
  const items: NavItem[] = [];
  if (access) {
    const base = `/courses/${access.course.id}`;
    const c = (item: Omit<NavItem, "group">) =>
      items.push({ ...item, group: "course" });
    const t = (item: Omit<NavItem, "group">) =>
      items.push({ ...item, group: "tools" });
    if (access.overview)
      c({ href: base, label: "Course", icon: "course", exact: true });
    if (access.modules)
      for (const slug of RAIL) {
        const m =
          slug === "layout"
            ? LAYOUT_MODULE
            : slug === "integrations"
              ? INTEGRATIONS_MODULE
              : MODULES.find((x) => x.slug === slug);
        if (m) c({ href: `${base}/${m.slug}`, label: m.short, icon: m.icon });
      }
    // Crew Chat, People and Data sources open from the course page's cards
    // (and chat from the top bar's Course | Chat pill). Crew, who have no
    // course page, keep Crew Chat here.
    // Everyone who can be put on a run sheet sees their own jobs for today.
    const seenAs = me?.viewAs ?? access.role;
    if (seenAs && seenAs !== "owner_gm")
      t({ href: `${base}/my-day`, label: "My jobs", icon: "jobs" });
    if (access.chat && !access.overview)
      t({ href: `${base}/chat`, label: "Crew Chat", icon: "chat" });
  }
  const g = (item: Omit<NavItem, "group">) =>
    items.push({ ...item, group: "global" });
  if (!me || !chatOnly(me))
    g({ href: "/", label: access ? "All courses" : "Home", icon: "home" });
  if (staffView(me)) {
    g({ href: "/clients", label: "Clients & Courses", icon: "clients" });
    g({ href: "/admin", label: "Spectre staff", icon: "admin" });
  }
  return items;
}
