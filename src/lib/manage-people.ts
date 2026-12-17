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
  return rawClerkMessage(e).replace(/[.\s]+$/, "");
}
function rawClerkMessage(e: unknown): string {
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

// ---- Editing and removing people from their page ----

export type PersonField = "name" | "phone" | "email" | "language" | "role";

type PersonRow = {
  full_name: string;
  phone: string | null;
  email: string | null;
  preferred_language: string;
  clerk_user_id: string | null;
};

// Changes one detail of a person. Name, phone, email and language belong to
// the person (the same at every course); role belongs to their place at this
// course. Phone and email are also how they sign in, so their Clerk account
// is changed first: if Clerk refuses, nothing is saved and its reason is
// shown, unless they can still sign in another way (then it's a warning).
export async function updatePersonField(
  courseId: string,
  personId: string,
  field: PersonField,
  raw: string,
  languages: readonly string[],
): Promise<{ warning?: string }> {
  const db = await supabaseForUser();
  const admin = supabaseAdmin();

  if (field === "role") {
    const role = raw as CourseRole;
    if (!COURSE_ROLES.includes(role)) throw new ManageError("Pick a role.");
    const [{ data: isStaff }, me] = await Promise.all([
      db.rpc("is_spectre_staff"),
      myPersonId(db),
    ]);
    if (me === personId && !isStaff)
      throw new ManageError("You can't change your own role.");
    if (role === "superintendent" && !isStaff)
      throw new ManageError("Only Spectre staff can make someone a superintendent.");
    const { data, error } = await db
      .from("course_members")
      .update({ role })
      .eq("course_id", courseId)
      .eq("person_id", personId)
      .select("person_id");
    if (error) throw explainDbError(error);
    if (!data?.length)
      throw new ManageError("You don't have permission to change their role.");
    return {};
  }

  const { data: allowed, error: permErr } = await db.rpc("can_edit_person", {
    target: personId,
  });
  if (permErr) throw permErr;
  if (!allowed)
    throw new ManageError(
      "You can't change this person's details. They may also work at a course you don't manage; ask Spectre staff.",
    );
  const { data: before, error: readErr } = await admin
    .from("people")
    .select("full_name, phone, email, preferred_language, clerk_user_id")
    .eq("id", personId)
    .single<PersonRow>();
  if (readErr) throw readErr;

  let patch: Partial<PersonRow>;
  let warning: string | undefined;
  if (field === "name") {
    const name = raw.trim().replace(/\s+/g, " ").slice(0, 120);
    if (!name) throw new ManageError("Enter a name.");
    if (name === before.full_name) return {};
    patch = { full_name: name };
  } else if (field === "language") {
    if (!languages.includes(raw)) throw new ManageError("Pick a language.");
    if (raw === before.preferred_language) return {};
    patch = { preferred_language: raw };
  } else {
    const value = field === "phone" ? normalizePhone(raw) : normalizeEmail(raw);
    if (value === before[field]) return {};
    const other = field === "phone" ? before.email : before.phone;
    if (!value && !other)
      throw new ManageError(
        "They need a phone number or an email to sign in. Add the other one first.",
      );
    if (value) {
      const { data: taken } = await admin
        .from("people")
        .select("full_name")
        .eq(field, value)
        .neq("id", personId)
        .limit(1);
      if (taken?.length)
        throw new ManageError(
          `${taken[0].full_name} already uses that ${field === "phone" ? "phone number" : "email"} in Spectre.`,
        );
    }
    if (before.clerk_user_id)
      warning = await changeSignIn(before.clerk_user_id, field, before[field], value);
    patch = { [field]: value };
  }

  const { data, error } = await db
    .from("people")
    .update(patch)
    .eq("id", personId)
    .select("id");
  if (error) throw explainDbError(error);
  if (!data?.length)
    throw new ManageError("You don't have permission to change their details.");

  if (field === "name" && before.clerk_user_id) {
    const [firstName, ...rest] = patch.full_name!.split(" ");
    try {
      const clerk = await clerkClient();
      await clerk.users.updateUser(before.clerk_user_id, {
        firstName,
        lastName: rest.join(" "),
      });
    } catch (e) {
      console.error("Clerk name update failed", clerkMessage(e));
    }
  }
  return { warning };
}

// Puts a new phone or email on someone's Clerk account (marked verified, as
// when they were added) and takes the old one off, so the old number or inbox
// can no longer sign in as them.
async function changeSignIn(
  clerkUserId: string,
  field: "phone" | "email",
  oldValue: string | null,
  newValue: string | null,
): Promise<string | undefined> {
  const clerk = await clerkClient();
  const user = await clerk.users.getUser(clerkUserId);
  const phones = user.phoneNumbers.map((p) => ({ id: p.id, v: p.phoneNumber }));
  const emails = user.emailAddresses.map((e) => ({
    id: e.id,
    v: e.emailAddress.toLowerCase(),
  }));
  const mine = field === "phone" ? phones : emails;
  const others = field === "phone" ? emails : phones;
  const label = field === "phone" ? "phone number" : "email";

  let warning: string | undefined;
  let added = mine.some((x) => x.v === newValue);
  if (newValue && !added) {
    try {
      if (field === "phone")
        await clerk.phoneNumbers.createPhoneNumber({
          userId: clerkUserId,
          phoneNumber: newValue,
          verified: true,
          primary: true,
        });
      else
        await clerk.emailAddresses.createEmailAddress({
          userId: clerkUserId,
          emailAddress: newValue,
          verified: true,
          primary: true,
        });
      added = true;
    } catch (e) {
      const why = clerkMessage(e);
      console.error(`Clerk ${field} change failed`, why, e);
      if (!others.length)
        throw new ManageError(
          `Not saved: the sign-in service refused that ${label} (${why}).`,
        );
      warning = `Saved, but they can't sign in with this ${label} (${why}). They'll sign in with their ${field === "phone" ? "email" : "phone"}.`;
    }
  }

  if (!newValue && !others.length)
    throw new ManageError(
      `Not saved: this ${label} is their only way to sign in.`,
    );

  // Take the old one off, so it can no longer sign in as them.
  for (const x of mine) {
    if (!oldValue || x.v !== oldValue || x.v === newValue) continue;
    try {
      if (field === "phone") await clerk.phoneNumbers.deletePhoneNumber(x.id);
      else await clerk.emailAddresses.deleteEmailAddress(x.id);
    } catch (e) {
      const why = clerkMessage(e);
      console.error(`Clerk old ${field} removal failed`, why, e);
      warning = `Saved, but their old ${label} could still sign in (${why}).`;
    }
  }
  return warning;
}

// What removing someone from a course will do: if this is their only course
// (and they aren't Spectre staff or a partner admin), their whole Spectre
// account and sign-in go too.
export async function removalReach(courseId: string, personId: string) {
  const admin = supabaseAdmin();
  const [{ count: elsewhere }, { data: person }, { count: partner }] =
    await Promise.all([
      admin
        .from("course_members")
        .select("*", { count: "exact", head: true })
        .eq("person_id", personId)
        .neq("course_id", courseId),
      admin
        .from("people")
        .select("is_spectre_staff, clerk_user_id")
        .eq("id", personId)
        .single(),
      admin
        .from("partner_admins")
        .select("*", { count: "exact", head: true })
        .eq("person_id", personId),
    ]);
  return {
    otherCourses: elsewhere ?? 0,
    deletesAccount:
      !elsewhere && !person?.is_spectre_staff && !partner,
    clerkUserId: (person?.clerk_user_id as string | null) ?? null,
  };
}

// Removes someone from a course: their membership, extra permissions, crew
// groups, booked days off and open run sheet lines there. Logged hours stay
// with the course. If they're left with no course at all, their person record
// and Clerk account are deleted (that takes their logged hours with it).
// Deactivating is the way to keep someone's history.
export async function removePersonFromCourse(
  courseId: string,
  personId: string,
): Promise<{ deletedAccount: boolean; warning?: string }> {
  const db = await supabaseForUser();
  const me = await myPersonId(db);
  if (me === personId)
    throw new ManageError("You can't remove yourself from a course.");
  const reach = await removalReach(courseId, personId);

  const { data, error } = await db
    .from("course_members")
    .delete()
    .eq("course_id", courseId)
    .eq("person_id", personId)
    .select("person_id");
  if (error) throw explainDbError(error);
  if (!data?.length)
    throw new ManageError("You don't have permission to remove this person.");

  const admin = supabaseAdmin();
  await Promise.all([
    admin
      .from("crew_group_members")
      .delete()
      .eq("course_id", courseId)
      .eq("person_id", personId),
    admin
      .from("time_off")
      .delete()
      .eq("course_id", courseId)
      .eq("person_id", personId),
    admin
      .from("job_assignments")
      .delete()
      .eq("course_id", courseId)
      .eq("person_id", personId)
      .eq("status", "open")
      .is("hours", null),
  ]);

  if (!reach.deletesAccount) {
    // Still somewhere else: just make sure a fully deactivated person stays locked.
    if (reach.clerkUserId) {
      const { count } = await admin
        .from("course_members")
        .select("*", { count: "exact", head: true })
        .eq("person_id", personId)
        .neq("status", "deactivated");
      if (!count) {
        try {
          await (await clerkClient()).users.lockUser(reach.clerkUserId);
        } catch {}
      }
    }
    return { deletedAccount: false };
  }

  const failed = await deletePersonAccount(personId, reach.clerkUserId);
  if (failed?.kind === "clerk")
    return {
      deletedAccount: false,
      warning: `They're off this course, but their sign-in account couldn't be deleted (${failed.why}), so it was locked instead.`,
    };
  if (failed?.kind === "record")
    return {
      deletedAccount: false,
      warning: "They're off this course, but their Spectre record couldn't be deleted.",
    };
  return { deletedAccount: true };
}

// Deletes someone's Clerk sign-in and Spectre person record. If Clerk refuses,
// the sign-in is locked and the record kept so it can be found again.
// Returns what failed, or null.
export async function deletePersonAccount(
  personId: string,
  clerkUserId: string | null,
): Promise<{ kind: "clerk" | "record"; why?: string } | null> {
  if (clerkUserId) {
    try {
      await (await clerkClient()).users.deleteUser(clerkUserId);
    } catch (e) {
      const status = (e as { status?: number })?.status;
      if (status !== 404) {
        const why = clerkMessage(e);
        console.error("Clerk deleteUser failed", why, e);
        try {
          await (await clerkClient()).users.lockUser(clerkUserId);
        } catch {}
        return { kind: "clerk", why };
      }
    }
  }
  const { error } = await supabaseAdmin().from("people").delete().eq("id", personId);
  if (error) {
    console.error("person delete failed", error);
    return { kind: "record" };
  }
  return null;
}
