"use server";

import { revalidatePath } from "next/cache";
import { addPersonToCourse, ManageError, setExtraPermission, setMemberStatus } from "@/lib/manage-people";
import type { CoursePermission, CourseRole } from "@/lib/access";
import { syncCourseChatQuietly } from "@/lib/stream";

export type FormState = { ok?: string; error?: string };

function friendly(e: unknown): FormState {
  if (e instanceof ManageError) return { error: e.message };
  console.error(e);
  return { error: "Something went wrong. Try again." };
}

export async function addPersonAction(courseId: string, _prev: FormState, form: FormData): Promise<FormState> {
  try {
    const name = String(form.get("fullName") ?? "");
    await addPersonToCourse(courseId, {
      fullName: name,
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      language: String(form.get("language") ?? "en"),
      role: String(form.get("role") ?? "crew") as CourseRole,
    });
    await syncCourseChatQuietly(courseId);
    revalidatePath(`/courses/${courseId}/people`);
    return { ok: `${name.trim()} was added. They can sign in now with their phone or email.` };
  } catch (e) {
    return friendly(e);
  }
}

export async function setStatusAction(courseId: string, personId: string, active: boolean) {
  await setMemberStatus(courseId, personId, active);
  await syncCourseChatQuietly(courseId);
  revalidatePath(`/courses/${courseId}/people`);
}

export async function setPermissionAction(courseId: string, personId: string, permission: CoursePermission, granted: boolean) {
  await setExtraPermission(courseId, personId, permission, granted);
  await syncCourseChatQuietly(courseId);
  revalidatePath(`/courses/${courseId}/people`);
}
