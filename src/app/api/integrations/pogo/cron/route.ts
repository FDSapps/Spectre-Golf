import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { runPogoSync } from "@/lib/pogo";

// Daily POGO sync for every linked course, run by Vercel Cron (see
// vercel.json) late morning US time, after the usual morning readings.
// Course pages also ask for a fresh copy when opened (see refreshPogoIfStale).
// Vercel sends "Authorization: Bearer <CRON_SECRET>".
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });

  const { data: rows, error } = await supabaseAdmin()
    .from("course_integrations")
    .select("id")
    .eq("source", "pogo")
    .neq("status", "paused")
    .neq("schedule", "manual");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results: { id: string; ok: boolean; error?: string }[] = [];
  for (const r of rows ?? []) {
    const res = await runPogoSync(r.id);
    results.push({ id: r.id, ok: !res.error, error: res.error });
  }
  return NextResponse.json({ synced: results.length, results });
}
