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
import { TURF_FEATURES, seasonLabel, turfFor, type TurfRow } from "@/lib/turf";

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

const ROLE_ORDER: CourseRole[] = [
  "superintendent",
  "assistant",
  "owner_gm",
  "crew",
];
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

  const roleCounts = ROLE_ORDER.map((r) => ({
    r,
    n: current.filter((m) => m.role === r).length,
  })).filter((x) => x.n);

  const cards: SectionCard[] = [
    {
      id: "details",
      title: "Course details",
      pill: tzOk
        ? { label: "Set up", tone: "ok" }
        : { label: "Check time zone", tone: "warn" },
      facts: [
        { k: "Country", v: course.country },
        { k: "Holes", v: course.holes ? String(course.holes) : null },
        { k: "Season", v: seasonLabel(course.openMonths) },
      ],
      more: "Details ›",
      groups: [
        {
          title: "Course",
          fields: [
            { k: "Name", v: course.name },
            { k: "Client", v: course.clientName },
            { k: "Country", v: course.country },
            { k: "Holes", v: course.holes ? String(course.holes) : null },
            { k: "Time zone", v: course.timezone },
            { k: "Golf season", v: seasonLabel(course.openMonths) },
            { k: "In Spectre since", v: date(course.createdAt) },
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
      facts: [
        {
          k: "Superintendent",
          v: supers.map((m) => m.fullName).join(", ") || null,
        },
        { k: "Signed in", v: `${active.length} of ${current.length}` },
        {
          k: "Crew",
          v: String(current.filter((m) => m.role === "crew").length),
        },
      ],
      more: `${current.length} ${current.length === 1 ? "person" : "people"} ›`,
      groups: [
        {
          title: "By role",
          fields: roleCounts.map(({ r, n }) => ({
            k: ROLE_LABELS[r],
            v: String(n),
          })),
        },
      ],
      tables: [
        {
          title: "Everyone at the course",
          head: ["Name", "Role", "Status"],
          rows: [...current]
            .sort(
              (a, b) =>
                ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
                a.fullName.localeCompare(b.fullName),
            )
            .map((m) => [
              m.fullName,
              ROLE_LABELS[m.role],
              m.status === "active" ? "Signed in" : "Not signed in yet",
            ]),
          empty: "Nobody has been added yet.",
        },
      ],
      actions: opts.canPeople
        ? [{ label: "Manage people", href: `${base}/people`, primary: true }]
        : [],
    },
    {
      id: "chat",
      title: "Crew Chat",
      pill: opts.chatOn
        ? { label: "On", tone: "ok" }
        : { label: "Not switched on", tone: "wait" },
      facts: [
        {
          k: "In chat",
          v: `${inChat.length} ${inChat.length === 1 ? "person" : "people"}`,
        },
        { k: "Channels", v: "All crew, plus teams" },
        {
          k: "Languages",
          v:
            [...new Set(current.map((m) => m.language))].length +
            " · translated for each person",
        },
      ],
      more: "Who's in chat ›",
      groups: [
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
      title: "Data sources",
      pill: { label: "None connected", tone: "wait" },
      facts: [
        { k: "Connected", v: `0 of ${DATA_SOURCES.length}` },
        { k: "Last update", v: null },
        { k: "Next", v: "Connections are the next build step" },
      ],
      more: "Sources ›",
      groups: [],
      tables: [
        {
          title: "Day-one sources",
          head: ["Source", "Status"],
          rows: DATA_SOURCES.map((s) => [s, "Not connected"]),
        },
      ],
      note: "Each module (Weather, Ground Sensors, Fertility and the rest) fills in once its source is connected. Until then, files can be uploaded for each source.",
      actions: [
        { label: "Open data sources", href: `${base}/data`, primary: true },
      ],
    },
  ];

  return { attention, cards };
}

// Grass types: course-wide per feature, and a hole-by-hole table once any
// hole differs.
function turfCard(course: CourseFacts): SectionCard {
  const defaults = TURF_FEATURES.map((f) => ({
    k: f.label,
    v: turfFor(course.turf, 0, f.key),
  }));
  const set = defaults.filter((d) => d.v).length;
  const holes = course.holes ?? 18;
  const differs = course.turf.some((r) => r.hole > 0);
  return {
    id: "turf",
    title: "Turf",
    pill: set
      ? { label: differs ? "By hole" : "Set", tone: "ok" }
      : { label: "Not set", tone: "wait" },
    facts: defaults.filter((d) => ["Fairway", "Green"].includes(d.k)),
    groups: [{ title: "Every hole", fields: defaults }],
    tables: differs
      ? [
          {
            title: "Holes that differ",
            head: ["Hole", ...TURF_FEATURES.map((f) => f.label)],
            rows: [
              ...new Set(
                course.turf
                  .filter((r) => r.hole > 0 && r.hole <= holes)
                  .map((r) => r.hole),
              ),
            ]
              .sort((a, b) => a - b)
              .map((h) => [
                String(h),
                ...TURF_FEATURES.map(
                  (f) =>
                    course.turf.find((r) => r.hole === h && r.feature === f.key)
                      ?.turf_type ?? "Same",
                ),
              ]),
          },
        ]
      : [],
  };
}
