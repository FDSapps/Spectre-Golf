// Spectre roles and permissions.
// Keep in step with role_default_permissions() in
// supabase/migrations/20261213000000_users_and_access.sql.

export const COURSE_ROLES = ["owner_gm", "superintendent", "assistant", "crew"] as const;
export type CourseRole = (typeof COURSE_ROLES)[number];

export const COURSE_PERMISSIONS = [
  "add_people",
  "view_crew_chat",
  "manage_channels",
  "view_reports",
  "manage_course",
  "manage_schedule",
] as const;
export type CoursePermission = (typeof COURSE_PERMISSIONS)[number];

export const ROLE_LABELS: Record<CourseRole, string> = {
  owner_gm: "Owner / GM",
  superintendent: "Superintendent",
  assistant: "Assistant / Foreman",
  crew: "Crew",
};

export const PERMISSION_LABELS: Record<CoursePermission, string> = {
  add_people: "Add and deactivate people",
  view_crew_chat: "See crew chat",
  manage_channels: "Manage chat channels",
  view_reports: "See reports and dashboards",
  manage_course: "Edit course settings",
  manage_schedule: "Build the schedule and run sheets",
};

export const ROLE_DEFAULT_PERMISSIONS: Record<CourseRole, readonly CoursePermission[]> = {
  superintendent: ["add_people", "view_crew_chat", "manage_channels", "view_reports", "manage_course", "manage_schedule"],
  assistant: ["view_crew_chat", "manage_channels", "view_reports", "manage_schedule"],
  owner_gm: ["view_reports"],
  crew: [],
};

export function effectivePermissions(
  role: CourseRole,
  granted: readonly CoursePermission[] = [],
): Set<CoursePermission> {
  return new Set([...ROLE_DEFAULT_PERMISSIONS[role], ...granted]);
}
