import "server-only";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { deletePersonAccount, ManageError } from "@/lib/manage-people";
import { chatConfigured, deleteCourseChannels } from "@/lib/stream";

const BUCKET = "course-files";

export type CourseDeletionReach = {
  name: string;
  people: number;
  // People whose only course this is: their Spectre account and sign-in go too.
  accountsDeleted: string[];
  files: number;
};

type Member = { person_id: string };

// Who and what deleting a course takes with it, for the confirmation.
export async function courseDeletionReach(
  courseId: string,
): Promise<CourseDeletionReach | null> {
  const admin = supabaseAdmin();
  const [{ data: course }, { data: members }, { count: files }] =
    await Promise.all([
      admin.from("courses").select("name").eq("id", courseId).maybeSingle(),
      admin
        .from("course_members")
        .select("person_id")
        .eq("course_id", courseId),
      admin
        .from("course_files")
        .select("*", { count: "exact", head: true })
        .eq("course_id", courseId),
    ]);
  if (!course) return null;
  const orphans = await onlyHere(courseId, (members ?? []) as Member[]);
  return {
    name: course.name as string,
    people: members?.length ?? 0,
    accountsDeleted: orphans.map((o) => o.fullName),
    files: files ?? 0,
  };
}

// Members who aren't at any other course, Spectre staff or partner admins.
async function onlyHere(courseId: string, members: Member[]) {
  if (members.length === 0) return [];
  const ids = members.map((m) => m.person_id);
  const admin = supabaseAdmin();
  const [{ data: elsewhere }, { data: partners }, { data: people }] =
    await Promise.all([
      admin
        .from("course_members")
        .select("person_id")
        .in("person_id", ids)
        .neq("course_id", courseId),
      admin.from("partner_admins").select("person_id").in("person_id", ids),
      admin
        .from("people")
        .select("id, full_name, clerk_user_id, is_spectre_staff")
        .in("id", ids),
    ]);
  const keep = new Set([
    ...(elsewhere ?? []).map((r) => r.person_id as string),
    ...(partners ?? []).map((r) => r.person_id as string),
  ]);
  return (people ?? [])
    .filter((p) => !p.is_spectre_staff && !keep.has(p.id as string))
    .map((p) => ({
      id: p.id as string,
      fullName: p.full_name as string,
      clerkUserId: (p.clerk_user_id as string | null) ?? null,
    }));
}

// Every stored file under the course's folder (uploads, Deacon raw data).
async function courseStoragePaths(courseId: string): Promise<string[]> {
  const storage = supabaseAdmin().storage.from(BUCKET);
  const paths: string[] = [];
  const folders = [courseId];
  while (folders.length) {
    const dir = folders.pop()!;
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await storage.list(dir, { limit: 1000, offset });
      if (error) throw error;
      for (const e of data ?? []) {
        // Folders come back without an id.
        if (e.id) paths.push(`${dir}/${e.name}`);
        else folders.push(`${dir}/${e.name}`);
      }
      if ((data?.length ?? 0) < 1000) break;
    }
  }
  return paths;
}

// Deletes a course and everything at it. Spectre staff only: the database
// refuses anyone else. The course row's delete cascades to its members,
// permissions, files list, integrations, turf, layout, schedules, jobs, crew
// groups, days off and Deacon data. Then, best effort: stored files, chats on
// Stream, and the accounts of people who were only at this course.
// Returns warnings for any clean-up step that failed.
export async function deleteCourse(
  courseId: string,
  typedName: string,
): Promise<{ warnings: string[] }> {
  const db = await supabaseForUser();
  const { data: isStaff } = await db.rpc("is_spectre_staff");
  if (!isStaff)
    throw new ManageError("Only Spectre staff can delete a course.");

  const admin = supabaseAdmin();
  const { data: course } = await admin
    .from("courses")
    .select("name")
    .eq("id", courseId)
    .maybeSingle();
  if (!course) throw new ManageError("That course no longer exists.");
  if (
    typedName.trim().toLowerCase() !== String(course.name).trim().toLowerCase()
  )
    throw new ManageError("Type the course name exactly to confirm.");

  // Work out what goes before the rows that say so are gone.
  const { data: members } = await admin
    .from("course_members")
    .select("person_id")
    .eq("course_id", courseId);
  const orphans = await onlyHere(courseId, (members ?? []) as Member[]);
  let paths: string[] = [];
  const warnings: string[] = [];
  try {
    paths = await courseStoragePaths(courseId);
  } catch (e) {
    console.error("listing course files failed", e);
    warnings.push("Some stored files couldn't be found to delete.");
  }

  const { data: gone, error } = await db
    .from("courses")
    .delete()
    .eq("id", courseId)
    .select("id");
  if (error) throw new ManageError(error.message);
  if (!gone?.length)
    throw new ManageError("You don't have permission to delete this course.");

  for (let i = 0; i < paths.length; i += 500) {
    const { error: rmErr } = await admin.storage
      .from(BUCKET)
      .remove(paths.slice(i, i + 500));
    if (rmErr) {
      console.error("removing course files failed", rmErr);
      warnings.push("Some stored files couldn't be deleted.");
      break;
    }
  }

  if (chatConfigured()) {
    try {
      await deleteCourseChannels(courseId);
    } catch (e) {
      console.error("deleting course chats failed", e);
      warnings.push("The course's chats couldn't be deleted from Stream.");
    }
  }

  for (const p of orphans) {
    const failed = await deletePersonAccount(p.id, p.clerkUserId);
    if (failed?.kind === "clerk")
      warnings.push(
        `${p.fullName}'s sign-in couldn't be deleted (${failed.why}), so it was locked.`,
      );
    else if (failed)
      warnings.push(`${p.fullName}'s Spectre record couldn't be deleted.`);
  }

  return { warnings };
}
