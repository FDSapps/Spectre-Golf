"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { addPersonToCourse, ManageError } from "@/lib/manage-people";
import { isValidTimeZone } from "@/lib/timezones";
import { deleteCourse } from "@/lib/delete-course";

export type FormState = { error?: string; ok?: string };

function courseFields(form: FormData) {
  const name = String(form.get("courseName") ?? "").trim();
  const timezone = String(form.get("timezone") ?? "").trim() || "UTC";
  const holesRaw = String(form.get("holes") ?? "").trim();
  const holes = holesRaw ? Number(holesRaw) : null;
  if (!name) return { error: "Enter the course name." };
  if (!isValidTimeZone(timezone))
    return { error: "Pick a time zone from the list." };
  if (holes !== null && (!Number.isInteger(holes) || holes < 1))
    return { error: "Holes must be a whole number." };
  // Season: "Open all year" ticked, or the months ticked (null = all year).
  const months = form
    .getAll("month")
    .map(Number)
    .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12);
  const yearRound =
    form.get("yearRound") === "on" || form.get("seasonShown") !== "1";
  if (!yearRound && months.length === 0)
    return {
      error: "Pick the months the course is open, or tick Open all year.",
    };
  // Map location: "26.1420, -81.7948" as Google Maps copies it.
  const locRaw = String(form.get("location") ?? "").trim();
  let latitude: number | null = null;
  let longitude: number | null = null;
  if (locRaw) {
    const m = /^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/.exec(locRaw);
    if (!m || Math.abs(Number(m[1])) > 90 || Math.abs(Number(m[2])) > 180)
      return {
        error:
          "Map location should look like 26.1420, -81.7948 (latitude, longitude).",
      };
    latitude = Number(m[1]);
    longitude = Number(m[2]);
  }
  const open_months =
    yearRound || months.length === 12
      ? null
      : [...new Set(months)].sort((a, b) => a - b);
  // Address and public/private are only on the course page's editor.
  const extra: Record<string, unknown> = {};
  if (form.get("addressShown") === "1") {
    extra.address =
      String(form.get("address") ?? "")
        .trim()
        .slice(0, 300) || null;
    extra.access = form.get("access") === "private" ? "private" : "public";
  }
  return {
    values: {
      name,
      country: String(form.get("country") ?? "").trim() || null,
      timezone,
      holes,
      open_months,
      latitude,
      longitude,
      ...extra,
    },
  };
}

// Clients are ownership groups (one or more courses). Spectre staff only,
// enforced by the database.
export async function createClientAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const name = String(form.get("clientName") ?? "").trim();
  if (!name) return { error: "Enter the client's name." };
  const db = await supabaseForUser();
  const { error } = await db.from("organizations").insert({ name });
  if (error)
    return {
      error:
        error.code === "42501"
          ? "Only Spectre staff can add clients."
          : error.message,
    };
  revalidatePath("/clients");
  return { ok: `Added ${name}.` };
}

export async function renameClientAction(
  clientId: string,
  form: FormData,
): Promise<void> {
  const name = String(form.get("clientName") ?? "").trim();
  if (!name) return;
  const db = await supabaseForUser();
  const { error } = await db
    .from("organizations")
    .update({ name })
    .eq("id", clientId);
  if (error) throw new Error(error.message);
  revalidatePath("/clients");
}

// Creates a course (optionally under a client) and adds its first
// superintendent, then opens the course's people page.
export async function createCourseAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = courseFields(form);
  if ("error" in parsed) return { error: parsed.error };
  const db = await supabaseForUser();
  const { data: me } = await db.rpc("current_person_id");
  const courseId = crypto.randomUUID();
  const { error } = await db.from("courses").insert({
    id: courseId,
    ...parsed.values,
    organization_id: String(form.get("clientId") ?? "") || null,
    created_by: me,
  });
  if (error)
    return {
      error:
        error.code === "42501"
          ? "Only Spectre staff can create courses."
          : error.message,
    };

  try {
    await addPersonToCourse(courseId, {
      fullName: String(form.get("fullName") ?? ""),
      phone: String(form.get("phone") ?? ""),
      email: String(form.get("email") ?? ""),
      language: String(form.get("language") ?? "en"),
      role: "superintendent",
    });
  } catch (e) {
    revalidatePath("/clients");
    const msg = e instanceof ManageError ? e.message : "Something went wrong.";
    return {
      error: `The course was created, but the superintendent wasn't added: ${msg} Add them from the course's People page.`,
    };
  }
  revalidatePath("/clients");
  redirect(`/courses/${courseId}/people`);
}

// Course settings. Spectre staff, or anyone with "Edit course settings" at the
// course (the database decides). Only staff can move a course between clients.
export async function updateCourseAction(
  courseId: string,
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const parsed = courseFields(form);
  if ("error" in parsed) return { error: parsed.error };
  const db = await supabaseForUser();
  const { data: isStaff } = await db.rpc("is_spectre_staff");
  const update: Record<string, unknown> = { ...parsed.values };
  if (isStaff)
    update.organization_id = String(form.get("clientId") ?? "") || null;
  const { data, error } = await db
    .from("courses")
    .update(update)
    .eq("id", courseId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length)
    return { error: "You don't have permission to edit this course." };
  revalidatePath(`/courses/${courseId}`, "layout");
  revalidatePath("/clients");
  return { ok: "Saved." };
}

// Deletes a course and everything at it. Spectre staff only, and only after
// the course's name is typed back.
export async function deleteCourseAction(
  courseId: string,
  typedName: string,
): Promise<{ error?: string; warnings?: string[] }> {
  try {
    const { warnings } = await deleteCourse(courseId, typedName);
    revalidatePath("/", "layout");
    return { warnings };
  } catch (e) {
    if (e instanceof ManageError) return { error: e.message };
    console.error("course delete failed", e);
    return { error: "Something went wrong. Try again." };
  }
}
