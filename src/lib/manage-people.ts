import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  COURSE_PERMISSIONS,
  COURSE_ROLES,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";

export type NewPerson = {
  fullName: string;
  phone?: string;
  email?: string;
  language: string;
  role: CourseRole;
};

export class ManageError extends Error {}

export function normalizePhone(raw?: string | null): string | null {
  const p = (raw ?? "").replace(/[\s().-]/g, "");
  if (!p) return null;
  if (!/^\+[1-9]\d{6,14}$/.test(p))
    throw new ManageError(
      "Phone numbers need the country code, like +1 512 555 0100.",
    );
  return p;
}

export function normalizeEmail(raw?: string | null): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  if (!e) return null;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))
    throw new ManageError("That email doesn't look right.");
  return e;
}

async function myPersonId(db: Awaited<ReturnType<typeof supabaseForUser>>) {
  const { data, error } = await db.rpc("current_person_id");
  if (error) throw error;
  return data as string | null;
}

// Adds someone to a course. The signed-in person's own database permissions
// decide whether this is allowed (row level security): Spectre staff can add
// anyone anywhere; people with "Add people" can add non-superintendents at
// their own course. Also creates their Clerk account so they can sign in.
export async function addPersonToCourse(
  courseId: string,
  input: NewPerson,
): Promise<{ personId: string; note?: string }> {
  const fullName = input.fullName.trim();
  if (!fullName) throw new ManageError("Enter a name.");
  if (!COURSE_ROLES.includes(input.role)) throw new ManageError("Pick a role.");
  const phone = normalizePhone(input.phone);
  const email = normalizeEmail(input.email);
  if (!phone && !email)
    throw new ManageError("Enter a phone number or an email.");

  const db = await supabaseForUser();
  const admin = supabaseAdmin();

  const { data: allowed, error: permErr } = await db.rpc(
    "has_course_permission",
    { c: courseId, p: "add_people" },
  );
  if (permErr) throw permErr;
  if (!allowed)
    throw new ManageError(
      "You don't have permission to add people at this course.",
    );
  const me = await myPersonId(db);

  // The same person may already be in Spectre at another course. Only the
  // server can see across courses, so look them up with the admin client.
  const filters = [phone && `phone.eq.${phone}`, email && `email.eq.${email}`]
    .filter(Boolean)
    .join(",");
  const { data: existing, error: findErr } = await admin
    .from("people")
    .select("id, clerk_user_id, phone, email")
    .or(filters)
    .limit(2);
  if (findErr) throw findErr;
  if ((existing ?? []).length > 1) {
    throw new ManageError(
      "That phone number and email belong to two different people in Spectre.",
    );
  }

  let personId = existing?.[0]?.id as string | undefined;
  let clerkUserId = existing?.[0]?.clerk_user_id as string | null | undefined;

  if (!personId) {
    personId = crypto.randomUUID();
    const { error } = await db.from("people").insert({
      id: personId,
      full_name: fullName,
      phone,
      email,
      preferred_language: input.language || "en",
      created_by: me,
    });
    if (error) throw explainDbError(error);
  }

  const { error: memberErr } = await db.from("course_members").insert({
    course_id: courseId,
    person_id: personId,
    role: input.role,
    added_by: me,
  });
  if (memberErr) {
    // Already here, but an earlier try stopped before their sign-in account
    // was made: finish that instead of refusing.
    if (memberErr.code !== "23505") throw explainDbError(memberErr);
    if (clerkUserId) throw new ManageError("They're already at this course.");
  }

  let note: string | undefined;
  if (!clerkUserId) {
    const acct = await ensureClerkAccount(personId, fullName, phone, email);
    clerkUserId = acct.id;
    if (acct.phoneSkipped)
      note = `They'll sign in with their email: their phone number can't receive sign-in codes (${acct.phoneSkipped}).`;
    const { error } = await admin
      .from("people")
      .update({ clerk_user_id: clerkUserId })
      .eq("id", personId);
    if (error) throw error;
  }

  return { personId, note };
}

// Finds or creates the Clerk account for a Spectre person. Their phone and
// email are marked verified, since a Spectre staff member or superintendent
// vouched for them; sign-in still proves they hold the phone or inbox.
export async function ensureClerkUser(
  personId: string,
  fullName: string,
  phone: string | null,
  email: string | null,
) {
  return (await ensureClerkAccount(personId, fullName, phone, email)).id;
}

// As ensureClerkUser, and says when the phone couldn't be used for sign-in.
export async function ensureClerkAccount(
  personId: string,
  fullName: string,
  phone: string | null,
  email: string | null,
): Promise<{ id: string; phoneSkipped?: string }> {
  const clerk = await clerkClient();
  const found = await clerk.users.getUserList({
    ...(phone ? { phoneNumber: [phone] } : {}),
    ...(!phone && email ? { emailAddress: [email] } : {}),
    limit: 1,
  });
  if (found.data[0]) return { id: found.data[0].id };

  if (email) {
    const byEmail = await clerk.users.getUserList({
      emailAddress: [email],
      limit: 1,
    });
    if (byEmail.data[0]) return { id: byEmail.data[0].id };
  }

  const [firstName, ...rest] = fullName.split(/\s+/);
  const create = (withPhone: boolean) =>
    clerk.users.createUser({
      externalId: personId,
      firstName,
      lastName: rest.join(" ") || undefined,
      ...(withPhone && phone ? { phoneNumber: [phone] } : {}),
      ...(email ? { emailAddress: [email] } : {}),
      skipPasswordRequirement: true,
      skipLegalChecks: true,
    });
  try {
    return { id: (await create(true)).id };
  } catch (e) {
    const why = clerkMessage(e);
    console.error("Clerk createUser failed", why, e);
    // Sign-in by text isn't available for some countries. With an email
    // they can still sign in, by a code sent to their inbox.
    if (phone && email) {
      try {
        return { id: (await create(false)).id, phoneSkipped: why };
      } catch (e2) {
        throw new ManageError(
          `Their sign-in account couldn't be made: ${clerkMessage(e2)}`,
        );
      }
    }
    throw new ManageError(
      phone
        ? `Their sign-in account couldn't be made with that phone number (${why}). Add their email too and try again.`
        : `Their sign-in account couldn't be made: ${why}`,
    );
  }
}

// Clerk's own explanation, e.g. "phone number is not allowed for this country".
function clerkMessage(e: unknown): string {
  const errs = (e as { errors?: { longMessage?: string; message?: string }[] })
    ?.errors;
  return (
    errs?.[0]?.longMessage ||
    errs?.[0]?.message ||
    (e as Error)?.message ||
    "unknown error"
  );
}

// Deactivating keeps the person's history. If they have no active course
// left, their Clerk account is locked so they can't sign in.
export async function setMemberStatus(
  courseId: string,
  personId: string,
  active: boolean,
) {
  const db = await supabaseForUser();
  const me = await myPersonId(db);
  const { error } = await db
    .from("course_members")
    .update(
      active
        ? { status: "active", deactivated_by: null, deactivated_at: null }
        : {
            status: "deactivated",
            deactivated_by: me,
            deactivated_at: new Date().toISOString(),
          },
    )
    .eq("course_id", courseId)
    .eq("person_id", personId);
  if (error) throw explainDbError(error);

  const admin = supabaseAdmin();
  const { data: person } = await admin
    .from("people")
    .select("clerk_user_id")
    .eq("id", personId)
    .single();
  if (!person?.clerk_user_id) return;
  const { count } = await admin
    .from("course_members")
    .select("*", { count: "exact", head: true })
    .eq("person_id", personId)
    .neq("status", "deactivated");
  const clerk = await clerkClient();
  if (active) await clerk.users.unlockUser(person.clerk_user_id);
  else if ((count ?? 0) === 0) await clerk.users.lockUser(person.clerk_user_id);
}

export async function setExtraPermission(
  courseId: string,
  personId: string,
  permission: CoursePermission,
  granted: boolean,
) {
  if (!COURSE_PERMISSIONS.includes(permission))
    throw new ManageError("Unknown permission.");
  const db = await supabaseForUser();
  if (granted) {
    const me = await myPersonId(db);
    const { error } = await db
      .from("member_permissions")
      .upsert({
        course_id: courseId,
        person_id: personId,
        permission,
        granted_by: me,
      });
    if (error) throw explainDbError(error);
  } else {
    const { error } = await db
      .from("member_permissions")
      .delete()
      .eq("course_id", courseId)
      .eq("person_id", personId)
      .eq("permission", permission);
    if (error) throw explainDbError(error);
  }
}

// Keeps a person's Clerk sign-in details in step after their phone or email
// changes in Spectre: adds the new one (marked verified) and removes the old.
export async function syncClerkContact(
  clerkUserId: string,
  before: { phone: string | null; email: string | null },
  after: { phone: string | null; email: string | null },
) {
  const clerk = await clerkClient();
  const user = await clerk.users.getUser(clerkUserId);
  if (after.phone !== before.phone) {
    if (
      after.phone &&
      !user.phoneNumbers.some((p) => p.phoneNumber === after.phone)
    ) {
      await clerk.phoneNumbers.createPhoneNumber({
        userId: clerkUserId,
        phoneNumber: after.phone,
        verified: true,
        primary: true,
      });
    }
    for (const p of user.phoneNumbers)
      if (p.phoneNumber === before.phone)
        await clerk.phoneNumbers.deletePhoneNumber(p.id);
  }
  if (after.email !== before.email) {
    if (
      after.email &&
      !user.emailAddresses.some(
        (e) => e.emailAddress.toLowerCase() === after.email,
      )
    ) {
      await clerk.emailAddresses.createEmailAddress({
        userId: clerkUserId,
        emailAddress: after.email,
        verified: true,
        primary: true,
      });
    }
    for (const e of user.emailAddresses) {
      if (before.email && e.emailAddress.toLowerCase() === before.email)
        await clerk.emailAddresses.deleteEmailAddress(e.id);
    }
  }
}

export function explainDbError(err: { code?: string; message: string }) {
  if (err.code === "42501")
    return new ManageError("You don't have permission to do that.");
  if (err.code === "23505")
    return new ManageError(
      "Someone with that phone number or email is already in Spectre.",
    );
  if (err.code === "23514")
    return new ManageError("Check the phone number and email.");
  return new Error(err.message);
}
