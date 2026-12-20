"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { findSource } from "@/lib/data-sources";
import { headers } from "next/headers";
import { hashToken, newToken } from "@/lib/deacon-token";
import { deaconBookmarklet } from "@/lib/deacon-bookmark";
import { parseRunAt } from "@/lib/deacon-schedule";
import { getMe } from "@/lib/people";
import { listTurflogicCourses, runTurflogicSync } from "@/lib/turflogic";
import { checkFeedLink, fetchFeed, runPogoBackfill, runPogoSync } from "@/lib/pogo";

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
  if (!me)
    return {
      error: "Only the superintendent or Spectre staff can add files here.",
    };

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
  const { data, error: urlErr } = await admin.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (urlErr || !data)
    return { error: urlErr?.message ?? "Couldn't start the upload." };
  return { id, path, token: data.token };
}

// Step 2: the browser finished uploading.
export async function finishUploadAction(
  courseId: string,
  id: string,
  ok: boolean,
): Promise<void> {
  if (!(await canManage(courseId))) return;
  const admin = supabaseAdmin();
  if (ok)
    await admin
      .from("course_files")
      .update({ status: "received" })
      .eq("id", id)
      .eq("course_id", courseId);
  else
    await admin
      .from("course_files")
      .delete()
      .eq("id", id)
      .eq("course_id", courseId)
      .eq("status", "uploading");
  revalidatePath(`/courses/${courseId}/data`);
}

export async function removeFileAction(
  courseId: string,
  id: string,
): Promise<void> {
  if (!(await canManage(courseId))) return;
  const admin = supabaseAdmin();
  const { data: row } = await admin
    .from("course_files")
    .select("path")
    .eq("id", id)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!row) return;
  await admin.storage.from(BUCKET).remove([row.path]);
  await admin.from("course_files").delete().eq("id", id);
  revalidatePath(`/courses/${courseId}/data`);
}

// ---- Integrations (API connections, account logins, shared folders) ----

export type IntegrationFormState = { error?: string; ok?: string };

const KIND_KEYS = ["api", "account", "shared_folder"];
const SOURCE_KEYS = ["weather", "lab", "drive", "pdf", "other"];
const SCHEDULE_KEYS = ["hourly", "daily", "weekly", "manual"];

const text = (form: FormData, name: string, max = 300) =>
  String(form.get(name) ?? "")
    .trim()
    .slice(0, max);

function cleanUrl(raw: string): string | null | false {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:"
      ? u.toString()
      : false;
  } catch {
    return false;
  }
}

// Adds an integration, or updates one (integrationId set). A blank secret
// on an update keeps the saved one.
export async function saveIntegrationAction(
  courseId: string,
  integrationId: string | null,
  _prev: IntegrationFormState,
  form: FormData,
): Promise<IntegrationFormState> {
  const me = await canManage(courseId);
  if (!me)
    return {
      error:
        "Only the superintendent or Spectre staff can set up integrations.",
    };

  const kind = text(form, "kind");
  const provider = text(form, "provider", 80);
  const source = text(form, "source");
  const schedule = text(form, "schedule") || "daily";
  if (!KIND_KEYS.includes(kind)) return { error: "Pick how it connects." };
  if (!provider) return { error: "Enter the provider's name." };
  if (!SOURCE_KEYS.includes(source))
    return { error: "Pick what kind of data it brings in." };
  if (!SCHEDULE_KEYS.includes(schedule))
    return { error: "Pick how often to collect." };

  const url = cleanUrl(
    text(form, kind === "shared_folder" ? "folder" : "url", 1000),
  );
  if (url === false)
    return {
      error: "That link doesn't look right. It should start with https://",
    };
  if (kind === "shared_folder" && !url)
    return { error: "Paste the shared folder's link." };
  const username = text(form, "username", 200);
  if (kind === "account" && !username)
    return { error: "Enter the user name for the account." };
  const secret = String(form.get("secret") ?? "");
  if (!integrationId && kind !== "shared_folder" && !secret)
    return {
      error:
        kind === "api" ? "Enter the API key." : "Enter the account password.",
    };

  const config =
    kind === "shared_folder"
      ? { folder: url }
      : {
          url: url ?? undefined,
          username: username || undefined,
          account: text(form, "account", 200) || undefined,
        };
  const row = {
    kind,
    provider,
    source,
    schedule,
    config,
    note: text(form, "note", 1000) || null,
    updated_at: new Date().toISOString(),
  };

  const admin = supabaseAdmin();
  let id = integrationId;
  if (id) {
    const { data, error } = await admin
      .from("course_integrations")
      .update(row)
      .eq("id", id)
      .eq("course_id", courseId)
      .select("id");
    if (error) return { error: error.message };
    if (!data?.length) return { error: "That integration wasn't found." };
  } else {
    const { data, error } = await admin
      .from("course_integrations")
      .insert({ ...row, course_id: courseId, created_by: me })
      .select("id")
      .single();
    if (error) return { error: error.message };
    id = data.id as string;
  }
  if (kind !== "shared_folder" && secret) {
    const { error } = await admin.rpc("integration_save_secret", {
      p_integration: id,
      p_secret: secret,
    });
    if (error)
      return {
        error: `Saved, but the ${kind === "api" ? "key" : "password"} wasn't stored: ${error.message}`,
      };
  }
  revalidatePath(`/courses/${courseId}/data`);
  return { ok: integrationId ? "Saved." : `${provider} added.` };
}

export async function setIntegrationPausedAction(
  courseId: string,
  integrationId: string,
  paused: boolean,
) {
  if (!(await canManage(courseId))) return;
  await supabaseAdmin()
    .from("course_integrations")
    .update({
      status: paused ? "paused" : "waiting",
      updated_at: new Date().toISOString(),
    })
    .eq("id", integrationId)
    .eq("course_id", courseId);
  revalidatePath(`/courses/${courseId}/data`);
}

export async function removeIntegrationAction(
  courseId: string,
  integrationId: string,
) {
  if (!(await canManage(courseId))) return;
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("course_integrations")
    .select("id, source")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) return;
  if (data.source === "turflogic") await clearTurflogicData(courseId);
  if (data.source === "pogo") await clearPogoData(courseId);
  await admin.rpc("integration_delete", { p_integration: integrationId });
  revalidatePath(`/courses/${courseId}/data`);
}

// ---- USGA Deacon pull ----

// Sets up the Deacon integration if needed and makes a new token, shown
// once as a bookmark. Making a new one retires the old bookmark.
export async function makeDeaconBookmarkAction(
  courseId: string,
): Promise<{ href: string; token: string } | { error: string }> {
  const me = await canManage(courseId);
  if (!me)
    return { error: "Only the superintendent or Spectre staff can set up Deacon." };
  const token = newToken();
  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("course_integrations")
    .select("id")
    .eq("course_id", courseId)
    .eq("source", "deacon")
    .maybeSingle();
  const now = new Date().toISOString();
  if (existing) {
    const { error } = await admin
      .from("course_integrations")
      .update({ ingest_token_hash: hashToken(token), updated_at: now })
      .eq("id", existing.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await admin.from("course_integrations").insert({
      course_id: courseId,
      kind: "account",
      provider: "USGA Deacon",
      source: "deacon",
      schedule: "daily",
      config: { url: "https://deacon.usga.org" },
      ingest_token_hash: hashToken(token),
      note: "Green tests (soil, roll, drop, clipping yield), copied by a bookmark run on deacon.usga.org until Deacon publishes an API.",
      created_by: me,
    });
    if (error) return { error: error.message };
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  const base = `${proto}://${host}`;
  revalidatePath(`/courses/${courseId}/data`);
  return { href: deaconBookmarklet(base, token), token };
}

// Sets the time of day (course time) the daily Deacon pull should run.
export async function saveDeaconRunTimeAction(
  courseId: string,
  integrationId: string,
  form: FormData,
) {
  if (!(await canManage(courseId))) return;
  const runAt = parseRunAt(form.get("run_at"));
  if (!runAt) return;
  const admin = supabaseAdmin();
  const { data } = await admin
    .from("course_integrations")
    .select("config")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .eq("source", "deacon")
    .maybeSingle();
  if (!data) return;
  await admin
    .from("course_integrations")
    .update({
      config: { ...(data.config ?? {}), run_at: runAt },
      updated_at: new Date().toISOString(),
    })
    .eq("id", integrationId)
    .eq("course_id", courseId);
  revalidatePath(`/courses/${courseId}/data`);
}

// ---- Turflogic ----

// Links this course to its Turflogic course and copies its data right away.
// Spectre staff only: the list of Turflogic courses is every Turflogic
// customer, which a course's own people shouldn't see.
export async function linkTurflogicAction(
  courseId: string,
  _prev: IntegrationFormState,
  form: FormData,
): Promise<IntegrationFormState> {
  const me = await getMe();
  if (!me?.isStaff) return { error: "Only Spectre staff can link Turflogic." };
  const tl = Number(form.get("turflogic_course_id"));
  if (!Number.isInteger(tl) || tl <= 0) return { error: "Pick the Turflogic course." };
  let match: { id: number; name: string } | undefined;
  try {
    match = (await listTurflogicCourses()).find((c) => c.id === tl);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!match) return { error: "Spectre's Turflogic key can't reach that course." };

  const admin = supabaseAdmin();
  const config = { turflogic_course_id: match.id, turflogic_course_name: match.name };
  const { data: existing } = await admin
    .from("course_integrations")
    .select("id, config")
    .eq("course_id", courseId)
    .eq("source", "turflogic")
    .maybeSingle();
  let id = existing?.id as string | undefined;
  if (existing) {
    const before = (existing.config as { turflogic_course_id?: number })?.turflogic_course_id;
    if (before !== match.id) await clearTurflogicData(courseId);
    const { error } = await admin
      .from("course_integrations")
      .update({ config, status: "waiting", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) return { error: error.message };
  } else {
    const { data, error } = await admin
      .from("course_integrations")
      .insert({
        course_id: courseId,
        kind: "api",
        provider: "Turflogic",
        source: "turflogic",
        schedule: "daily",
        config,
        note: "Turfscores, flights, soil moisture surveys, prescriptions, mapped outlines and irrigation heads, copied from Turflogic every day.",
        created_by: me.personId,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    id = data.id as string;
  }
  const res = await runTurflogicSync(id!);
  revalidatePath(`/courses/${courseId}/data`);
  if (res.error) return { error: `Linked, but the first copy failed: ${res.error}` };
  const c = res.counts!;
  return {
    ok: `Linked to ${match.name}. Copied ${c.turfscores} Turfscore flights, ${c.outlines} outlines and ${c.irrigation_heads} irrigation heads.`,
  };
}

export async function syncTurflogicAction(
  courseId: string,
  integrationId: string,
): Promise<{ error?: string; ok?: string }> {
  if (!(await canManage(courseId)))
    return { error: "Only the superintendent or Spectre staff can do that." };
  const { data } = await supabaseAdmin()
    .from("course_integrations")
    .select("id")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .eq("source", "turflogic")
    .maybeSingle();
  if (!data) return { error: "That Turflogic link wasn't found." };
  const res = await runTurflogicSync(integrationId);
  revalidatePath(`/courses/${courseId}/data`);
  return res.error ? { error: res.error } : { ok: "Up to date." };
}

// Removes what a Turflogic link copied in (when the link is removed or
// pointed at another Turflogic course).
async function clearTurflogicData(courseId: string) {
  const admin = supabaseAdmin();
  await Promise.all([
    admin.from("turflogic_flights").delete().eq("course_id", courseId),
    admin.from("turflogic_moisture_surveys").delete().eq("course_id", courseId),
    admin.from("turflogic_prescriptions").delete().eq("course_id", courseId),
    admin.from("irrigation_heads").delete().eq("course_id", courseId).eq("source", "turflogic"),
    admin.from("course_features").delete().eq("course_id", courseId).eq("source", "turflogic"),
  ]);
  revalidatePath(`/courses/${courseId}/layout`);
}

// ---- POGO ----

// Saves this course's POGO feed link (it holds POGO's key, so it goes in the
// vault) and copies the readings right away. The superintendent or Spectre
// staff.
export async function linkPogoAction(
  courseId: string,
  _prev: IntegrationFormState,
  form: FormData,
): Promise<IntegrationFormState> {
  const me = await canManage(courseId);
  if (!me) return { error: "Only the superintendent or Spectre staff can connect POGO." };
  const checked = checkFeedLink(String(form.get("feed") ?? ""));
  if (checked.error) return { error: checked.error };
  let name: string | null = null;
  try {
    name = (await fetchFeed(checked.url!)).property_name ?? null;
  } catch (e) {
    return { error: (e as Error).message };
  }

  const admin = supabaseAdmin();
  const { data: existing } = await admin
    .from("course_integrations")
    .select("id, config")
    .eq("course_id", courseId)
    .eq("source", "pogo")
    .maybeSingle();
  let id = existing?.id as string | undefined;
  if (existing) {
    const before = (existing.config as { property_name?: string })?.property_name ?? null;
    if (before && before !== name) await clearPogoData(courseId);
    const { error } = await admin
      .from("course_integrations")
      .update({ status: "waiting", last_error: null, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) return { error: error.message };
  } else {
    const { data, error } = await admin
      .from("course_integrations")
      .insert({
        course_id: courseId,
        kind: "api",
        provider: "POGO TurfPro",
        source: "pogo",
        schedule: "daily",
        config: { property_name: name },
        note: "Moisture, EC, salinity and temperature readings from the POGO meter, with heatmaps, for each mapped zone.",
        created_by: me,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    id = data.id as string;
  }
  const { error: vaultError } = await admin.rpc("integration_save_secret", {
    p_integration: id,
    p_secret: checked.url,
  });
  if (vaultError) return { error: `Couldn't save the link: ${vaultError.message}` };

  const res = await runPogoSync(id!);
  if (res.error) {
    revalidatePath(`/courses/${courseId}/data`);
    return { error: `Linked, but the first copy failed: ${res.error}` };
  }
  // Start on the history; the daily sync (or "Fetch older history") finishes it.
  const h = await runPogoBackfill(id!, 40_000);
  revalidatePath(`/courses/${courseId}/data`);
  const c = res.counts!;
  return {
    ok: `Linked to ${name ?? "POGO"}. ${c.zones} zones, ${c.readings} with readings. History: ${h.added} past readings so far, ${h.done} of ${h.zones} zones complete${h.done < h.zones ? " (the rest continues automatically)" : ""}.`,
  };
}

export async function syncPogoAction(
  courseId: string,
  integrationId: string,
): Promise<{ error?: string; ok?: string }> {
  if (!(await canManage(courseId)))
    return { error: "Only the superintendent or Spectre staff can do that." };
  const { data } = await supabaseAdmin()
    .from("course_integrations")
    .select("id")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .eq("source", "pogo")
    .maybeSingle();
  if (!data) return { error: "That POGO link wasn't found." };
  const res = await runPogoSync(integrationId);
  revalidatePath(`/courses/${courseId}/data`);
  if (res.error) return { error: res.error };
  const n = res.counts!.new_readings;
  return { ok: n ? `${n} new ${n === 1 ? "reading" : "readings"}.` : "Up to date." };
}

// Fetches more of the course's POGO history (about 50 seconds' worth).
export async function backfillPogoAction(
  courseId: string,
  integrationId: string,
): Promise<{ error?: string; ok?: string }> {
  if (!(await canManage(courseId)))
    return { error: "Only the superintendent or Spectre staff can do that." };
  const { data } = await supabaseAdmin()
    .from("course_integrations")
    .select("id")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .eq("source", "pogo")
    .maybeSingle();
  if (!data) return { error: "That POGO link wasn't found." };
  const h = await runPogoBackfill(integrationId, 50_000);
  revalidatePath(`/courses/${courseId}/data`);
  if (h.error && !h.added) return { error: h.error };
  return {
    ok: `${h.added} past readings added. ${h.done} of ${h.zones} zones have their full history${h.done < h.zones ? "; press again to continue" : ""}.`,
  };
}

// Removes what a POGO link copied in.
async function clearPogoData(courseId: string) {
  const admin = supabaseAdmin();
  await Promise.all([
    admin.from("pogo_readings").delete().eq("course_id", courseId),
    admin.from("pogo_zones").delete().eq("course_id", courseId),
  ]);
  revalidatePath(`/courses/${courseId}/layout`);
}
