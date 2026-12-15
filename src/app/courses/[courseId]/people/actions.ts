"use server";

import { revalidatePath } from "next/cache";
import {
  addPersonToCourse,
  ManageError,
  removePersonFromCourse,
  setExtraPermission,
  setMemberStatus,
  updatePersonField,
  type PersonField,
} from "@/lib/manage-people";
import { LANGUAGES } from "@/lib/i18n";
import type { CoursePermission, CourseRole } from "@/lib/access";
import { syncCourseChatQuietly } from "@/lib/stream";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import {
  cleanTemplate,
  hoursOn,
  workDays,
  type WeekTemplate,
} from "@/lib/crew";

export type FormState = { ok?: string; error?: string };

function friendly(e: unknown): FormState {
  if (e instanceof ManageError) return { error: e.message };
  console.error(e);
  return { error: "Something went wrong. Try again." };
}

export async function addPersonAction(
  courseId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    const name = String(form.get("fullName") ?? "");
    const { note } = await addPersonToCourse(courseId, {
      fullName: name,
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      language: String(form.get("language") ?? "en"),
      role: String(form.get("role") ?? "crew") as CourseRole,
    });
    await syncCourseChatQuietly(courseId);
    revalidatePath(`/courses/${courseId}/people`);
    revalidatePath(`/courses/${courseId}`);
    return {
      ok: note
        ? `${name.trim()} was added. ${note}`
        : `${name.trim()} was added. They can sign in now with their phone or email.`,
    };
  } catch (e) {
    return friendly(e);
  }
}

export async function setStatusAction(
  courseId: string,
  personId: string,
  active: boolean,
) {
  await setMemberStatus(courseId, personId, active);
  await syncCourseChatQuietly(courseId);
  revalidatePath(`/courses/${courseId}/people`);
  revalidatePath(`/courses/${courseId}`);
  revalidatePath(`/courses/${courseId}/people/${personId}`);
}

// One detail changed in place on the person's page.
export async function updatePersonFieldAction(
  courseId: string,
  personId: string,
  field: PersonField,
  value: string,
): Promise<{ error?: string; warning?: string }> {
  try {
    const { warning } = await updatePersonField(
      courseId,
      personId,
      field,
      value,
      LANGUAGES.map((l) => l.code),
    );
    // Name, language and role all show up in chat.
    await syncCourseChatQuietly(courseId);
    revalidatePath(`/courses/${courseId}/people`);
    revalidatePath(`/courses/${courseId}`);
    revalidatePath(`/courses/${courseId}/people/${personId}`);
    return { warning };
  } catch (e) {
    return friendly(e);
  }
}

export async function removePersonAction(
  courseId: string,
  personId: string,
): Promise<{ error?: string; warning?: string; deletedAccount?: boolean }> {
  try {
    const r = await removePersonFromCourse(courseId, personId);
    await syncCourseChatQuietly(courseId);
    revalidatePath(`/courses/${courseId}/people`);
    revalidatePath(`/courses/${courseId}`);
    revalidatePath(`/courses/${courseId}/schedules`);
    return r;
  } catch (e) {
    return friendly(e);
  }
}

export async function setPermissionAction(
  courseId: string,
  personId: string,
  permission: CoursePermission,
  granted: boolean,
) {
  await setExtraPermission(courseId, personId, permission, granted);
  await syncCourseChatQuietly(courseId);
  revalidatePath(`/courses/${courseId}/people`);
  revalidatePath(`/courses/${courseId}`);
  revalidatePath(`/courses/${courseId}/people/${personId}`);
}

// ---- Crew details: weekly template, skills, crew groups ----

// The superintendent, assistants, anyone who can add people or build the
// schedule, and Spectre staff.
async function canManageCrew(courseId: string) {
  const db = await supabaseForUser();
  const [{ data: a }, { data: b }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "add_people" }),
    db.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
  ]);
  if (!a && !b)
    throw new Error("You can't change crew details at this course.");
}

const refresh = (courseId: string, personId?: string) => {
  revalidatePath(`/courses/${courseId}/people`);
  revalidatePath(`/courses/${courseId}`);
  if (personId) revalidatePath(`/courses/${courseId}/people/${personId}`);
  revalidatePath(`/courses/${courseId}/schedules`);
};

export async function saveWeekTemplateAction(
  courseId: string,
  personId: string,
  raw: WeekTemplate,
) {
  await canManageCrew(courseId);
  const t = cleanTemplate(raw);
  const days = workDays(t);
  const first = days.length ? t[String(days[0])]!.start : "06:00";
  const avg = days.length
    ? days.reduce((s, d) => s + hoursOn(t, d), 0) / days.length
    : 8;
  const { error } = await supabaseAdmin()
    .from("course_members")
    .update({
      week_template: t,
      work_days: days,
      start_time: first,
      hours_per_day: Math.round(avg * 100) / 100,
    })
    .eq("course_id", courseId)
    .eq("person_id", personId);
  if (error) throw new Error(error.message);
  refresh(courseId, personId);
}

export async function setSkillsAction(
  courseId: string,
  personId: string,
  skills: string[],
) {
  await canManageCrew(courseId);
  const clean = [
    ...new Set(
      skills.map((s) => String(s).trim().slice(0, 60)).filter(Boolean),
    ),
  ].slice(0, 40);
  const { error } = await supabaseAdmin()
    .from("course_members")
    .update({ skills: clean })
    .eq("course_id", courseId)
    .eq("person_id", personId);
  if (error) throw new Error(error.message);
  refresh(courseId, personId);
}

export async function createGroupAction(
  courseId: string,
  name: string,
): Promise<string> {
  await canManageCrew(courseId);
  const n = String(name ?? "")
    .trim()
    .slice(0, 40);
  if (!n) throw new Error("Give the group a name.");
  const db = supabaseAdmin();
  const { data: last } = await db
    .from("crew_groups")
    .select("sort")
    .eq("course_id", courseId)
    .order("sort", { ascending: false })
    .limit(1);
  const { data, error } = await db
    .from("crew_groups")
    .insert({ course_id: courseId, name: n, sort: (last?.[0]?.sort ?? -1) + 1 })
    .select("id")
    .single();
  if (error)
    throw new Error(
      error.code === "23505"
        ? "There's already a group with that name."
        : error.message,
    );
  refresh(courseId);
  return data.id as string;
}

export async function renameGroupAction(
  courseId: string,
  groupId: string,
  name: string,
) {
  await canManageCrew(courseId);
  const n = String(name ?? "")
    .trim()
    .slice(0, 40);
  if (!n) throw new Error("Give the group a name.");
  const { error } = await supabaseAdmin()
    .from("crew_groups")
    .update({ name: n })
    .eq("id", groupId)
    .eq("course_id", courseId);
  if (error)
    throw new Error(
      error.code === "23505"
        ? "There's already a group with that name."
        : error.message,
    );
  refresh(courseId);
}

export async function deleteGroupAction(courseId: string, groupId: string) {
  await canManageCrew(courseId);
  await supabaseAdmin()
    .from("crew_groups")
    .delete()
    .eq("id", groupId)
    .eq("course_id", courseId);
  refresh(courseId);
}

export async function setGroupMemberAction(
  courseId: string,
  groupId: string,
  personId: string,
  on: boolean,
) {
  await canManageCrew(courseId);
  const db = supabaseAdmin();
  const { data: g } = await db
    .from("crew_groups")
    .select("id")
    .eq("id", groupId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!g) throw new Error("That group wasn't found.");
  const { error } = on
    ? await db
        .from("crew_group_members")
        .upsert({ group_id: groupId, course_id: courseId, person_id: personId })
    : await db
        .from("crew_group_members")
        .delete()
        .eq("group_id", groupId)
        .eq("person_id", personId);
  if (error) throw new Error(error.message);
  refresh(courseId, personId);
}
