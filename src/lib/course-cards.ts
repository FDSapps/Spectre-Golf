// Course cards (ControlPoint layout): used by Clients & Courses and the
// home page. Pure: data in, card out.
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import { isValidTimeZone, courseDate } from "@/lib/timezones";
import { DATA_SOURCES } from "@/lib/course-sections";
import { SOURCES } from "@/lib/data-sources";
import type { SectionCard, Tone } from "@/components/SectionCards";

export type Course = {
  id: string;
  name: string;
  country: string | null;
  holes: number | null;
  timezone: string | null;
  organization_id: string | null;
  created_at: string;
};
export type Member = {
  course_id: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  person: { full_name: string } | null;
};
export type Client = { id: string; name: string; created_at: string };

export const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export const plural = (n: number, one: string, many = one + "s") =>
  `${n} ${n === 1 ? one : many}`;
export const ROLE_ORDER: CourseRole[] = [
  "superintendent",
  "assistant",
  "owner_gm",
  "crew",
];

export function tzOk(tz: string | null) {
  return !!tz && tz !== "UTC" && isValidTimeZone(tz);
}

export function courseStatus(
  c: Course,
  ms: Member[],
): { label: string; tone: Tone } {
  const supers = ms.filter((m) => m.role === "superintendent");
  if (!supers.length) return { label: "No superintendent", tone: "bad" };
  if (!tzOk(c.timezone)) return { label: "No time zone", tone: "warn" };
  if (supers.every((m) => m.status === "invited"))
    return { label: "Not signed in", tone: "wait" };
  return { label: "Active", tone: "ok" };
}

export function courseCard(
  c: Course,
  client: Client | null,
  ms: Member[],
  actions?: SectionCard["actions"],
  // Data sources set up at the course (any with files received so far).
  sourceKeys: string[] = [],
): SectionCard {
  const setUp = SOURCES.filter((s) => sourceKeys.includes(s.key)).map(
    (s) => s.label,
  );
  const names = (r: CourseRole) =>
    ms
      .filter((m) => m.role === r)
      .map((m) => m.person?.full_name ?? "Unknown")
      .join(", ") || null;
  const active = ms.filter((m) => m.status === "active").length;
  const sorted = [...ms].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role),
  );
  return {
    id: c.id,
    title: c.name,
    subtitle: client?.name ?? "Independent",
    pill: courseStatus(c, ms),
    facts: [
      { k: "People", v: String(ms.length) },
      { k: "Integrations", v: String(setUp.length) },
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
          {
            k: "Local time",
            v: tzOk(c.timezone) ? courseDate(c.timezone!, true) : null,
          },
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
    chips: [
      setUp.length
        ? { title: `Integrations · ${setUp.length} set up`, items: setUp }
        : { title: "Integrations · none set up yet", items: DATA_SOURCES },
    ],
    tables: [
      {
        title: `People · ${ms.length}`,
        head: ["Name", "Role", "Status"],
        rows: sorted.map((m) => [
          m.person?.full_name ?? "Unknown",
          ROLE_LABELS[m.role],
          m.status === "active" ? "Signed in" : "Not signed in yet",
        ]),
        empty: "No one added yet.",
      },
    ],
    actions: actions ?? [
      { label: "Open course", href: `/courses/${c.id}`, primary: true },
      { label: "People", href: `/courses/${c.id}/people` },
      { label: "Crew Chat", href: `/courses/${c.id}/chat` },
      { label: "Settings", href: `/courses/${c.id}/settings` },
    ],
  };
}
