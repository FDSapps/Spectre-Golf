import { notFound } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { dayLabel } from "@/lib/schedule";
import { MyDay, type MyLine } from "@/components/schedule/MyDay";
import { myDayCopy } from "@/components/schedule/myday-i18n";

export const dynamic = "force-dynamic";

// A crew member's own jobs for today, from the published run sheet.
export default async function MyDayPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  const t = myDayCopy(me.language);

  const db = access.role ? await supabaseForUser() : supabaseAdmin();
  const { data: course } = await db
    .from("courses")
    .select("timezone")
    .eq("id", courseId)
    .maybeSingle();
  let today: string;
  try {
    today = new Intl.DateTimeFormat("en-CA", {
      timeZone: course?.timezone || "UTC",
    }).format(new Date());
  } catch {
    today = new Date().toISOString().slice(0, 10);
  }

  const [{ data: sheet }, { data: rows }] = await Promise.all([
    db
      .from("run_sheets")
      .select("published_at")
      .eq("course_id", courseId)
      .eq("work_date", today)
      .maybeSingle(),
    db
      .from("job_assignments")
      .select(
        "id, status, reason, hours, machine:equipment(name, unit_no), job:jobs!inner(slot, name, category, areas, notes, sort, work_date)",
      )
      .eq("course_id", courseId)
      .eq("person_id", me.personId)
      .eq("job.work_date", today),
  ]);

  const one = <T,>(v: T | T[] | null | undefined) =>
    (Array.isArray(v) ? v[0] : v) ?? null;
  const lines: MyLine[] = (rows ?? [])
    .map((r) => {
      const j = one(
        r.job as unknown as {
          slot: "am" | "pm";
          name: string;
          category: string;
          areas: string[];
          notes: string | null;
          sort: number;
        },
      )!;
      const m = one(
        r.machine as unknown as { name: string; unit_no: string | null } | null,
      );
      return {
        id: r.id,
        slot: j.slot,
        job: j.name,
        category: j.category,
        areas: j.areas ?? [],
        notes: j.notes,
        machine: m ? `${m.unit_no ? `${m.unit_no} · ` : ""}${m.name}` : null,
        status: r.status as MyLine["status"],
        reason: r.reason,
        hours: r.hours == null ? null : Number(r.hours),
        sort: j.sort,
      };
    })
    .sort((a, b) => a.slot.localeCompare(b.slot) || a.sort - b.sort);

  return (
    <div className="mx-auto w-full max-w-[560px] px-4 py-6">
      <h1 className="text-[22px] font-bold">{t.title}</h1>
      <p className="mb-4 text-[var(--ink-3)]">
        {t.today} ·{" "}
        {dayLabel(today, { weekday: "long", month: "long", day: "numeric" })}
      </p>
      {!sheet ? (
        <p className="rounded-xl border border-dashed border-[var(--hair)] p-5 text-center text-[var(--ink-2)]">
          {t.notOut}
        </p>
      ) : !lines.length ? (
        <p className="rounded-xl border border-dashed border-[var(--hair)] p-5 text-center text-[var(--ink-2)]">
          {t.none}
        </p>
      ) : (
        <MyDay courseId={courseId} lines={lines} t={t} />
      )}
    </div>
  );
}
