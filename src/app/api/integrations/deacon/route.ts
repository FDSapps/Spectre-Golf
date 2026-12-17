import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { ingestDeacon, type DeaconPayload, type IngestCounts } from "@/lib/deacon";
import { hashToken } from "@/lib/deacon-token";
import { DEFAULT_RUN_AT, isDue, parseRunAt } from "@/lib/deacon-schedule";

// The browser script on deacon.usga.org (public/deacon-pull.js) talks to
// this endpoint. It presents the course's Deacon token (made on the
// Integrations page); no Spectre sign-in is involved, so it can run in any
// browser that is signed in to Deacon.
//   GET  -> which Deacon course to read and from which day
//   POST -> one chunk of records; the reply carries the run id for the next

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ORIGIN = "https://deacon.usga.org";
const cors = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: cors });

// Deacon testing at Temple Terrace starts here; a first pull begins at
// whichever is later, this or the integration's own start day.
const EARLIEST = "2020-01-01";

type Integration = {
  id: string;
  course_id: string;
  status: string;
  last_run_at: string | null;
  config: {
    run_at?: string;
    deacon?: { versionPath?: string; courseVersionId?: string; startDate?: string };
  };
};

async function integrationFor(req: Request): Promise<Integration | null> {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const { data } = await supabaseAdmin()
    .from("course_integrations")
    .select("id, course_id, status, last_run_at, config")
    .eq("ingest_token_hash", hashToken(m[1]))
    .eq("source", "deacon")
    .maybeSingle();
  return (data as Integration | null) ?? null;
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: cors });
}

export async function GET(req: Request) {
  const i = await integrationFor(req);
  if (!i) return json({ error: "This Deacon link isn't valid any more. Make a new one on Spectre's Integrations page." }, 401);
  if (i.status === "paused") return json({ error: "The Deacon pull is paused in Spectre." }, 409);
  const admin = supabaseAdmin();
  const [{ data: course }, { data: last }] = await Promise.all([
    admin.from("courses").select("name, timezone").eq("id", i.course_id).maybeSingle(),
    admin
      .from("integration_runs")
      .select("to_date")
      .eq("integration_id", i.id)
      .not("finished_at", "is", null)
      .is("error", null)
      .order("to_date", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  // Re-read the last 3 days each time: tests can be synced from the phone
  // app late, and re-sending a record only replaces it.
  let since = i.config.deacon?.startDate ?? EARLIEST;
  if (last?.to_date) {
    const d = new Date(`${last.to_date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 3);
    const back = d.toISOString().slice(0, 10);
    if (back > since) since = back;
  }
  const runAt = parseRunAt(i.config.run_at) ?? DEFAULT_RUN_AT;
  return json({
    course: course?.name ?? null,
    versionPath: i.config.deacon?.versionPath ?? null,
    courseVersionId: i.config.deacon?.courseVersionId ?? null,
    since,
    firstPull: !last,
    // For a scheduled runner: the course's daily run time and whether a
    // pull is due now.
    runAt,
    timezone: course?.timezone ?? null,
    due: isDue(runAt, course?.timezone, i.last_run_at),
  });
}

export async function POST(req: Request) {
  const i = await integrationFor(req);
  if (!i) return json({ error: "This Deacon link isn't valid any more." }, 401);
  if (i.status === "paused") return json({ error: "The Deacon pull is paused in Spectre." }, 409);

  let body: DeaconPayload & { runId?: string; problem?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Expected JSON." }, 400);
  }
  const admin = supabaseAdmin();

  // A scheduled runner that couldn't reach Deacon (sign-in failed, page
  // changed) reports why, so the Integrations card shows it.
  if (typeof body.problem === "string" && body.problem.trim()) {
    const now = new Date().toISOString();
    await admin
      .from("course_integrations")
      .update({ status: "error", last_error: body.problem.trim().slice(0, 300), updated_at: now })
      .eq("id", i.id);
    return json({ ok: true });
  }

  const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

  // Remember which Deacon course this integration reads.
  if (body.versionPath && body.versionPath !== i.config.deacon?.versionPath) {
    await admin
      .from("course_integrations")
      .update({
        config: {
          ...i.config,
          deacon: {
            ...i.config.deacon,
            versionPath: body.versionPath,
            courseVersionId: body.courseVersionId ?? i.config.deacon?.courseVersionId,
          },
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", i.id);
  }

  let runId = body.runId ?? null;
  let prior: IngestCounts = {};
  if (runId) {
    const { data } = await admin
      .from("integration_runs")
      .select("counts")
      .eq("id", runId)
      .eq("integration_id", i.id)
      .maybeSingle();
    if (!data) runId = null;
    else prior = (data.counts as IngestCounts) ?? {};
  }
  if (!runId) {
    const { data, error } = await admin
      .from("integration_runs")
      .insert({
        integration_id: i.id,
        course_id: i.course_id,
        from_date: day(body.from),
        to_date: day(body.to),
      })
      .select("id")
      .single();
    if (error) return json({ error: error.message }, 500);
    runId = data.id as string;
  }

  try {
    const counts = await ingestDeacon(admin, i.course_id, body);
    const total: IngestCounts = { ...prior };
    for (const [k, v] of Object.entries(counts) as [keyof IngestCounts, number][])
      total[k] = (total[k] ?? 0) + v;
    const now = new Date().toISOString();
    await admin
      .from("integration_runs")
      .update({
        counts: total,
        ...(day(body.from) ? { from_date: day(body.from) } : {}),
        ...(day(body.to) ? { to_date: day(body.to) } : {}),
        ...(body.done ? { finished_at: now } : {}),
      })
      .eq("id", runId);
    if (body.done)
      await admin
        .from("course_integrations")
        .update({ status: "active", last_run_at: now, last_error: null, updated_at: now })
        .eq("id", i.id);
    return json({ runId, counts, total });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const now = new Date().toISOString();
    await admin.from("integration_runs").update({ error: msg, finished_at: now }).eq("id", runId);
    await admin
      .from("course_integrations")
      .update({ status: "error", last_error: msg, updated_at: now })
      .eq("id", i.id);
    return json({ error: msg, runId }, 500);
  }
}
