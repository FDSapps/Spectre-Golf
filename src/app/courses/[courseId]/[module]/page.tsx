import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { findModule } from "@/lib/modules";
import {
  SectionCards,
  type Attention,
  type SectionCard,
} from "@/components/SectionCards";
import { WeatherHistory } from "@/components/WeatherHistory";
import { supabaseAdmin } from "@/lib/supabase";
import { unitsFor, weatherHistory } from "@/lib/weather";

export const dynamic = "force-dynamic";

// One course module (Intelligence, Weather, ...): its cards on the left and
// the chosen card's details on the right. No data source is connected yet,
// so each card says what it will hold and where that comes from.
export default async function ModulePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; module: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { courseId, module: slug } = await params;
  const { section } = await searchParams;
  const mod = findModule(slug);
  if (!mod) notFound();
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (!access.modules)
    redirect(
      access.overview
        ? `/courses/${courseId}`
        : access.chat
          ? `/courses/${courseId}/chat`
          : "/",
    );

  const cards: SectionCard[] = mod.cards.map((c, i) => ({
    id: String(i + 1),
    title: c.title,
    pill: { label: "No data yet", tone: "wait" },
    facts: c.facts.map((k) => ({ k, v: null })),
    more: "What it will show ›",
    groups: [],
    chips: [
      { title: "What it will show", items: c.details },
      { title: "Comes from", items: mod.sources },
    ],
    note: `This card fills in by itself once ${mod.sources.length === 1 ? "that source is" : "those sources are"} connected.`,
    actions: [
      { label: "See data sources", href: `/courses/${courseId}?section=data` },
    ],
  }));

  // Weather: a full daily history card, above Rain and ET balance.
  if (mod.key === "weather") {
    const at = cards.findIndex((c) => c.title === "Rain and ET balance");
    cards.splice(at < 0 ? cards.length : at, 0, await historyCard(courseId));
  }

  const attention: Attention[] = [
    {
      title: "No data connected yet",
      detail: `${mod.label} fills in from: ${mod.sources.join(", ")}.`,
      tone: "info",
      go: { label: "See sources", href: `/courses/${courseId}?section=data` },
    },
  ];

  return (
    <div className="px-4 py-6 md:px-6">
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">{mod.label}</h1>
        <p className="text-[var(--ink-3)]">{mod.blurb}</p>
      </div>
      <SectionCards attention={attention} cards={cards} initial={section} />
    </div>
  );
}

async function historyCard(courseId: string): Promise<SectionCard> {
  const { data: c } = await supabaseAdmin()
    .from("courses")
    .select("latitude, longitude, timezone, country")
    .eq("id", courseId)
    .maybeSingle();
  const base: SectionCard = {
    id: "history",
    title: "Weather history",
    pill: { label: "Last 12 months", tone: "ok" },
    facts: [],
    more: "By week ›",
    groups: [],
  };
  if (c?.latitude == null || c?.longitude == null)
    return {
      ...base,
      pill: { label: "Needs map location", tone: "wait" },
      note: "Add the course's coordinates in Course details to see its weather history.",
      actions: [
        {
          label: "Course details",
          href: `/courses/${courseId}?section=details&edit=1`,
        },
      ],
    };
  const units = unitsFor(c.country);
  try {
    const weeks = await weatherHistory({
      lat: c.latitude,
      lng: c.longitude,
      timezone: c.timezone || "UTC",
      units,
    });
    return {
      ...base,
      note: "Modelled weather for the course's location. Fog is reported or likely (near-saturated air, light wind). Hail shows only when storms with hail are reported. An on-site station will replace this once connected.",
      extra: <WeatherHistory key="wx" weeks={weeks} units={units} />,
    };
  } catch (e) {
    console.error("weather history", e);
    return {
      ...base,
      pill: { label: "Unavailable", tone: "warn" },
      note: "The weather service didn't answer. Try again in a few minutes.",
    };
  }
}
