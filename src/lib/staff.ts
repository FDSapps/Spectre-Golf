import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { ManageError } from "@/lib/manage-people";
import type { CourseRole } from "@/lib/access";

const BUCKET = "staff-photos";
export const PROFILE_SETUP_MESSAGE =
  "Staff details aren't switched on yet. Run supabase/migrations/20261213100000_staff_profiles.sql in the Supabase SQL editor, then try again.";

export type StaffProfile = {
  jobTitle: string | null;
  startedOn: string | null;
  location: string | null;
  skills: string[];
  bio: string | null;
  photoUrl: string | null;
};

export type StaffMember = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  language: string;
  createdAt: string;
  addedBy: string | null;
  signedIn: boolean;
  lastSignInAt: number | null;
  profile: StaffProfile;
  memberships: { courseId: string; courseName: string; role: CourseRole }[];
};

const EMPTY: StaffProfile = { jobTitle: null, startedOn: null, location: null, skills: [], bio: null, photoUrl: null };

// Everyone on Spectre staff, with their profile, courses they belong to and
// when they last signed in. `profilesReady` is false until the staff
// profiles table exists.
export async function loadStaff(): Promise<{ staff: StaffMember[]; profilesReady: boolean; courseCount: number }> {
  const db = await supabaseForUser();
  const [{ data: people, error: peopleError }, profiles, { count: courseCount }] = await Promise.all([
    db
      .from("people")
      .select("id, full_name, phone, email, preferred_language, clerk_user_id, created_at, added_by:created_by(full_name)")
      .eq("is_spectre_staff", true)
      .order("full_name"),
    db.from("staff_profiles").select("person_id, job_title, started_on, location, skills, bio, photo_path"),
    db.from("courses").select("id", { count: "exact", head: true }),
  ]);
  // A failed read must not look like "no staff": surface it.
  if (peopleError) throw new Error(`Couldn't load Spectre staff: ${peopleError.message}`);
  const rows = (people ?? []) as unknown as {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    preferred_language: string;
    clerk_user_id: string | null;
    created_at: string;
    added_by: { full_name: string } | null;
  }[];
  const ids = rows.map((r) => r.id);

  const { data: members } = ids.length
    ? await db.from("course_members").select("person_id, role, status, courses(id, name)").in("person_id", ids).neq("status", "deactivated")
    : { data: [] };

  // Last sign-in comes from Clerk, in one call.
  const clerkIds = rows.map((r) => r.clerk_user_id).filter(Boolean) as string[];
  const lastSignIn = new Map<string, number | null>();
  if (clerkIds.length) {
    try {
      const users = await (await clerkClient()).users.getUserList({ userId: clerkIds, limit: clerkIds.length });
      for (const u of users.data) lastSignIn.set(u.id, u.lastSignInAt ?? null);
    } catch {
      // Sign-in times are a nice-to-have; the page works without them.
    }
  }

  // Badge photos are private: short-lived links, made in one call.
  const profileRows = profiles.error ? [] : (profiles.data ?? []);
  const paths = profileRows.map((p) => p.photo_path).filter(Boolean) as string[];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabaseAdmin().storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
    for (const s of data ?? []) if (s.path && s.signedUrl) signed.set(s.path, s.signedUrl);
  }

  const staff = rows.map((r) => {
    const p = profileRows.find((x) => x.person_id === r.id);
    const last = r.clerk_user_id ? (lastSignIn.get(r.clerk_user_id) ?? null) : null;
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      language: r.preferred_language,
      createdAt: r.created_at,
      addedBy: r.added_by?.full_name ?? null,
      signedIn: !!last,
      lastSignInAt: last,
      profile: p
        ? {
            jobTitle: p.job_title,
            startedOn: p.started_on,
            location: p.location,
            skills: p.skills ?? [],
            bio: p.bio,
            photoUrl: p.photo_path ? (signed.get(p.photo_path) ?? null) : null,
          }
        : EMPTY,
      memberships: (members ?? [])
        .filter((m) => m.person_id === r.id)
        .flatMap((m) => {
          const c = m.courses as unknown as { id: string; name: string } | null;
          return c ? [{ courseId: c.id, courseName: c.name, role: m.role as CourseRole }] : [];
        }),
    };
  });
  return { staff, profilesReady: !profiles.error, courseCount: courseCount ?? 0 };
}

// Reads the profile part of a staff form. Skills come one per line or
// separated by commas.
export function readProfile(form: FormData) {
  const text = (k: string) => String(form.get(k) ?? "").trim() || null;
  const startedOn = text("startedOn");
  if (startedOn && !/^\d{4}-\d{2}-\d{2}$/.test(startedOn)) throw new ManageError("Pick a start date.");
  const skills = String(form.get("skills") ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 40);
  const photo = form.get("photo");
  return {
    jobTitle: text("jobTitle"),
    startedOn,
    location: text("location"),
    bio: text("bio"),
    skills: [...new Set(skills)],
    photo: photo instanceof File && photo.size > 0 ? photo : null,
    removePhoto: form.get("removePhoto") === "1",
  };
}

// Saves a staff member's profile, uploading a new badge photo if one came.
export async function saveProfile(personId: string, me: string, p: ReturnType<typeof readProfile>) {
  const db = await supabaseForUser();
  const { data: existing, error: readErr } = await db.from("staff_profiles").select("photo_path").eq("person_id", personId).maybeSingle();
  if (readErr) throw readErr.code === "42P01" ? new ManageError(PROFILE_SETUP_MESSAGE) : readErr;

  let photoPath = existing?.photo_path ?? null;
  const storage = supabaseAdmin().storage.from(BUCKET);
  if (p.photo) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(p.photo.type)) throw new ManageError("Use a JPEG, PNG or WebP photo.");
    if (p.photo.size > 5 * 1024 * 1024) throw new ManageError("That photo is too large (5 MB at most).");
    const next = `${personId}/${Date.now()}.${p.photo.type.split("/")[1]}`;
    const { error } = await storage.upload(next, p.photo, { contentType: p.photo.type });
    if (error) throw new ManageError(/bucket/i.test(error.message) ? PROFILE_SETUP_MESSAGE : `The photo didn't upload: ${error.message}`);
    if (photoPath) await storage.remove([photoPath]);
    photoPath = next;
  } else if (p.removePhoto && photoPath) {
    await storage.remove([photoPath]);
    photoPath = null;
  }

  const { error } = await db.from("staff_profiles").upsert({
    person_id: personId,
    job_title: p.jobTitle,
    started_on: p.startedOn,
    location: p.location,
    skills: p.skills,
    bio: p.bio,
    photo_path: photoPath,
    updated_by: me,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error.code === "42P01" ? new ManageError(PROFILE_SETUP_MESSAGE) : error;
}

// "2 years, 3 months" since a date.
export function timeSince(isoDate: string): string {
  const start = new Date(isoDate + (isoDate.length === 10 ? "T00:00:00Z" : ""));
  const now = new Date();
  let months = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + now.getUTCMonth() - start.getUTCMonth();
  if (now.getUTCDate() < start.getUTCDate()) months -= 1;
  if (months < 0) return "Starts " + start.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  if (months === 0) return "Less than a month";
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} ${y === 1 ? "year" : "years"}`, m && `${m} ${m === 1 ? "month" : "months"}`].filter(Boolean).join(", ");
}
