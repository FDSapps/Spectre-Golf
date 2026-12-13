import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import { isValidTimeZone, courseDate } from "@/lib/timezones";
import { DATA_SOURCES } from "@/lib/course-sections";
import { AppShell } from "@/components/shell/AppShell";
import { SectionCards, type Attention, type SectionCard, type Tone } from "@/components/SectionCards";
import { AddClientForm } from "@/components/AddClientForm";
import { CourseForm } from "@/components/CourseForm";
import { createCourseAction, renameClientAction } from "./actions";

export const dynamic = "force-dynamic";

type Course = {
  id: string;
  name: string;
  country: string | null;
  holes: number | null;
  timezone: string | null;
  organization_id: string | null;
  created_at: string;
};
type Member = { course_id: string; role: CourseRole; status: "invited" | "active" | "deactivated"; person: { full_name: string } | null };
type Client = { id: string; name: string; created_at: string };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const ROLE_ORDER: CourseRole[] = ["superintendent", "assistant", "owner_gm", "crew"];
const NO_CLIENT = "no-client";

// Spectre staff: every course as a card, or every client (an owner,
// ownership group or management company) as a card. Picking a card opens
// everything about it beside the cards.
export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ view?: string; section?: string }> }) {
  const me = await getMe();
  if (!me?.isStaff) redirect("/");
  const { view: rawView, section } = await searchParams;
  const view = rawView === "clients" ? "clients" : "courses";

  const db = await supabaseForUser();
  const [{ data: clientRows }, { data: courseRows }, { data: memberRows }] = await Promise.all([
    db.from("organizations").select("id, name, created_at").order("name"),
    db.from("courses").select("id, name, country, holes, timezone, organization_id, created_at").order("name"),
    db
      .from("course_members")
      .select("course_id, role, status, person:people!course_members_person_id_fkey(full_name)")
      .neq("status", "deactivated"),
  ]);
  const clients = (clientRows ?? []) as Client[];
  const courses = (courseRows ?? []) as Course[];
  const members = (memberRows ?? []) as unknown as Member[];
  const clientOf = (c: Course) => clients.find((o) => o.id === c.organization_id) ?? null;
  const membersOf = (courseId: string) => members.filter((m) => m.course_id === courseId);
  const loose = courses.filter((c) => !clientOf(c));

  const cards: SectionCard[] =
    view === "courses"
      ? [
          ...courses.map((c) => courseCard(c, clientOf(c), membersOf(c.id))),
          {
            id: "add",
            variant: "add",
            title: "+ Add a course",
            pill: { label: "", tone: "acc" },
            facts: [],
            groups: [],
            extra: (
              <CourseForm key="add" action={createCourseAction} clients={clients} withSuperintendent submitLabel="Create course" pendingLabel="Creating…" />
            ),
          },
        ]
      : [
          ...clients.map((o) => clientCard(o, courses.filter((c) => c.organization_id === o.id), members, clients)),
          ...(loose.length ? [clientCard({ id: NO_CLIENT, name: "Courses without a client", created_at: "" }, loose, members, clients)] : []),
          {
            id: "add",
            variant: "add",
            title: "+ Add a client",
            pill: { label: "", tone: "acc" },
            facts: [],
            groups: [],
            note: "An owner, ownership group or management company. A client can have one course or many.",
            extra: <AddClientForm key="add" />,
          },
        ];

  const attention: Attention[] = [];
  const noSuper = courses.filter((c) => !membersOf(c.id).some((m) => m.role === "superintendent"));
  const badTz = courses.filter((c) => !tzOk(c.timezone));
  if (noSuper.length)
    attention.push({
      title: `${plural(noSuper.length, "course")} without a superintendent`,
      detail: noSuper.map((c) => c.name).join(", "),
      tone: "bad",
      go: view === "courses" ? { label: "See", section: noSuper[0].id } : { label: "See", href: `/clients?section=${noSuper[0].id}` },
    });
  if (badTz.length)
    attention.push({
      title: `${plural(badTz.length, "course")} without a time zone`,
      detail: badTz.map((c) => c.name).join(", "),
      tone: "warn",
      go: { label: "Fix", href: `/courses/${badTz[0].id}/settings` },
    });
  if (loose.length && clients.length)
    attention.push({
      title: `${plural(loose.length, "course")} without a client`,
      detail: loose.map((c) => c.name).join(", "),
      tone: "warn",
      go: view === "clients" ? { label: "See", section: NO_CLIENT } : { label: "See", href: `/clients?view=clients&section=${NO_CLIENT}` },
    });

  const toolbar = (
    <div key="toolbar" className="flex flex-wrap items-center gap-3">
      <nav className="seg" aria-label="Show">
        <Link href="/clients" aria-current={view === "courses" ? "page" : undefined}>
          Courses <span className="mono ml-1.5 text-xs opacity-70">{courses.length}</span>
        </Link>
        <Link href="/clients?view=clients" aria-current={view === "clients" ? "page" : undefined}>
          Clients and groups <span className="mono ml-1.5 text-xs opacity-70">{clients.length}</span>
        </Link>
      </nav>
      <span className="text-xs text-[var(--ink-3)]">
        {view === "courses" ? "Each golf course on its own." : "Owners, ownership groups and management companies, with their courses."}
      </span>
    </div>
  );

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
        <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-[22px] font-bold">Clients and courses</h1>
          <span className="mono text-sm text-[var(--ink-3)]">
            {plural(clients.length, "client")} · {plural(courses.length, "course")}
          </span>
        </div>
        <SectionCards key={view} attention={attention} cards={cards} initial={section} toolbar={toolbar} />
      </div>
    </AppShell>
  );
}

function tzOk(tz: string | null) {
  return !!tz && tz !== "UTC" && isValidTimeZone(tz);
}

function courseStatus(c: Course, ms: Member[]): { label: string; tone: Tone } {
  const supers = ms.filter((m) => m.role === "superintendent");
  if (!supers.length) return { label: "No superintendent", tone: "bad" };
  if (!tzOk(c.timezone)) return { label: "No time zone", tone: "warn" };
  if (supers.every((m) => m.status === "invited")) return { label: "Not signed in", tone: "wait" };
  return { label: "Active", tone: "ok" };
}

function courseCard(c: Course, client: Client | null, ms: Member[]): SectionCard {
  const names = (r: CourseRole) =>
    ms
      .filter((m) => m.role === r)
      .map((m) => m.person?.full_name ?? "Unknown")
      .join(", ") || null;
  const active = ms.filter((m) => m.status === "active").length;
  const sorted = [...ms].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  return {
    id: c.id,
    title: c.name,
    subtitle: client?.name ?? "No client",
    pill: courseStatus(c, ms),
    facts: [
      { k: "Superintendent", v: names("superintendent") },
      { k: "Holes", v: c.holes ? String(c.holes) : null },
      { k: "People", v: ms.length ? `${ms.length} · ${active} signed in` : null },
    ],
    more: "Details ›",
    groups: [
      {
        title: "Course",
        fields: [
          { k: "Client", v: client?.name },
          { k: "Country", v: c.country },
          { k: "Holes", v: c.holes ? String(c.holes) : null },
          { k: "Time zone", v: c.timezone },
          { k: "Local time", v: tzOk(c.timezone) ? courseDate(c.timezone!, true) : null },
          { k: "In Spectre since", v: date(c.created_at) },
        ],
      },
      {
        title: "Leadership",
        fields: [
          { k: "Superintendent", v: names("superintendent") },
          { k: "Assistants", v: names("assistant") },
          { k: "Owner / GM", v: names("owner_gm") },
          { k: "Crew", v: String(ms.filter((m) => m.role === "crew").length) },
          { k: "Signed in", v: `${active} of ${ms.length}` },
        ],
      },
    ],
    chips: [{ title: "Data sources · none connected yet", items: DATA_SOURCES }],
    tables: [
      {
        title: `People · ${ms.length}`,
        head: ["Name", "Role", "Status"],
        rows: sorted.map((m) => [m.person?.full_name ?? "Unknown", ROLE_LABELS[m.role], m.status === "active" ? "Signed in" : "Not signed in yet"]),
        empty: "No one added yet.",
      },
    ],
    actions: [
      { label: "Open course", href: `/courses/${c.id}`, primary: true },
      { label: "People", href: `/courses/${c.id}/people` },
      { label: "Crew Chat", href: `/courses/${c.id}/chat` },
      { label: "Settings", href: `/courses/${c.id}/settings` },
    ],
  };
}

function clientCard(o: Client, theirs: Course[], members: Member[], clients: Client[]): SectionCard {
  const isLoose = o.id === NO_CLIENT;
  const ms = members.filter((m) => theirs.some((c) => c.id === m.course_id));
  const holes = theirs.reduce((n, c) => n + (c.holes ?? 0), 0);
  const problems = theirs.filter((c) => courseStatus(c, members.filter((m) => m.course_id === c.id)).tone !== "ok");
  const countries = [...new Set(theirs.map((c) => c.country).filter(Boolean))] as string[];
  return {
    id: o.id,
    title: o.name,
    subtitle: isLoose ? "Pick a client in each course's settings" : theirs.length > 1 ? "Ownership group" : "Owner",
    pill: isLoose
      ? { label: "Needs a client", tone: "warn" }
      : !theirs.length
        ? { label: "No courses", tone: "wait" }
        : problems.length
          ? { label: `${plural(problems.length, "course")} ${problems.length === 1 ? "needs" : "need"} attention`, tone: "warn" }
          : { label: "All set", tone: "ok" },
    facts: [
      { k: "Courses", v: String(theirs.length) },
      { k: "Holes", v: holes ? String(holes) : null },
      { k: "People", v: ms.length ? String(ms.length) : null },
    ],
    more: "Details ›",
    groups: isLoose
      ? []
      : [
          {
            title: "Client",
            fields: [
              { k: "Name", v: o.name },
              { k: "Courses", v: String(theirs.length) },
              { k: "Total holes", v: holes ? String(holes) : null },
              { k: "Countries", v: countries.join(", ") || null },
              { k: "People across courses", v: ms.length ? String(ms.length) : null },
              { k: "Client since", v: o.created_at ? date(o.created_at) : null },
            ],
          },
        ],
    tables: [
      {
        title: `Courses · ${theirs.length}`,
        head: ["Course", "Holes", "Superintendent", "Status"],
        rows: theirs.map((c) => {
          const cm = members.filter((m) => m.course_id === c.id);
          return [
            c.name,
            c.holes ? String(c.holes) : "—",
            cm.filter((m) => m.role === "superintendent").map((m) => m.person?.full_name ?? "Unknown").join(", ") || "—",
            courseStatus(c, cm).label,
          ];
        }),
        empty: "No courses yet.",
      },
    ],
    actions: theirs.map((c) => ({ label: `Open ${c.name}`, href: `/courses/${c.id}` })),
    extra: isLoose ? undefined : (
      <div key={o.id} className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
        <details>
          <summary className="btn inline-flex cursor-pointer list-none items-center text-sm">Add a course for {o.name}</summary>
          <div className="pt-3">
            <CourseForm
              action={createCourseAction}
              clients={clients}
              initial={{ clientId: o.id }}
              withSuperintendent
              submitLabel="Create course"
              pendingLabel="Creating…"
            />
          </div>
        </details>
        <details>
          <summary className="btn inline-flex cursor-pointer list-none items-center text-sm">Rename</summary>
          <form action={renameClientAction.bind(null, o.id)} className="mt-3 flex gap-2">
            <input name="clientName" defaultValue={o.name} required className="field flex-1" aria-label="Client name" />
            <button className="btn">Save</button>
          </form>
        </details>
      </div>
    ),
  };
}
