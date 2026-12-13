import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseForUser } from "@/lib/supabase";
import { getMe, staffView } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import {
  courseCard,
  courseStatus,
  tzOk,
  plural,
  date,
  type Course,
  type Member,
  type Client,
} from "@/lib/course-cards";
import { AppShell } from "@/components/shell/AppShell";
import {
  SectionCards,
  type Attention,
  type SectionCard,
} from "@/components/SectionCards";
import { AddClientForm } from "@/components/AddClientForm";
import { CourseForm } from "@/components/CourseForm";
import { createCourseAction, renameClientAction } from "./actions";

export const dynamic = "force-dynamic";

const NO_CLIENT = "no-client";

// Spectre staff: every course as a card, or every client (an owner,
// ownership group or management company) as a card. Picking a card opens
// everything about it beside the cards.
export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; section?: string }>;
}) {
  const me = await getMe();
  if (!me || !staffView(me)) redirect("/");
  const { view: rawView, section } = await searchParams;
  const view = rawView === "clients" ? "clients" : "courses";

  const db = await supabaseForUser();
  const [
    { data: clientRows },
    { data: courseRows },
    { data: memberRows },
    { data: fileRows },
  ] = await Promise.all([
    db.from("organizations").select("id, name, created_at").order("name"),
    db
      .from("courses")
      .select("id, name, country, holes, timezone, organization_id, created_at")
      .order("name"),
    db
      .from("course_members")
      .select(
        "course_id, role, status, person:people!course_members_person_id_fkey(full_name)",
      )
      .neq("status", "deactivated"),
    db
      .from("course_files")
      .select("course_id, source")
      .neq("status", "uploading"),
  ]);
  const sourcesOf = (courseId: string) => [
    ...new Set(
      (fileRows ?? [])
        .filter((f) => f.course_id === courseId)
        .map((f) => f.source as string),
    ),
  ];
  const clients = (clientRows ?? []) as Client[];
  const courses = (courseRows ?? []) as Course[];
  const members = (memberRows ?? []) as unknown as Member[];
  const clientOf = (c: Course) =>
    clients.find((o) => o.id === c.organization_id) ?? null;
  const membersOf = (courseId: string) =>
    members.filter((m) => m.course_id === courseId);
  const loose = courses.filter((c) => !clientOf(c));

  const cards: SectionCard[] =
    view === "courses"
      ? [
          ...courses.map((c) =>
            courseCard(
              c,
              clientOf(c),
              membersOf(c.id),
              undefined,
              sourcesOf(c.id),
            ),
          ),
          {
            id: "add",
            variant: "add",
            title: "+ Add a course",
            pill: { label: "", tone: "acc" },
            facts: [],
            groups: [],
            extra: (
              <CourseForm
                key="add"
                action={createCourseAction}
                clients={clients}
                withSuperintendent
                submitLabel="Create course"
                pendingLabel="Creating…"
              />
            ),
          },
        ]
      : [
          ...clients.map((o) =>
            clientCard(
              o,
              courses.filter((c) => c.organization_id === o.id),
              members,
              clients,
            ),
          ),
          ...(loose.length
            ? [
                clientCard(
                  {
                    id: NO_CLIENT,
                    name: "Independent courses",
                    created_at: "",
                  },
                  loose,
                  members,
                  clients,
                ),
              ]
            : []),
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
  const noSuper = courses.filter(
    (c) => !membersOf(c.id).some((m) => m.role === "superintendent"),
  );
  const badTz = courses.filter((c) => !tzOk(c.timezone));
  if (noSuper.length)
    attention.push({
      title: `${plural(noSuper.length, "course")} without a superintendent`,
      detail: noSuper.map((c) => c.name).join(", "),
      tone: "bad",
      go:
        view === "courses"
          ? { label: "See", section: noSuper[0].id }
          : { label: "See", href: `/clients?section=${noSuper[0].id}` },
    });
  if (badTz.length)
    attention.push({
      title: `${plural(badTz.length, "course")} without a time zone`,
      detail: badTz.map((c) => c.name).join(", "),
      tone: "warn",
      go: {
        label: "Fix",
        href: `/courses/${badTz[0].id}?section=details&edit=1`,
      },
    });

  const toolbar = (
    <div key="toolbar" className="flex flex-wrap items-center gap-3">
      <div className="switch-row">
        <Link
          href="/clients"
          className="opt"
          aria-current={view === "courses" ? "page" : undefined}
        >
          Courses{" "}
          <span className="mono ml-1 text-xs opacity-70">{courses.length}</span>
        </Link>
        <Link
          href={view === "courses" ? "/clients?view=clients" : "/clients"}
          className="switch"
          role="switch"
          aria-checked={view === "clients"}
          aria-label="Show clients and groups"
        />
        <Link
          href="/clients?view=clients"
          className="opt"
          aria-current={view === "clients" ? "page" : undefined}
        >
          Clients and groups{" "}
          <span className="mono ml-1 text-xs opacity-70">{clients.length}</span>
        </Link>
      </div>
      <span className="text-xs text-[var(--ink-3)]">
        {view === "courses"
          ? "Each golf course on its own."
          : "Owners, ownership groups and management companies, with their courses."}
      </span>
    </div>
  );

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="px-4 py-6 md:px-6">
        <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-[22px] font-bold">Clients and courses</h1>
          <span className="mono text-sm text-[var(--ink-3)]">
            {plural(clients.length, "client")} ·{" "}
            {plural(courses.length, "course")}
          </span>
        </div>
        <SectionCards
          key={view}
          attention={attention}
          cards={cards}
          initial={section}
          toolbar={toolbar}
        />
      </div>
    </AppShell>
  );
}

function clientCard(
  o: Client,
  theirs: Course[],
  members: Member[],
  clients: Client[],
): SectionCard {
  const isLoose = o.id === NO_CLIENT;
  const ms = members.filter((m) => theirs.some((c) => c.id === m.course_id));
  const holes = theirs.reduce((n, c) => n + (c.holes ?? 0), 0);
  const problems = theirs.filter(
    (c) =>
      courseStatus(
        c,
        members.filter((m) => m.course_id === c.id),
      ).tone !== "ok",
  );
  const countries = [
    ...new Set(theirs.map((c) => c.country).filter(Boolean)),
  ] as string[];
  return {
    id: o.id,
    title: o.name,
    subtitle: isLoose
      ? "Pick a client in each course's settings"
      : theirs.length > 1
        ? "Ownership group"
        : "Owner",
    pill: isLoose
      ? { label: "Needs a client", tone: "warn" }
      : !theirs.length
        ? { label: "No courses", tone: "wait" }
        : problems.length
          ? {
              label: `${plural(problems.length, "course")} ${problems.length === 1 ? "needs" : "need"} attention`,
              tone: "warn",
            }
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
              {
                k: "People across courses",
                v: ms.length ? String(ms.length) : null,
              },
              {
                k: "Client since",
                v: o.created_at ? date(o.created_at) : null,
              },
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
            cm
              .filter((m) => m.role === "superintendent")
              .map((m) => m.person?.full_name ?? "Unknown")
              .join(", ") || "—",
            courseStatus(c, cm).label,
          ];
        }),
        empty: "No courses yet.",
      },
    ],
    actions: theirs.map((c) => ({
      label: `Open ${c.name}`,
      href: `/courses/${c.id}`,
    })),
    extra: isLoose ? undefined : (
      <div
        key={o.id}
        className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3"
      >
        <details>
          <summary className="btn inline-flex cursor-pointer list-none items-center text-sm">
            Add a course for {o.name}
          </summary>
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
          <summary className="btn inline-flex cursor-pointer list-none items-center text-sm">
            Rename
          </summary>
          <form
            action={renameClientAction.bind(null, o.id)}
            className="mt-3 flex gap-2"
          >
            <input
              name="clientName"
              defaultValue={o.name}
              required
              className="field flex-1"
              aria-label="Client name"
            />
            <button className="btn">Save</button>
          </form>
        </details>
      </div>
    ),
  };
}
