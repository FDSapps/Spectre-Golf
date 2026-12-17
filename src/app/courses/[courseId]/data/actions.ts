"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { findSource } from "@/lib/data-sources";
import { headers } from "next/headers";
import { hashToken, newToken } from "@/lib/deacon-token";
import { deaconBookmarklet } from "@/lib/deacon-bookmark";
import { parseRunAt } from "@/lib/deacon-schedule";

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
const SOURCE_KEYS = ["turflogic", "weather", "lab", "drive", "pdf", "other"];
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
    .select("id")
    .eq("id", integrationId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!data) return;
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
