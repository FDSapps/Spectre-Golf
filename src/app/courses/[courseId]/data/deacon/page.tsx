import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin } from "@/lib/supabase";
import { feetInches } from "@/lib/deacon";
import {
  addDays,
  fmt,
  groupBy,
  loadReadings,
  loadTests,
  localDay,
  summarize,
  surfaceNames,
  type Summary,
  type TestRow,
} from "@/lib/deacon-data";
import { deaconFindings, type Finding, type Target } from "@/lib/deacon-insights";

export const dynamic = "force-dynamic";

const PERIODS = [7, 30, 90];

// The Deacon summary: what the green tests say about the chosen days, in
// plain language first, then the numbers behind it (headline figures against
// the days before, the season's weekly trend, and each green against the
// course). Findings point at what to look at; they never prescribe.
export default async function DeaconSummaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { courseId } = await params;
  const sp = await searchParams;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (!access.modules) redirect(access.chat ? `/courses/${courseId}/chat` : "/");

  const tz = access.course.timezone || "UTC";
  const today = localDay(new Date().toISOString(), tz);
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const from = addDays(today, -(days - 1));
  const beforeFrom = addDays(from, -days);

  const db = supabaseAdmin(); // access checked above
  const [all, greens, { data: targetRows }, { data: integ }] = await Promise.all([
    loadTests(db, courseId, {}, tz),
    surfaceNames(db, courseId),
    db.from("external_targets").select("metric, start_date, low, high").eq("course_id", courseId).eq("source", "deacon"),
    db.from("course_integrations").select("id, last_run_at").eq("course_id", courseId).eq("source", "deacon").maybeSingle(),
  ]);

  const day = (t: TestRow) => localDay(t.tested_at, tz);
  const now = all.filter((t) => day(t) >= from && day(t) <= today);
  const before = all.filter((t) => day(t) >= beforeFrom && day(t) < from);
  const soilReadings = await loadReadings(db, now.filter((t) => t.kind === "soil").map((t) => t.id));

  // The target in force today for each metric (Deacon targets are seasonal).
  const targets: Target[] = [
    ...groupBy(
      (targetRows ?? []).filter((r) => !r.start_date || r.start_date <= today),
      (r) => r.metric as string,
    ).entries(),
  ].map(([metric, rs]) => {
    const r = rs.sort((a, b) => String(b.start_date ?? "").localeCompare(String(a.start_date ?? "")))[0];
    return { metric, low: r.low == null ? null : Number(r.low), high: r.high == null ? null : Number(r.high) };
  });
  const target = new Map(targets.map((t) => [t.metric, t]));

  const findings = deaconFindings({
    now,
    before,
    soilReadings,
    targets,
    days,
    allGreens: greens,
    lastTest: all[0]?.tested_at ?? null,
  });
  const s = summarize(now), sB = summarize(before);

  const nice = (d: string, year = false) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const first = all.at(-1);

  // Weekly averages over all history, weeks starting Monday.
  const weekOf = (d: string) => addDays(d, -((new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7));
  const weeks = [...groupBy(all, (t) => weekOf(day(t))).entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([w, ts]) => ({ w, s: summarize(ts) }));
  const series = (k: keyof Summary) =>
    weeks
      .map(({ w, s: x }) => ({ w, v: x[k] as number | null }))
      .filter((p): p is { w: string; v: number } => p.v != null);

  // Each green in the chosen days, against the course.
  const byGreen = [...groupBy(now.filter((t) => t.surface_name?.startsWith("Green")), (t) => t.surface_name!).entries()]
    .map(([g, ts]) => ({ g, hole: ts[0].hole ?? 99, s: summarize(ts) }))
    .sort((a, b) => a.hole - b.hole || a.g.localeCompare(b.g));

  const tSp = target.get("GreenSpeed"), tFi = target.get("Firmness");
  const speedTarget = tSp?.low != null && tSp.high != null ? `Target ${feetInches(tSp.low)} to ${feetInches(tSp.high)}` : undefined;
  const base = `/courses/${courseId}/data/deacon`;

  return (
    <div className="flex max-w-[1100px] flex-col gap-5 px-4 py-6 md:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/courses/${courseId}/data${integ ? `?section=int-${integ.id}` : ""}`} className="text-sm text-[var(--accent)]">
            ‹ Integrations
          </Link>
          <h1 className="text-[22px] font-bold">Greens report from Deacon</h1>
          <p className="text-[var(--ink-3)]">
            {access.course.name} · {nice(from)} to {nice(today, true)}
            {integ?.last_run_at ? ` · last pull ${when(integ.last_run_at)}` : ""}
          </p>
        </div>
        <div className="flex gap-2 text-[13px]">
          {PERIODS.map((d) => (
            <Link
              key={d}
              href={`${base}?days=${d}`}
              className="chip"
              aria-current={d === days ? "page" : undefined}
              style={d === days ? { background: "var(--accent-wash)", borderColor: "var(--accent-line)", color: "var(--accent)" } : undefined}
            >
              Last {d} days
            </Link>
          ))}
        </div>
      </div>

      {!all.length ? (
        <div className="card p-4 text-sm text-[var(--ink-2)]">
          Nothing copied from Deacon yet. Set up the daily pull on the{" "}
          <Link className="text-[var(--accent)]" href={`/courses/${courseId}/data`}>Integrations</Link> page.
        </div>
      ) : (
        <>
          {/* What the data says */}
          <section className="flex flex-col gap-2">
            <span className="lbl">What the data says</span>
            <div className="flex flex-col gap-2">
              {findings.map((f, i) => (
                <FindingCard key={i} f={f} />
              ))}
            </div>
            <p className="text-xs text-[var(--ink-3)]">
              Written by Spectre from {now.length.toLocaleString()} Deacon tests in these {days} days, compared with the {days} days before and
              with Deacon&apos;s targets. These point at what to look at; they don&apos;t recommend products or rates.
            </p>
          </section>

          {/* At a glance */}
          <section className="flex flex-col gap-2">
            <span className="lbl">At a glance · change from the {days} days before</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Tile k="Green speed" v={s.speed} b={sB.speed} show={feetInches} diff={(d) => `${Math.round(Math.abs(d))} in`} good="up" note={speedTarget} />
              <Tile k="Smoothness" v={s.smoothness} b={sB.smoothness} show={(x) => fmt(x, 2)} good="down" note="Lower is smoother" />
              <Tile k="Trueness" v={s.trueness} b={sB.trueness} show={(x) => fmt(x, 2)} good="down" note="Lower is truer" />
              <Tile
                k="Firmness"
                v={s.firmness}
                b={sB.firmness}
                show={(x) => fmt(x, 3)}
                note={tFi?.low != null && tFi.high != null ? `Target ${fmt(tFi.low, 2)} to ${fmt(tFi.high, 2)}` : undefined}
              />
              <Tile k="Soil moisture" v={s.moisture} b={sB.moisture} show={(x) => `${fmt(x, 1)}%`} diff={(d) => `${fmt(Math.abs(d), 1)} pts`} />
              <Tile k="Soil temperature" v={s.temperature} b={sB.temperature} show={(x) => `${fmt(x, 0)}°F`} diff={(d) => `${fmt(Math.abs(d), 0)}°F`} />
              <Tile k="Salinity" v={s.salinity} b={sB.salinity} show={(x) => `${fmt(x, 2)} dS/m`} good="down" />
              <Tile
                k="Clipping yield"
                v={s.clipping}
                b={sB.clipping}
                show={(x) => `${fmt(x, 1)} ${all.find((t) => t.clipping_yield_unit)?.clipping_yield_unit ?? ""}`.trim()}
                note="Per green sampled"
              />
            </div>
          </section>

          {/* The season so far */}
          <section className="flex flex-col gap-2">
            <span className="lbl">The season so far · weekly averages since {first ? nice(day(first), true) : ""}</span>
            <div className="grid gap-2 md:grid-cols-2">
              <Trend title="Green speed" pts={series("speed")} show={feetInches} band={tSp} bandLabel={speedTarget} />
              <Trend title="Soil moisture" pts={series("moisture")} show={(x) => `${fmt(x, 1)}%`} />
              <Trend title="Trueness (lower is truer)" pts={series("trueness")} show={(x) => fmt(x, 2)} />
              <Trend title="Clipping yield per green" pts={series("clipping")} show={(x) => fmt(x, 1)} />
            </div>
          </section>

          {/* By green */}
          <section className="card overflow-x-auto p-3">
            <span className="lbl">Green by green · last {days} days</span>
            <p className="mt-1 text-xs text-[var(--ink-3)]">
              Shaded cells stand out from the course: speed 6 in or more off the average, moisture 2.5 points or more, trueness 30% worse, firmness
              above target.
            </p>
            <table className="tbl mt-2 min-w-[720px]">
              <thead>
                <tr>
                  <th>Green</th>
                  <th>Roll tests</th>
                  <th>Speed</th>
                  <th>Trueness</th>
                  <th>Soil tests</th>
                  <th>Moisture</th>
                  <th>Salinity</th>
                  <th>Drops</th>
                  <th>Firmness</th>
                </tr>
              </thead>
              <tbody>
                {byGreen.map(({ g, s: x }) => (
                  <tr key={g}>
                    <td>{g}</td>
                    <td className="mono">{x.counts.roll || "–"}</td>
                    <Cell flag={off(x.speed, s.speed, 6)}>{x.speed == null ? "–" : feetInches(x.speed)}</Cell>
                    <Cell flag={x.trueness != null && s.trueness != null && x.trueness >= s.trueness * 1.3 ? "high" : null}>{fmt(x.trueness, 2)}</Cell>
                    <td className="mono">{x.counts.soil || "–"}</td>
                    <Cell flag={off(x.moisture, s.moisture, 2.5)}>{x.moisture == null ? "–" : `${fmt(x.moisture, 1)}%`}</Cell>
                    <td className="mono">{fmt(x.salinity, 2)}</td>
                    <td className="mono">{x.counts.drop || "–"}</td>
                    <Cell flag={tFi?.high != null && x.firmness != null && x.firmness > tFi.high ? "high" : null}>{fmt(x.firmness, 3)}</Cell>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td>Course</td>
                  <td className="mono">{s.counts.roll}</td>
                  <td className="mono">{s.speed == null ? "–" : feetInches(s.speed)}</td>
                  <td className="mono">{fmt(s.trueness, 2)}</td>
                  <td className="mono">{s.counts.soil}</td>
                  <td className="mono">{s.moisture == null ? "–" : `${fmt(s.moisture, 1)}%`}</td>
                  <td className="mono">{fmt(s.salinity, 2)}</td>
                  <td className="mono">{s.counts.drop}</td>
                  <td className="mono">{fmt(s.firmness, 3)}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

const off = (v: number | null, avg: number | null, by: number): "high" | "low" | null =>
  v == null || avg == null ? null : v >= avg + by ? "high" : v <= avg - by ? "low" : null;

function Cell({ flag, children }: { flag: "high" | "low" | null; children: React.ReactNode }) {
  return (
    <td className="mono" style={flag ? { background: "var(--accent-wash)", fontWeight: 600 } : undefined}>
      {children}
      {flag ? <span className="ml-1 text-[11px] text-[var(--ink-3)]">{flag === "high" ? "▲" : "▼"}</span> : null}
    </td>
  );
}

const TONE: Record<Finding["tone"], { color: string; wash: string; label: string }> = {
  bad: { color: "var(--bad)", wash: "var(--bad-wash)", label: "Act" },
  warn: { color: "var(--warn)", wash: "rgba(161, 92, 0, 0.1)", label: "Check" },
  info: { color: "var(--accent)", wash: "var(--accent-wash)", label: "Note" },
  ok: { color: "var(--ok)", wash: "var(--ok-wash)", label: "Good" },
};

function FindingCard({ f }: { f: Finding }) {
  const t = TONE[f.tone];
  return (
    <div className="card flex gap-3 p-3" style={{ borderLeft: `4px solid ${t.color}` }}>
      <div className="flex w-[92px] shrink-0 flex-col gap-1">
        <span className="w-fit rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{ color: t.color, background: t.wash }}>
          {t.label}
        </span>
        <span className="text-[11px] text-[var(--ink-3)]">{f.topic}</span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-semibold">{f.title}</span>
        <span className="text-sm text-[var(--ink-2)]">{f.detail}</span>
      </div>
    </div>
  );
}

function Tile({
  k,
  v,
  b,
  show,
  diff,
  good,
  note,
}: {
  k: string;
  v: number | null;
  b: number | null;
  show: (x: number) => string;
  diff?: (d: number) => string;
  good?: "up" | "down";
  note?: string;
}) {
  let change: React.ReactNode = <span className="text-[var(--ink-3)]">No earlier tests</span>;
  if (v == null) change = <span className="text-[var(--ink-3)]">No tests</span>;
  else if (b != null) {
    const d = v - b;
    const rel = b ? Math.abs(d / b) : 0;
    if (rel < 0.03) change = <span className="text-[var(--ink-3)]">About the same</span>;
    else {
      const better = good ? (good === "up" ? d > 0 : d < 0) : null;
      change = (
        <span style={{ color: better == null ? "var(--ink-2)" : better ? "var(--ok)" : "var(--warn)" }}>
          {d > 0 ? "▲" : "▼"} {diff ? diff(d) : rel >= 1 ? `${fmt(v / b, 1)}×` : `${Math.round(rel * 100)}%`} from {show(b)}
        </span>
      );
    }
  }
  return (
    <div className="stat">
      <span className="stat-k">{k}</span>
      <span className="stat-v">{v == null ? "–" : show(v)}</span>
      <span className="text-[11.5px]">{change}</span>
      {note && <span className="text-[11px] text-[var(--ink-3)]">{note}</span>}
    </div>
  );
}

// One measure, one axis: a weekly line with an optional target band.
function Trend({
  title,
  pts,
  show,
  band,
  bandLabel,
}: {
  title: string;
  pts: { w: string; v: number }[];
  show: (x: number) => string;
  band?: Target;
  bandLabel?: string;
}) {
  const W = 480, H = 170, L = 52, R = 12, T = 12, B = 24;
  if (pts.length < 2)
    return (
      <div className="card p-3">
        <span className="text-sm font-semibold">{title}</span>
        <p className="mt-2 text-sm text-[var(--ink-3)]">Not enough weeks yet.</p>
      </div>
    );
  const vals = pts.map((p) => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || 1;
  // Show the target band only when it sits near the data, so the line keeps its shape.
  const bLo = band?.low ?? null, bHi = band?.high ?? null;
  const showBand = bLo != null && bHi != null && bLo <= hi + span * 1.5 && bHi >= lo - span * 1.5;
  if (showBand) {
    lo = Math.min(lo, bLo!);
    hi = Math.max(hi, Math.min(bHi!, bLo! + span));
  }
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad;
  hi += pad;
  const x = (i: number) => L + (i * (W - L - R)) / (pts.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const month = (w: string) => new Date(`${w}T12:00:00Z`).toLocaleDateString("en-US", { month: "short" });
  const step = (W - L - R) / (pts.length - 1);
  // Label each month where it starts, skipping one that would crowd the last label.
  const monthStarts: { i: number; m: string }[] = [];
  pts.forEach((p, i) => {
    const m = month(p.w);
    if (i > 0 && month(pts[i - 1].w) === m) return;
    const prev = monthStarts.at(-1);
    if (prev && (i - prev.i) * step < 28) monthStarts[monthStarts.length - 1] = { i, m };
    else monthStarts.push({ i, m });
  });
  const last = pts.at(-1)!;
  return (
    <div className="card p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-[var(--ink-3)]">
          Latest week {show(last.v)}
          {bandLabel && showBand ? ` · ${bandLabel} (shaded)` : ""}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={`${title}, weekly averages`}>
        {showBand && (
          <rect
            x={L}
            width={W - L - R}
            y={y(Math.min(bHi!, hi))}
            height={Math.max(0, y(Math.max(bLo!, lo)) - y(Math.min(bHi!, hi)))}
            fill="var(--ok-wash)"
          />
        )}
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--hair)" strokeWidth={1} />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={10.5} fill="var(--ink-3)">
              {show(t)}
            </text>
          </g>
        ))}
        {monthStarts.map(({ i, m }) => (
          <text key={i} x={x(i)} y={H - 6} fontSize={10.5} fill="var(--ink-3)" textAnchor={i === 0 ? "start" : "middle"}>
            {m}
          </text>
        ))}
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")}
        />
        {pts.map((p, i) => (
          <g key={p.w}>
            <circle cx={x(i)} cy={y(p.v)} r={i === pts.length - 1 ? 4 : 2.5} fill="var(--accent)" stroke="var(--panel)" strokeWidth={1.5} />
            {/* A wide invisible hit area so the hover tip is easy to reach. */}
            <rect x={x(i) - step / 2} y={T} width={step} height={H - T - B} fill="transparent">
              <title>{`Week of ${new Date(`${p.w}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}: ${show(p.v)}`}</title>
            </rect>
          </g>
        ))}
      </svg>
    </div>
  );
}
