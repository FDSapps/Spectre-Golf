import { COURSE_ROLES, type CourseRole } from "@/lib/access";

export const VIEW_AS_COOKIE = "spectre_view_as";

export function parseViewAs(value: string | undefined): CourseRole | null {
  return value && (COURSE_ROLES as readonly string[]).includes(value)
    ? (value as CourseRole)
    : null;
}
