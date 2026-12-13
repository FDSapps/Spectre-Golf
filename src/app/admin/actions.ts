"use server";

import { revalidatePath } from "next/cache";
import { clerkClient } from "@clerk/nextjs/server";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  ensureClerkUser,
  explainDbError,
  ManageError,
  normalizeEmail,
  normalizePhone,
  syncClerkContact,
} from "@/lib/manage-people";
import { readProfile, saveProfile } from "@/lib/staff";

export type StaffFormState = { error?: string; ok?: string };

function readPerson(form: FormData) {
  const fullName = String(form.get("fullName") ?? "").trim();
  if (!fullName) throw new ManageError("Enter a name.");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const email = normalizeEmail(String(form.get("email") ?? ""));
  if (!phone && !email) throw new ManageError("Enter a phone number or an email.");
  return { fullName, phone, email, language: String(form.get("language") ?? "en") || "en" };
}

async function requireStaff() {
  const db = await supabaseForUser();
  const [{ data: isStaff }, { data: me }] = await Promise.all([db.rpc("is_spectre_staff"), db.rpc("current_person_id")]);
  if (!isStaff) throw new ManageError("Only Spectre staff can manage Spectre staff.");
  return { db, me: me as string };
}

function failure(e: unknown): StaffFormState {
  return { error: e instanceof ManageError ? e.message : "Something went wrong. Try again." };
}

// Makes someone Spectre staff. If they're already in Spectre (at a course),
// their existing record is promoted; otherwise they're created. Either way
// they get a sign-in account.
export async function addStaffAction(_prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const { db, me } = await requireStaff();
    const p = readPerson(form);
    const profile = readProfile(form);
    const admin = supabaseAdmin();
    const filters = [p.phone && `phone.eq.${p.phone}`, p.email && `email.eq.${p.email}`].filter(Boolean).join(",");
    const { data: existing, error: findErr } = await admin.from("people").select("id, clerk_user_id").or(filters).limit(2);
    if (findErr) throw findErr;
    if ((existing ?? []).length > 1) throw new ManageError("That phone number and email belong to two different people in Spectre.");

    let personId = existing?.[0]?.id as string | undefined;
    let clerkUserId = existing?.[0]?.clerk_user_id as string | null | undefined;
    if (personId) {
      const { error } = await db.from("people").update({ is_spectre_staff: true }).eq("id", personId);
      if (error) throw explainDbError(error);
    } else {
      personId = crypto.randomUUID();
      const { error } = await db.from("people").insert({
        id: personId,
        full_name: p.fullName,
        phone: p.phone,
        email: p.email,
        preferred_language: p.language,
        is_spectre_staff: true,
        created_by: me,
      });
      if (error) throw explainDbError(error);
    }

    if (!clerkUserId) {
      clerkUserId = await ensureClerkUser(personId, p.fullName, p.phone, p.email);
      const { error } = await admin.from("people").update({ clerk_user_id: clerkUserId }).eq("id", personId);
      if (error) throw error;
    }
    await (await clerkClient()).users.unlockUser(clerkUserId);
    const added = existing?.length ? `${p.fullName} was already in Spectre and is now staff.` : `Added ${p.fullName}.`;
    try {
      await saveProfile(personId, me, profile);
    } catch (e) {
      revalidatePath("/admin");
      return { ok: added, error: `Their details weren't saved: ${e instanceof ManageError ? e.message : "something went wrong."}` };
    }
    revalidatePath("/admin");
    return { ok: added };
  } catch (e) {
    return failure(e);
  }
}

export async function updateStaffAction(personId: string, _prev: StaffFormState, form: FormData): Promise<StaffFormState> {
  try {
    const { db, me } = await requireStaff();
    const p = readPerson(form);
    const profile = readProfile(form);
    const { data: before, error: readErr } = await db
      .from("people")
      .select("phone, email, clerk_user_id")
      .eq("id", personId)
      .single();
    if (readErr) throw readErr;
    const { error } = await db
      .from("people")
      .update({ full_name: p.fullName, phone: p.phone, email: p.email, preferred_language: p.language })
      .eq("id", personId);
    if (error) throw explainDbError(error);
    if (before.clerk_user_id) {
      await syncClerkContact(before.clerk_user_id, before, { phone: p.phone, email: p.email });
    }
    await saveProfile(personId, me, profile);
    revalidatePath("/admin");
    return { ok: "Saved." };
  } catch (e) {
    return failure(e);
  }
}

// Takes away Spectre staff status. Their course memberships (if any) stay.
// With no active course left, their sign-in is locked.
export async function removeStaffAction(personId: string): Promise<void> {
  const { db, me } = await requireStaff();
  if (personId === me) throw new ManageError("You can't remove yourself from Spectre staff.");
  const { error } = await db.from("people").update({ is_spectre_staff: false }).eq("id", personId);
  if (error) throw explainDbError(error);

  const admin = supabaseAdmin();
  const [{ data: person }, { count }] = await Promise.all([
    admin.from("people").select("clerk_user_id").eq("id", personId).single(),
    admin.from("course_members").select("*", { count: "exact", head: true }).eq("person_id", personId).neq("status", "deactivated"),
  ]);
  if (person?.clerk_user_id && (count ?? 0) === 0) await (await clerkClient()).users.lockUser(person.clerk_user_id);
  revalidatePath("/admin");
}
