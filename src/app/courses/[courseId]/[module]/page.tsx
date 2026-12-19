import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { findModule } from "@/lib/modules";
import {
  SectionCards,
  type Attention,
  type SectionCard,
} from "@/components/SectionCards";
import {
  BalanceTable,
  HistoryTable,
  OutlookTable,
  TodayTable,
  WxTable,
} from "@/components/WeatherTables";
import { supabaseAdmin } from "@/lib/supabase";
import { unitsFor, weatherData, type WeatherData } from "@/lib/weather";
import { greenTestCards } from "@/lib/green-tests";
import { turflogicCards } from "@/lib/turflogic-cards";
import { pogoCards } from "@/lib/pogo-cards";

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

  let cards: SectionCard[] = mod.cards.map((c, i) => ({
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

  // Weather: every card shows the same kind of table (a line per hour, day
  // or week), plus a full history card above Rain and ET balance.
  if (mod.key === "weather") cards = await weatherCards(courseId);

  // Intelligence: Turfscores (Turflogic), POGO moisture readings, then green
  // tests (USGA Deacon), come first once any exist.
  let tested = false;
  if (mod.key === "intelligence") {
    const { data: c } = await supabaseAdmin()
      .from("courses")
      .select("timezone")
      .eq("id", courseId)
      .maybeSingle();
    const [turf, pogo, green] = await Promise.all([
      turflogicCards(courseId),
      pogoCards(courseId, c?.timezone || "UTC"),
      greenTestCards(courseId, c?.timezone || "UTC"),
    ]);
    tested = turf.length + pogo.length + green.length > 0;
    cards = [...turf, ...pogo, ...green, ...cards];
  }

  const attention: Attention[] = tested ? [] : [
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

const STATION_CARDS: { title: string; cols: string[] }[] = [
  {
    title: "Leaf wetness",
    cols: ["Night", "Wet from", "Dried at", "Hours wet", "Dew point"],
  },
  {
    title: "Disease weather",
    cols: ["Day", "Dollar spot", "Brown patch", "Pythium", "Model"],
  },
  {
    title: "Lightning and frost",
    cols: [
      "Day",
      "Lightning within 10 mi",
      "Frost risk",
      "Heat stress",
      "Alerts",
    ],
  },
];

async function weatherCards(courseId: string): Promise<SectionCard[]> {
  const { data: c } = await supabaseAdmin()
    .from("courses")
    .select("latitude, longitude, timezone, country")
    .eq("id", courseId)
    .maybeSingle();
  const units = unitsFor(c?.country ?? null);
  let wx: WeatherData | null = null;
  let problem: string | null = null;
  if (c?.latitude == null || c?.longitude == null)
    problem =
      "Add the course's coordinates in Course details to see its weather.";
  else
    try {
      wx = await weatherData({
        lat: c.latitude,
        lng: c.longitude,
        timezone: c.timezone || "UTC",
        units,
      });
    } catch (e) {
      console.error("weather", e);
      problem =
        "The weather service didn't answer. Try again in a few minutes.";
    }

  const card = (
    id: string,
    title: string,
    pill: SectionCard["pill"],
    extra: React.ReactNode,
  ): SectionCard => ({
    id,
    title,
    pill:
      problem && !id.startsWith("st-")
        ? { label: "Unavailable", tone: "wait" }
        : pill,
    facts: [],
    groups: [],
    note: id.startsWith("st-")
      ? undefined
      : (problem ??
        "Modelled weather for the course's location, until its own weather station is connected."),
    actions:
      problem && c?.latitude == null && !id.startsWith("st-")
        ? [
            {
              label: "Course details",
              href: `/courses/${courseId}?section=details&edit=1`,
            },
          ]
        : undefined,
    extra: problem && !id.startsWith("st-") ? undefined : extra,
  });

  const now = wx?.today.filter((h) => !h.forecast).at(-1);
  const week = wx?.weeks[0];
  const dp = units === "us" ? 2 : 1;
  const bal = week ? week.rain - week.et : 0;
  const rainUnit = units === "us" ? "in" : "mm";

  return [
    card(
      "today",
      "Today",
      now?.temp != null
        ? { label: `${now.temp}° now`, tone: "acc" }
        : { label: "Today", tone: "acc" },
      wx && <TodayTable key="today" hours={wx.today} units={units} />,
    ),
    card(
      "outlook",
      "5-day outlook",
      { label: "Next 5 days", tone: "acc" },
      wx && <OutlookTable key="outlook" days={wx.outlook} units={units} />,
    ),
    card(
      "history",
      "Weather history",
      { label: "Last 12 months", tone: "ok" },
      wx && <HistoryTable key="history" weeks={wx.weeks} units={units} />,
    ),
    card(
      "balance",
      "Rain and ET balance",
      week
        ? {
            label: `This week ${bal >= 0 ? "+" : "−"}${Math.abs(bal).toFixed(dp)} ${rainUnit}`,
            tone: bal >= 0 ? "ok" : "warn",
          }
        : { label: "No data yet", tone: "wait" },
      wx && <BalanceTable key="balance" weeks={wx.weeks} units={units} />,
    ),
    ...STATION_CARDS.map((s, i) => ({
      ...card(
        `st-${i}`,
        s.title,
        { label: "Needs weather station", tone: "wait" },
        <WxTable
          key={s.title}
          cols={s.cols}
          empty="Fills in once the course's on-site weather station is connected."
        />,
      ),
      actions: [
        {
          label: "See data sources",
          href: `/courses/${courseId}?section=data`,
        },
      ],
    })),
  ];
}
