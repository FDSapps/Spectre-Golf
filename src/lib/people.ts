import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import type { CourseRole } from "@/lib/access";
import { VIEW_AS_COOKIE, parseViewAs } from "@/lib/view-as";

export type Membership = {
  courseId: string;
  courseName: string;
  role: CourseRole;
};
export type Me = {
  personId: string;
  fullName: string;
  language: string;
  isStaff: boolean;
  courses: Membership[];
  // Spectre staff previewing the app as another role ("View as"). Null otherwise.
  viewAs: CourseRole | null;
};

// Spectre staff who aren't previewing another role: they see staff-only
// pages, menus and controls.
export function staffView(me: Me | null): boolean {
  return !!me?.isStaff && !me.viewAs;
}

// Links the signed-in Clerk account to the Spectre person it was added as,
// using only phone numbers and emails Clerk has verified. Returns null when
// nobody with those details has been added to Spectre.
export async function getMe(): Promise<Me | null> {
  const user = await currentUser();
  if (!user) return null;

  const phone =
    user.phoneNumbers.find((p) => p.verification?.status === "verified")
      ?.phoneNumber ?? null;
  const email =
    user.emailAddresses.find((e) => e.verification?.status === "verified")
      ?.emailAddress ?? null;

  const { data: personId, error } = await supabaseAdmin().rpc(
    "link_clerk_user",
    {
      p_clerk_user_id: user.id,
      p_phone: phone,
      p_email: email,
    },
  );
  if (error) throw error;
  if (!personId) return null;

  const db = await supabaseForUser();
  const { data: person, error: pErr } = await db
    .from("people")
    .select("id, full_name, preferred_language, is_spectre_staff")
    .eq("id", personId)
    .single();
  if (pErr) throw pErr;

  const { data: rows, error: mErr } = await db
    .from("course_members")
    .select("role, status, courses(id, name)")
    .eq("person_id", personId)
    .neq("status", "deactivated");
  if (mErr) throw mErr;

  const courses = (rows ?? []).flatMap((r) => {
    const c = r.courses as unknown as { id: string; name: string } | null;
    return c
      ? [{ courseId: c.id, courseName: c.name, role: r.role as CourseRole }]
      : [];
  });

  return {
    personId: person.id,
    fullName: person.full_name,
    language: person.preferred_language,
    isStaff: person.is_spectre_staff,
    courses,
    viewAs: person.is_spectre_staff
      ? parseViewAs((await cookies()).get(VIEW_AS_COOKIE)?.value)
      : null,
  };
}
