// Builds the course page's sections (cards on the left, detail on the right)
// from what Spectre knows about a course. Pure: no database calls, so it's
// easy to check by hand.
import {
  ROLE_LABELS,
  effectivePermissions,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";
import { isValidTimeZone } from "@/lib/timezones";
import type { Attention, SectionCard } from "@/components/SectionCards";
import { SOURCES } from "@/lib/data-sources";
import {
  TURF_FEATURES,
  featureLabel,
  grassName,
  groupExceptions,
  holesLabel,
  overseedLabel,
  seasonLabel,
  type Grass,
  type TurfRow,
} from "@/lib/turf";

export type CourseFacts = {
  id: string;
  name: string;
  country: string | null;
  holes: number | null;
  timezone: string | null;
  clientName: string | null;
  createdAt: string;
  openMonths: number[] | null;
  turf: TurfRow[];
  grasses: Grass[];
  address: string | null;
  access: "public" | "private";
  latitude: number | null;
  longitude: number | null;
};
export type MemberFacts = {
  personId: string;
  fullName: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  contact: string | null;
  language: string;
  extra: CoursePermission[];
};

// Day-one data sources (Michael, Oct 2026).
export const DATA_SOURCES = SOURCES.map((s) => s.label);

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export function courseSections(
  course: CourseFacts,
  members: MemberFacts[],
  opts: {
    isStaff: boolean;
    canSettings: boolean;
    canPeople: boolean;
    canChat: boolean;
    chatOn: boolean;
  },
): { attention: Attention[]; cards: SectionCard[] } {
  const base = `/courses/${course.id}`;
  const current = members.filter((m) => m.status !== "deactivated");
  const active = current.filter((m) => m.status === "active");
  const invited = current.filter((m) => m.status === "invited");
  const supers = current.filter((m) => m.role === "superintendent");
  const tzOk =
    !!course.timezone &&
    course.timezone !== "UTC" &&
    isValidTimeZone(course.timezone);
  const inChat = current.filter(
    (m) =>
      m.role !== "owner_gm" ||
      effectivePermissions(m.role, m.extra).has("view_crew_chat"),
  );

  const attention: Attention[] = [];
  if (supers.length === 0) {
    attention.push({
      title: "No superintendent",
      detail: "Only Spectre staff can add one.",
      tone: "bad",
      go: opts.canPeople
        ? { label: "Add", href: `${base}/people` }
        : { label: "See people", section: "people" },
    });
  } else if (supers.every((m) => m.status === "invited")) {
    attention.push({
      title: "Superintendent hasn't signed in",
      detail: `${supers[0].fullName} was added but hasn't signed in yet.`,
      tone: "warn",
      go: { label: "See people", section: "people" },
    });
  }
  if (!tzOk) {
    attention.push({
      title: "Time zone not set",
      detail:
        course.timezone && !isValidTimeZone(course.timezone)
          ? `"${course.timezone}" isn't a time zone.`
          : "Dates show in UTC until it's set.",
      tone: "warn",
      go: opts.canSettings
        ? { label: "Fix", href: `${base}?section=details&edit=1` }
        : { label: "See details", section: "details" },
    });
  }
  if (
    invited.length > 0 &&
    !(
      supers.length &&
      supers.every((m) => m.status === "invited") &&
      invited.length === supers.length
    )
  ) {
    attention.push({
      title: `${invited.length} ${invited.length === 1 ? "person hasn't" : "people haven't"} signed in`,
      detail: "They were added but haven't used Spectre yet.",
      tone: "info",
      go: { label: "See who", section: "people" },
    });
  }
  attention.push({
    title: "No data connected yet",
    detail: "Course data appears once a source is connected.",
    tone: "info",
    go: { label: "See sources", section: "data" },
  });

  const cards: SectionCard[] = [
    {
      id: "details",
      title: "Course details",
      pill: tzOk
        ? { label: "Set up", tone: "ok" }
        : { label: "Check time zone", tone: "warn" },
      facts: [],
      more: "Details ›",
      groups: [
        {
          title: "Course",
          fields: [
            { k: "Name", v: course.name },
            { k: "Client", v: course.clientName },
            { k: "Holes", v: course.holes ? String(course.holes) : null },
            {
              k: "Public or private",
              v: course.access === "private" ? "Private" : "Public",
            },
            { k: "Time zone", v: course.timezone },
            { k: "Golf season", v: seasonLabel(course.openMonths) },
            { k: "In Spectre since", v: date(course.createdAt) },
          ],
        },
        {
          title: "Location",
          fields: [
            { k: "Address", v: course.address },
            { k: "Country", v: course.country },
            {
              k: "Coordinates",
              v:
                course.latitude != null && course.longitude != null
                  ? `${course.latitude}, ${course.longitude}`
                  : null,
            },
          ],
        },
      ],
    },
    turfCard(course),
    {
      id: "people",
      title: "People",
      pill: invited.length
        ? { label: `${invited.length} not signed in`, tone: "warn" }
        : { label: `${active.length} active`, tone: "ok" },
      facts: [],
      more: `${current.length} ${current.length === 1 ? "person" : "people"} ›`,
      groups: [],
      // The list of people (tiles + rows) is added by the course page.
      open: opts.canPeople
        ? { label: "Crew overview", href: `${base}/people/overview` }
        : undefined,
    },
    {
      id: "chat",
      title: "Crew Chat",
      pill: opts.chatOn
        ? { label: "On", tone: "ok" }
        : { label: "Not switched on", tone: "wait" },
      facts: [],
      more: "Who's in chat ›",
      groups: [
        {
          title: "Crew Chat",
          fields: [
            {
              k: "In chat",
              v: `${inChat.length} ${inChat.length === 1 ? "person" : "people"}`,
            },
            {
              k: "Languages",
              v:
                [...new Set(current.map((m) => m.language))].length +
                " · translated for each person",
            },
          ],
        },
        {
          title: "How it works",
          fields: [
            { k: "All crew", v: "Everyone at the course joins automatically" },
            { k: "Team channels", v: "Made by superintendents and assistants" },
            {
              k: "Private messages",
              v: "Between anyone at the course; managers can't read them",
            },
            { k: "Owners / GMs", v: 'Only with "See crew chat"' },
          ],
        },
      ],
      tables: [
        {
          title: "In chat",
          head: ["Name", "Role"],
          rows: inChat.map((m) => [m.fullName, ROLE_LABELS[m.role]]),
          empty: "Nobody is in chat yet.",
        },
      ],
      actions:
        opts.canChat && opts.chatOn
          ? [{ label: "Open Crew Chat", href: `${base}/chat`, primary: true }]
          : [],
    },
    {
      id: "data",
      title: "Integrations",
      pill: { label: "None connected", tone: "wait" },
      facts: [],
      more: "Sources ›",
      groups: [
        {
          title: "Connections",
          fields: [
            { k: "Connected", v: `0 of ${DATA_SOURCES.length}` },
            { k: "Last update", v: null },
          ],
        },
      ],
      tables: [
        {
          title: "Day-one sources",
          head: ["Source", "Status"],
          rows: DATA_SOURCES.map((s) => [s, "Not connected"]),
        },
      ],
      note: "Each module (Weather, Ground Sensors, Fertility and the rest) fills in once its source is connected. Until then, files can be uploaded for each source.",
      actions: [
        { label: "Open integrations", href: `${base}/data`, primary: true },
      ],
    },
  ];

  return { attention, cards };
}

// Grass per area on every hole, any seasonal overseed, and the holes that
// differ (partial renovations).
function turfCard(course: CourseFacts): SectionCard {
  const g = course.grasses;
  const base = TURF_FEATURES.map((f) => ({
    f,
    r: course.turf.find((r) => r.hole === 0 && r.feature === f.key),
  }));
  const set = base.filter((b) => b.r).length;
  const holes = course.holes ?? 18;
  const exceptions = groupExceptions(
    course.turf.filter((r) => r.hole <= holes),
  );
  return {
    id: "turf",
    title: "Turf",
    pill: set
      ? { label: exceptions.length ? "By hole" : "Set", tone: "ok" }
      : { label: "Not set", tone: "wait" },
    facts: [],
    groups: [],
    tables: [
      {
        title: "Every hole",
        head: ["Area", "Grass", "Overseed"],
        rows: base.map(({ f, r }) => [
          f.label,
          grassName(g, r?.grass ?? null) ?? "—",
          (r && overseedLabel(g, r)) ?? "—",
        ]),
      },
      {
        title: "Holes that differ",
        head: ["Holes", "Area", "Grass", "Overseed"],
        rows: exceptions.map((e) => [
          holesLabel(e.holes),
          featureLabel(e.feature),
          grassName(g, e.grass) ?? "—",
          overseedLabel(g, e) ?? "—",
        ]),
        empty: "None. Every hole matches the grass above.",
      },
    ],
  };
}
