"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { findSource } from "@/lib/data-sources";

const BUCKET = "course-files";
const MAX = 50 * 1024 * 1024;

async function canManage(courseId: string) {
  const db = await supabaseForUser();
  const [{ data: ok }, { data: me }] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "manage_course" }),
    db.rpc("current_person_id"),
  ]);
  return ok ? (me as string | null) : null;
}

// Step 1 of an upload: check the person may add files here, note the file,
// and hand back a one-time link the browser uploads straight to.
export async function startUploadAction(
  courseId: string,
  source: string,
  file: { name: string; size: number; type: string },
): Promise<{ id: string; path: string; token: string } | { error: string }> {
  if (!findSource(source)) return { error: "Unknown source." };
  if (file.size > MAX) return { error: `${file.name} is larger than 50 MB.` };
  const me = await canManage(courseId);
  if (!me) return { error: "Only the superintendent or Spectre staff can add files here." };

  const id = crypto.randomUUID();
  const safe = file.name.replace(/[^\w.\- ]+/g, "_").slice(-120);
  const path = `${courseId}/${source}/${id}/${safe}`;
  const admin = supabaseAdmin();
  const { error } = await admin.from("course_files").insert({
    id,
    course_id: courseId,
    source,
    file_name: file.name,
    path,
    size_bytes: file.size,
    content_type: file.type || null,
    uploaded_by: me,
  });
  if (error) return { error: error.message };
  const { data, error: urlErr } = await admin.storage.from(BUCKET).createSignedUploadUrl(path);
  if (urlErr || !data) return { error: urlErr?.message ?? "Couldn't start the upload." };
  return { id, path, token: data.token };
}

// Step 2: the browser finished uploading.
export async function finishUploadAction(courseId: string, id: string, ok: boolean): Promise<void> {
  if (!(await canManage(courseId))) return;
  const admin = supabaseAdmin();
  if (ok) await admin.from("course_files").update({ status: "received" }).eq("id", id).eq("course_id", courseId);
  else await admin.from("course_files").delete().eq("id", id).eq("course_id", courseId).eq("status", "uploading");
  revalidatePath(`/courses/${courseId}/data`);
}

export async function removeFileAction(courseId: string, id: string): Promise<void> {
  if (!(await canManage(courseId))) return;
  const admin = supabaseAdmin();
  const { data: row } = await admin.from("course_files").select("path").eq("id", id).eq("course_id", courseId).maybeSingle();
  if (!row) return;
  await admin.storage.from(BUCKET).remove([row.path]);
  await admin.from("course_files").delete().eq("id", id);
  revalidatePath(`/courses/${courseId}/data`);
}
