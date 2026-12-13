"use server";

import { cookies } from "next/headers";
import { COURSE_ROLES, type CourseRole } from "@/lib/access";
import { getMe } from "@/lib/people";
import { VIEW_AS_COOKIE } from "@/lib/view-as";

// Spectre staff only: show the app's menus and pages the way someone with
// this role would see them. Saving still runs with the staff member's own
// access; this changes what is shown, not what is allowed.
export async function setViewAsAction(role: CourseRole) {
  if (!COURSE_ROLES.includes(role)) return;
  const me = await getMe();
  if (!me?.isStaff) return;
  (await cookies()).set(VIEW_AS_COOKIE, role, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    maxAge: 60 * 60 * 12,
  });
}

export async function clearViewAsAction() {
  (await cookies()).delete(VIEW_AS_COOKIE);
}
