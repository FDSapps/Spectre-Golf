"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { addPersonToCourse, ManageError } from "@/lib/manage-people";

export type CourseFormState = { error?: string };

// Spectre staff only (enforced by the database): creates a course and adds
// its first superintendent, then opens the course's people page.
export async function createCourseAction(_prev: CourseFormState, form: FormData): Promise<CourseFormState> {
  const name = String(form.get("courseName") ?? "").trim();
  if (!name) return { error: "Enter the course name." };
  const holes = Number(form.get("holes") || 0) || null;
  const db = await supabaseForUser();
  const { data: me } = await db.rpc("current_person_id");
  const courseId = crypto.randomUUID();
  const { error } = await db.from("courses").insert({
    id: courseId,
    name,
    country: String(form.get("country") ?? "").trim() || null,
    timezone: String(form.get("timezone") ?? "").trim() || "UTC",
    holes,
    created_by: me,
  });
  if (error) return { error: error.code === "42501" ? "Only Spectre staff can create courses." : error.message };

  try {
    await addPersonToCourse(courseId, {
      fullName: String(form.get("fullName") ?? ""),
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      language: String(form.get("language") ?? "en"),
      role: "superintendent",
    });
  } catch (e) {
    revalidatePath("/admin");
    const msg = e instanceof ManageError ? e.message : "Something went wrong.";
    return { error: `The course was created, but the superintendent wasn't added: ${msg} Add them from the course's people page.` };
  }
  revalidatePath("/admin");
  redirect(`/courses/${courseId}/people`);
}
