import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { findModule } from "@/lib/modules";
import { SectionCards, type Attention, type SectionCard } from "@/components/SectionCards";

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
  if (!access.modules) redirect(access.overview ? `/courses/${courseId}` : access.chat ? `/courses/${courseId}/chat` : "/");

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
    actions: [{ label: "See data sources", href: `/courses/${courseId}?section=data` }],
  }));

  const attention: Attention[] = [
    {
      title: "No data connected yet",
      detail: `${mod.label} fills in from: ${mod.sources.join(", ")}.`,
      tone: "info",
      go: { label: "See sources", href: `/courses/${courseId}?section=data` },
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
      <div className="mb-4">
        <h1 className="text-[22px] font-bold">{mod.label}</h1>
        <p className="text-[var(--ink-3)]">{mod.blurb}</p>
      </div>
      <SectionCards attention={attention} cards={cards} initial={section} />
    </div>
  );
}
