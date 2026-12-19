import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import type { SectionCard } from "@/components/SectionCards";

// Intelligence cards from Turflogic: the latest Turfscores by surface and
// hole, stress levels, the history of flights, soil moisture surveys and
// prescriptions. Turfscores are Turflogic's own: these cards show the
// numbers as sent and the change between flights, nothing more.

type Surface = "overall" | "teebox" | "fairway" | "rough" | "green";
type Scores = Partial<Record<Surface, number | null>>;
type Block = {
  turfscore?: Scores;
  stress_percent?: Partial<Record<"healthy" | "visible" | "invisible" | "unhealthy", Scores>>;
};
type Flight = {
  flight_id: number;
  flight_date: string;
  scores: Block | null;
  holes: (Block & { hole_number: number })[] | null;
};

const SURFACES: [Surface, string][] = [
  ["overall", "Overall"],
  ["teebox", "Tees"],
  ["fairway", "Fairways"],
  ["rough", "Rough"],
  ["green", "Greens"],
];
const STRESS: ["healthy" | "visible" | "invisible" | "unhealthy", string][] = [
  ["healthy", "Healthy"],
  ["visible", "Visible stress"],
  ["invisible", "Invisible stress"],
  ["unhealthy", "Unhealthy"],
];

const nice = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const num = (v: number | null | undefined) => (v == null ? "–" : String(Math.round(v)));
const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v)}%`);
const change = (now?: number | null, before?: number | null) =>
  now == null || before == null ? "" : now === before ? " (no change)" : ` (${now > before ? "+" : "−"}${Math.abs(Math.round(now - before))})`;

const NOTE =
  "Turfscores and stress levels come from Turflogic's drone flights. Compare this course with its own earlier flights, not with other courses.";

export async function turflogicCards(courseId: string): Promise<SectionCard[]> {
  const admin = supabaseAdmin();
  const [{ data: fRows }, { data: sRows }, { data: pRows }] = await Promise.all([
    admin
      .from("turflogic_flights")
      .select("flight_id, flight_date, scores, holes")
      .eq("course_id", courseId)
      .not("scores", "is", null)
      .order("flight_date", { ascending: false })
      .limit(200),
    admin
      .from("turflogic_moisture_surveys")
      .select("survey_date, pass_number, area_sq_ft, layers")
      .eq("course_id", courseId)
      .order("survey_date", { ascending: false })
      .limit(30),
    admin
      .from("turflogic_prescriptions")
      .select("name, product_name, rate, unit, area_count, total_area_sq_ft, updated_at")
      .eq("course_id", courseId)
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);
  const flights = (fRows ?? []) as Flight[];
  const cards: SectionCard[] = [];

  if (flights.length) {
    const [last, prev] = flights;
    const ts = last.scores?.turfscore ?? {};
    const before = prev?.scores?.turfscore ?? {};
    const prevHoles = new Map((prev?.holes ?? []).map((h) => [h.hole_number, h]));
    const holes = [...(last.holes ?? [])].sort((a, b) => a.hole_number - b.hole_number);

    cards.push({
      id: "turfscore",
      title: "Turfscore",
      subtitle: `Turflogic flight, ${nice(last.flight_date)}`,
      pill: { label: `Course ${num(ts.overall)}`, tone: "acc" },
      facts: [
        { k: "Course", v: `${num(ts.overall)}${change(ts.overall, before.overall)}` },
        { k: "Flight", v: nice(last.flight_date) },
        { k: "Previous", v: prev ? nice(prev.flight_date) : "First flight" },
      ],
      more: "By hole ›",
      groups: [
        {
          title: `By surface${prev ? `, change since ${nice(prev.flight_date)}` : ""}`,
          fields: SURFACES.map(([k, label]) => ({ k: label, v: `${num(ts[k])}${change(ts[k], before[k])}` })),
        },
      ],
      tables: [
        {
          title: "By hole",
          head: ["Hole", ...SURFACES.map(([, l]) => l)],
          rows: holes.map((h) => {
            const p = prevHoles.get(h.hole_number)?.turfscore ?? {};
            return [
              String(h.hole_number),
              ...SURFACES.map(([k]) => `${num(h.turfscore?.[k])}${change(h.turfscore?.[k], p[k])}`),
            ];
          }),
          empty: "No hole scores in this flight.",
        },
      ],
      note: NOTE,
    });

    const sp = last.scores?.stress_percent ?? {};
    cards.push({
      id: "turf-stress",
      title: "Stress levels",
      subtitle: `Share of each surface, ${nice(last.flight_date)}`,
      pill: { label: `${pct(sp.unhealthy?.overall)} unhealthy`, tone: "acc" },
      facts: STRESS.map(([k, label]) => ({ k: label, v: pct(sp[k]?.overall) })),
      more: "Details ›",
      groups: [],
      tables: [
        {
          title: "By surface",
          head: ["", ...SURFACES.map(([, l]) => l)],
          rows: STRESS.map(([k, label]) => [label, ...SURFACES.map(([s]) => pct(sp[k]?.[s]))]),
        },
        {
          title: "By hole (whole hole)",
          head: ["Hole", ...STRESS.map(([, l]) => l)],
          rows: holes.map((h) => [
            String(h.hole_number),
            ...STRESS.map(([k]) => pct(h.stress_percent?.[k]?.overall)),
          ]),
          empty: "No hole stress levels in this flight.",
        },
      ],
      note: NOTE,
    });

    cards.push({
      id: "turf-history",
      title: "Turfscore history",
      subtitle: `${flights.length} ${flights.length === 1 ? "flight" : "flights"}, newest first`,
      pill: { label: `Since ${nice(flights[flights.length - 1].flight_date)}`, tone: "acc" },
      facts: [
        { k: "Flights", v: String(flights.length) },
        { k: "Latest", v: nice(last.flight_date) },
      ],
      more: "All flights ›",
      groups: [],
      tables: [
        {
          title: "Each flight",
          head: ["Flight", ...SURFACES.map(([, l]) => l), "Unhealthy"],
          rows: flights.map((f) => [
            nice(f.flight_date),
            ...SURFACES.map(([k]) => num(f.scores?.turfscore?.[k])),
            pct(f.scores?.stress_percent?.unhealthy?.overall),
          ]),
        },
      ],
      note: NOTE,
    });
  }

  const surveys = (sRows ?? []) as {
    survey_date: string | null;
    pass_number: number | null;
    area_sq_ft: number | null;
    layers: { name: string | null }[] | null;
  }[];
  if (surveys.length)
    cards.push({
      id: "turf-moisture",
      title: "Soil moisture surveys",
      subtitle: "Turflogic (METOS)",
      pill: { label: `${surveys.length} ${surveys.length === 1 ? "survey" : "surveys"}`, tone: "acc" },
      facts: [{ k: "Latest", v: surveys[0].survey_date ? nice(surveys[0].survey_date) : null }],
      more: "Surveys ›",
      groups: [],
      tables: [
        {
          title: "Surveys",
          head: ["Date", "Pass", "Acres", "Layers"],
          rows: surveys.map((s) => [
            s.survey_date ? nice(s.survey_date) : "–",
            s.pass_number == null ? "–" : String(s.pass_number),
            s.area_sq_ft == null ? "–" : (s.area_sq_ft / 43560).toFixed(1),
            (s.layers ?? []).map((l) => l.name).filter(Boolean).join(", ") || "Incomplete layer set",
          ]),
        },
      ],
      note: "Relative water content is scaled within each survey, so it isn't a moisture percentage and surveys can't be compared by it.",
    });

  const rx = (pRows ?? []) as {
    name: string | null;
    product_name: string | null;
    rate: number | null;
    unit: string | null;
    area_count: number | null;
    total_area_sq_ft: number | null;
    updated_at: string | null;
  }[];
  if (rx.length)
    cards.push({
      id: "turf-prescriptions",
      title: "Prescriptions",
      subtitle: "Application plans made in Turflogic",
      pill: { label: `${rx.length}`, tone: "acc" },
      facts: [{ k: "Latest", v: rx[0].name }],
      more: "All ›",
      groups: [],
      tables: [
        {
          title: "Prescriptions",
          head: ["Name", "Product", "Rate", "Areas", "Acres", "Updated"],
          rows: rx.map((p) => [
            p.name ?? "–",
            p.product_name ?? "–",
            p.rate == null ? "–" : `${p.rate} ${p.unit ?? ""}`.trim(),
            p.area_count == null ? "–" : String(p.area_count),
            p.total_area_sq_ft == null ? "–" : (p.total_area_sq_ft / 43560).toFixed(2),
            p.updated_at ? nice(p.updated_at.slice(0, 10)) : "–",
          ]),
        },
      ],
    });

  return cards;
}
