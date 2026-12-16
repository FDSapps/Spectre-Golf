import { feetInches } from "@/lib/deacon";
import { fmt, groupBy, mean, type ReadingRow, type TestRow } from "@/lib/deacon-data";

// Plain-language findings from Deacon's green tests, written fresh each time
// the page opens. Rules compare the chosen days with the same number of days
// before, each green with the course, and everything with Deacon's targets.
// They point at what to look at; they never prescribe products or rates.

export type Target = { metric: string; low: number | null; high: number | null };
export type Finding = {
  tone: "ok" | "warn" | "bad" | "info";
  topic: "Speed" | "Roll quality" | "Firmness" | "Moisture" | "Salinity" | "Growth" | "Testing" | "Targets";
  title: string;
  detail: string;
};

type Stats = { n: number; avg: number | null };
const stat = (ts: TestRow[], k: keyof TestRow): Stats => {
  const v = ts.map((t) => t[k] as number | null).filter((x): x is number => x != null);
  return { n: v.length, avg: mean(v) };
};
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const list = (xs: string[]) =>
  xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
const short = (g: string) => g.replace(/^Green /, "");
const greensLabel = (gs: string[]) =>
  gs.length === 1 ? gs[0] : `Greens ${list(gs.map(short))}`;

export function deaconFindings(opts: {
  now: TestRow[]; // the chosen days
  before: TestRow[]; // the same number of days just before
  soilReadings: ReadingRow[]; // readings of the soil tests in `now`
  targets: Target[];
  days: number;
  allGreens: string[]; // greens Deacon has ever tested
  lastTest: string | null; // ISO
}): Finding[] {
  const { now, before, targets, days } = opts;
  const out: Finding[] = [];
  const target = new Map(targets.map((t) => [t.metric, t]));
  const of = (ts: TestRow[], k: TestRow["kind"]) => ts.filter((t) => t.kind === k);
  const greens = (ts: TestRow[]) => groupBy(ts.filter((t) => t.surface_name?.startsWith("Green")), (t) => t.surface_name!);
  const period = days === 1 ? "today" : `the last ${days} days`;

  const roll = of(now, "roll"), rollB = of(before, "roll");
  const soil = of(now, "soil"), soilB = of(before, "soil");
  const drop = of(now, "drop"), dropB = of(before, "drop");
  const clip = of(now, "clipping_yield"), clipB = of(before, "clipping_yield");

  if (!now.length) {
    out.push({
      tone: "warn",
      topic: "Testing",
      title: `No tests in ${period}`,
      detail: opts.lastTest
        ? `The last test Deacon has is from ${new Date(opts.lastTest).toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Check that the daily pull ran and that the crew is still testing.`
        : "Nothing has been copied from Deacon yet.",
    });
    return out;
  }

  // ---- Green speed ----
  const sp = stat(roll, "green_speed_in"), spB = stat(rollB, "green_speed_in");
  const tSp = target.get("GreenSpeed");
  if (sp.avg != null) {
    const within = tSp ? roll.filter((t) => t.green_speed_in != null && t.green_speed_in >= (tSp.low ?? -1e9) && t.green_speed_in <= (tSp.high ?? 1e9)).length : 0;
    const change = spB.avg != null ? sp.avg - spB.avg : null;
    const range = tSp && tSp.low != null && tSp.high != null ? `${feetInches(tSp.low)} to ${feetInches(tSp.high)}` : null;
    const short_ = tSp?.low != null ? tSp.low - sp.avg : 0;
    out.push({
      tone: !range ? "info" : short_ > 6 ? "warn" : short_ > 0 ? "info" : "ok",
      topic: "Speed",
      title:
        `Greens averaged ${feetInches(sp.avg)}` +
        (range ? `, ${short_ > 0 ? `${Math.round(short_)} in under` : "within"} the ${range} target` : ""),
      detail:
        `${roll.length} roll tests in ${period}` +
        (range ? `; ${pct(within, sp.n)}% were on target` : "") +
        (change != null && Math.abs(change) >= 2
          ? `. That is ${Math.round(Math.abs(change))} in ${change > 0 ? "faster" : "slower"} than the ${days} days before (${feetInches(spB.avg)}).`
          : change != null
            ? `. About the same as the ${days} days before.`
            : "."),
    });
  }

  // Slow and fast greens: 6+ inches off the course average.
  const gRoll = greens(roll);
  if (sp.avg != null && gRoll.size >= 6) {
    const dev = [...gRoll.entries()]
      .map(([g, ts]) => ({ g, v: mean(ts.map((t) => t.green_speed_in))! }))
      .filter((x) => x.v != null);
    const slow = dev.filter((x) => x.v <= sp.avg! - 6).sort((a, b) => a.v - b.v);
    const fast = dev.filter((x) => x.v >= sp.avg! + 6).sort((a, b) => b.v - a.v);
    if (slow.length || fast.length)
      out.push({
        tone: "info",
        topic: "Speed",
        title: [
          slow.length ? `${greensLabel(slow.map((x) => x.g))} ${slow.length === 1 ? "is" : "are"} running slow` : "",
          fast.length ? `${greensLabel(fast.map((x) => x.g))} ${fast.length === 1 ? "is" : "are"} running fast` : "",
        ].filter(Boolean).join("; "),
        detail:
          [...slow, ...fast].map((x) => `${x.g} ${feetInches(x.v)}`).join(", ") +
          ` against a course average of ${feetInches(sp.avg)}. A green 6 in or more off the rest is worth a look at mowing height, rolling and moisture there.`,
      });
  }

  // ---- Roll quality: smoothness and trueness (lower is better) ----
  const sm = stat(roll, "smoothness"), smB = stat(rollB, "smoothness");
  const tr = stat(roll, "trueness"), trB = stat(rollB, "trueness");
  if (sm.avg != null && smB.avg != null && tr.avg != null && trB.avg != null) {
    const dSm = (sm.avg - smB.avg) / smB.avg, dTr = (tr.avg - trB.avg) / trB.avg;
    if (Math.abs(dSm) >= 0.4 && Math.abs(dTr) >= 0.4 && Math.sign(dSm) === Math.sign(dTr))
      out.push({
        tone: "warn",
        topic: "Roll quality",
        title: `Smoothness and trueness ${dSm < 0 ? "improved" : "worsened"} sharply: ${pct(Math.abs(sm.avg - smB.avg), smB.avg)}% and ${pct(Math.abs(tr.avg - trB.avg), trB.avg)}%`,
        detail: `Smoothness went from ${fmt(smB.avg, 2)} to ${fmt(sm.avg, 2)} and trueness from ${fmt(trB.avg, 2)} to ${fmt(tr.avg, 2)} (lower is better). A change this large in both at once is either a real change on the greens (topdressing, rolling, overseeding) or a change in how the GS3 is used. Worth confirming with the superintendent.`,
      });
  }
  if (gRoll.size >= 6 && tr.avg != null) {
    const worst = [...gRoll.entries()]
      .map(([g, ts]) => ({ g, tr: mean(ts.map((t) => t.trueness)), sm: mean(ts.map((t) => t.smoothness)) }))
      .filter((x) => x.tr != null && x.tr >= tr.avg! * 1.3)
      .sort((a, b) => b.tr! - a.tr!)
      .slice(0, 4);
    if (worst.length)
      out.push({
        tone: "info",
        topic: "Roll quality",
        title: `Least true roll: ${greensLabel(worst.map((x) => x.g))}`,
        detail: `Trueness ${worst.map((x) => `${short(x.g)} ${fmt(x.tr, 2)}`).join(", ")} against ${fmt(tr.avg, 2)} for the course (lower is truer). Balls wander more on these greens.`,
      });
  }

  // ---- Firmness ----
  const fi = stat(drop, "firmness"), fiB = stat(dropB, "firmness");
  const tFi = target.get("Firmness");
  if (fi.avg != null) {
    const off = tFi && ((tFi.high != null && fi.avg > tFi.high) || (tFi.low != null && fi.avg < tFi.low));
    const gDrop = greens(drop);
    const firm = tFi?.high != null
      ? [...gDrop.entries()].map(([g, ts]) => ({ g, v: mean(ts.map((t) => t.firmness))! })).filter((x) => x.v > tFi.high!).sort((a, b) => b.v - a.v)
      : [];
    out.push({
      tone: off ? "warn" : firm.length ? "info" : "ok",
      topic: "Firmness",
      title: `Firmness averaged ${fmt(fi.avg, 3)}${tFi?.low != null && tFi.high != null ? `, ${off ? "outside" : "inside"} the ${fmt(tFi.low, 2)} to ${fmt(tFi.high, 2)} target` : ""}`,
      detail:
        `${drop.length} drop tests on ${gDrop.size} greens` +
        (fiB.avg != null ? ` (${fmt(fiB.avg, 3)} the ${days} days before)` : "") +
        "." +
        (firm.length ? ` Firmer than target: ${firm.map((x) => `${short(x.g)} ${fmt(x.v, 3)}`).join(", ")}.` : ""),
    });
  }

  // ---- Moisture ----
  const mo = stat(soil, "moisture_pct"), moB = stat(soilB, "moisture_pct");
  const te = stat(soil, "temperature_f");
  if (mo.avg != null) {
    const tMo = target.get("SoilMoisture");
    const change = moB.avg != null ? mo.avg - moB.avg : null;
    out.push({
      tone: "ok",
      topic: "Moisture",
      title: `Greens averaged ${fmt(mo.avg, 1)}% moisture${change != null && Math.abs(change) >= 1 ? `, ${change > 0 ? "up" : "down"} ${fmt(Math.abs(change), 1)} points` : ", steady"}`,
      detail:
        `${soil.length} soil tests in ${period}` +
        (te.avg != null ? `, soil at ${fmt(te.avg, 0)}°F` : "") +
        (moB.avg != null ? `. The ${days} days before: ${fmt(moB.avg, 1)}%.` : ".") +
        (tMo?.low != null && tMo.high != null ? ` Deacon's target range is ${tMo.low}% to ${tMo.high}%, too wide to flag anything; Spectre compares greens with each other instead.` : ""),
    });

    // Wet and dry greens: 2.5+ points off the course average.
    const gSoil = greens(soil);
    const dev = [...gSoil.entries()].map(([g, ts]) => ({ g, v: mean(ts.map((t) => t.moisture_pct))!, sal: mean(ts.map((t) => t.salinity_ds_m)) }));
    const wet = dev.filter((x) => x.v >= mo.avg! + 2.5).sort((a, b) => b.v - a.v);
    const dry = dev.filter((x) => x.v <= mo.avg! - 2.5).sort((a, b) => a.v - b.v);
    if (wet.length || dry.length) {
      const slowWet = sp.avg != null ? wet.filter((x) => {
        const s = gRoll.get(x.g);
        const v = s ? mean(s.map((t) => t.green_speed_in)) : null;
        return v != null && v < sp.avg! - 3;
      }) : [];
      out.push({
        tone: "info",
        topic: "Moisture",
        title: [
          wet.length ? `Wettest: ${greensLabel(wet.map((x) => x.g))}` : "",
          dry.length ? `Driest: ${greensLabel(dry.map((x) => x.g))}` : "",
        ].filter(Boolean).join(" · "),
        detail:
          [...wet, ...dry].map((x) => `${short(x.g)} ${fmt(x.v, 1)}%`).join(", ") +
          ` against ${fmt(mo.avg, 1)}% for the course.` +
          (slowWet.length ? ` ${greensLabel(slowWet.map((x) => x.g))} ${slowWet.length === 1 ? "is" : "are"} also among the slower greens, which fits a green holding extra water.` : ""),
      });
    }

    // Uneven greens: big spread between the ~5 spots of one test.
    const spread = new Map<string, number>();
    for (const [id, rs] of groupBy(opts.soilReadings, (r) => r.test_id)) {
      const v = rs.map((r) => r.moisture_pct).filter((x): x is number => x != null);
      if (v.length >= 3) spread.set(id, Math.max(...v) - Math.min(...v));
    }
    const perGreen = [...gSoil.entries()]
      .map(([g, ts]) => ({ g, s: mean(ts.map((t) => spread.get(t.id) ?? null)) }))
      .filter((x): x is { g: string; s: number } => x.s != null);
    const sorted = perGreen.map((x) => x.s).sort((a, b) => a - b);
    const typical = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
    // A green stands out when its spots differ half again as much as a typical green's, and by 8+ points.
    const uneven = typical == null || perGreen.length < 6
      ? []
      : perGreen.filter((x) => x.s >= Math.max(8, typical * 1.5)).sort((a, b) => b.s - a.s);
    if (uneven.length)
      out.push({
        tone: "warn",
        topic: "Moisture",
        title: `Uneven moisture on ${greensLabel(uneven.map((x) => x.g))}`,
        detail: `Within one test, the spots on ${uneven.length === 1 ? "this green" : "these greens"} differ by ${uneven.map((x) => `${fmt(x.s, 0)} points on ${short(x.g)}`).join(", ")} on average, against about ${fmt(typical, 0)} points on a typical green here. Look for dry spots or a head that isn't covering; the GPS points on each test show where.`,
      });
  }

  // ---- Salinity ----
  const sa = stat(soil, "salinity_ds_m"), saB = stat(soilB, "salinity_ds_m");
  if (sa.avg != null) {
    const tSa = target.get("SoilSalinity");
    const high = tSa?.high != null && sa.avg > tSa.high;
    const rising = saB.avg != null && saB.avg > 0 && (sa.avg - saB.avg) / saB.avg >= 0.2;
    out.push({
      tone: high ? "bad" : rising ? "warn" : "ok",
      topic: "Salinity",
      title: `Salinity ${fmt(sa.avg, 2)} dS/m${high ? ", above target" : rising ? ", rising" : ", low"}`,
      detail:
        (saB.avg != null ? `${fmt(saB.avg, 2)} the ${days} days before. ` : "") +
        (high
          ? "Above Deacon's target: worth a flush or a look at the irrigation water."
          : rising
            ? "Still low, but up 20% or more. Watch it if rain stays light."
            : "Well below levels that stress turf."),
    });
  }

  // ---- Growth: clipping yield ----
  const cy = stat(clip, "clipping_yield"), cyB = stat(clipB, "clipping_yield");
  if (cy.avg != null) {
    const unit = clip.find((t) => t.clipping_yield_unit)?.clipping_yield_unit ?? "";
    const perEntry = (ts: TestRow[]) => {
      const days_ = groupBy(ts, (t) => t.tested_at.slice(0, 10));
      return days_.size ? ts.length / days_.size : 0;
    };
    const nNow = perEntry(clip), nB = perEntry(clipB);
    // Too few entries on either side and a jump says little.
    const jump = cyB.avg != null && cyB.avg > 0 && clip.length >= 5 && clipB.length >= 5 ? cy.avg / cyB.avg : null;
    out.push({
      tone: jump != null && (jump >= 2 || jump <= 0.5) ? "warn" : "info",
      topic: "Growth",
      title: `Clipping yield ${fmt(cy.avg, 1)} ${unit} per green${jump != null && (jump >= 2 || jump <= 0.5) ? `, ${jump >= 2 ? `${fmt(jump, 1)} times` : "half"} the ${days} days before` : ""}`,
      detail:
        `${clip.length} green entries in ${period}` +
        (cyB.avg != null ? ` (${fmt(cyB.avg, 1)} ${unit} before)` : "") +
        "." +
        (nB && Math.abs(nNow - nB) >= 4
          ? ` The crew now weighs about ${Math.round(nNow)} greens per mowing instead of ${Math.round(nB)}, so part of the change may be which greens are sampled.`
          : "") +
        (jump != null && jump >= 2 ? " More growth can mean slower greens; check it against the speed trend and any growth regulator schedule." : ""),
    });
  }

  // ---- Testing coverage ----
  const testedRoll = new Set(roll.map((t) => t.surface_name));
  const testedSoil = new Set(soil.map((t) => t.surface_name));
  const greensOnly = opts.allGreens.filter((g) => g.startsWith("Green"));
  const missedRoll = greensOnly.filter((g) => !testedRoll.has(g));
  const missedSoil = greensOnly.filter((g) => !testedSoil.has(g));
  const thin = [...gRoll.entries()].filter(([, ts]) => ts.length < Math.max(2, days / 10)).map(([g]) => g);
  if (missedRoll.length || missedSoil.length || thin.length)
    out.push({
      tone: "info",
      topic: "Testing",
      title: missedRoll.length || missedSoil.length
        ? `Not tested in ${period}: ${greensLabel([...new Set([...missedRoll, ...missedSoil])])}`
        : `Few roll tests on ${greensLabel(thin)}`,
      detail:
        (missedRoll.length ? `No roll test: ${list(missedRoll.map(short))}. ` : "") +
        (missedSoil.length ? `No soil test: ${list(missedSoil.map(short))}. ` : "") +
        (thin.length ? `Only one or two roll tests: ${list(thin.map(short))}. ` : "") +
        "Findings on these greens rest on little data.",
    });

  // ---- Targets that don't fit ----
  const tTe = target.get("SoilTemperature");
  if (te.avg != null && tTe?.high != null) {
    const over = soil.filter((t) => t.temperature_f != null && t.temperature_f > tTe.high!).length;
    if (pct(over, te.n) >= 60)
      out.push({
        tone: "info",
        topic: "Targets",
        title: "Deacon's soil temperature target doesn't fit this course",
        detail: `${pct(over, te.n)}% of readings were above Deacon's ${tTe.low}–${tTe.high}°F target. That range suits cool-season grass; for warm-season greens it flags almost every reading. Updating the targets in Deacon would make its own charts more useful.`,
      });
  }

  const order = { bad: 0, warn: 1, info: 2, ok: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
