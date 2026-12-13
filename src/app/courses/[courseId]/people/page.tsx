import { notFound } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import {
  PERMISSION_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  ROLE_LABELS,
  effectivePermissions,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";
import { LANGUAGES } from "@/lib/i18n";
import { findCountry } from "@/lib/countries";
import { AddPersonForm } from "@/components/AddPersonForm";
import {
  SectionCards,
  type Attention,
  type SectionCard,
  type Tone,
} from "@/components/SectionCards";
import {
  addPersonAction,
  setPermissionAction,
  setStatusAction,
} from "./actions";

export const dynamic = "force-dynamic";

// Extra permissions worth offering per role (what the role doesn't already have).
const GRANTABLE: CoursePermission[] = [
  "add_people",
  "view_crew_chat",
  "manage_channels",
  "view_reports",
];
const ROLE_ORDER: CourseRole[] = [
  "superintendent",
  "assistant",
  "owner_gm",
  "crew",
];

type Row = {
  person_id: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  added_at: string;
  deactivated_at: string | null;
  person: {
    full_name: string;
    phone: string | null;
    email: string | null;
    preferred_language: string;
    clerk_user_id: string | null;
  } | null;
  added_by_person: { full_name: string } | null;
};

const date = (iso: string | number) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

// A course's people: a card per person; the chosen person's details open
// beside the cards.
export default async function PeoplePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { courseId } = await params;
  const { section } = await searchParams;
  const me = await getMe();
  if (!me) notFound();
  // Staff using "View as" only get this page when that role could open it.
  if (me.viewAs && !(await getCourseAccess(me, courseId))?.people) notFound();
  const db = await supabaseForUser();

  const { data: course } = await db
    .from("courses")
    .select("id, name, country")
    .eq("id", courseId)
    .maybeSingle();
  if (!course) notFound();

  const [
    { data: canAdd },
    { data: realStaff },
    { data: rows },
    { data: grants },
  ] = await Promise.all([
    db.rpc("has_course_permission", { c: courseId, p: "add_people" }),
    db.rpc("is_spectre_staff"),
    db
      .from("course_members")
      .select(
        "person_id, role, status, added_at, deactivated_at, person:people!course_members_person_id_fkey(full_name, phone, email, preferred_language, clerk_user_id), added_by_person:people!course_members_added_by_fkey(full_name)",
      )
      .eq("course_id", courseId),
    db
      .from("member_permissions")
      .select("person_id, permission")
      .eq("course_id", courseId),
  ]);
  const isStaff = !!realStaff && !me.viewAs;

  const members = ((rows ?? []) as unknown as Row[]).sort(
    (a, b) =>
      Number(a.status === "deactivated") - Number(b.status === "deactivated") ||
      ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
      (a.person?.full_name ?? "").localeCompare(b.person?.full_name ?? ""),
  );
  const extra = new Map<string, CoursePermission[]>();
  for (const g of grants ?? [])
    extra.set(g.person_id, [
      ...(extra.get(g.person_id) ?? []),
      g.permission as CoursePermission,
    ]);

  // Other courses each person belongs to (only ones the viewer can see).
  const ids = members.map((m) => m.person_id);
  const { data: elsewhere } = ids.length
    ? await db
        .from("course_members")
        .select("person_id, role, courses(name)")
        .in("person_id", ids)
        .neq("course_id", courseId)
        .neq("status", "deactivated")
    : { data: [] };

  // Last sign-in, from Clerk in one call. Nice to have; the page works without it.
  const lastSignIn = new Map<string, number | null>();
  const clerkIds = members
    .map((m) => m.person?.clerk_user_id)
    .filter(Boolean) as string[];
  if (clerkIds.length) {
    try {
      const users = await (
        await clerkClient()
      ).users.getUserList({ userId: clerkIds, limit: clerkIds.length });
      for (const u of users.data) lastSignIn.set(u.id, u.lastSignInAt ?? null);
    } catch {}
  }

  const roles: CourseRole[] = isStaff
    ? ["superintendent", "assistant", "owner_gm", "crew"]
    : ["assistant", "owner_gm", "crew"];

  const cards: SectionCard[] = members.map((m) => {
    const name = m.person?.full_name ?? "Unknown";
    const off = m.status === "deactivated";
    const granted = extra.get(m.person_id) ?? [];
    const can = effectivePermissions(m.role, granted);
    const own = new Set(ROLE_DEFAULT_PERMISSIONS[m.role]);
    const offer = GRANTABLE.filter((p) => !own.has(p));
    const last = m.person?.clerk_user_id
      ? lastSignIn.get(m.person.clerk_user_id)
      : null;
    const pill: { label: string; tone: Tone } = off
      ? { label: "Deactivated", tone: "bad" }
      : m.status === "invited"
        ? { label: "Not signed in", tone: "wait" }
        : { label: "Active", tone: "ok" };
    const other = (elsewhere ?? [])
      .filter((e) => e.person_id === m.person_id)
      .map((e) => [
        (e.courses as unknown as { name: string } | null)?.name ?? "A course",
        ROLE_LABELS[e.role as CourseRole],
      ]);
    const manageable = canAdd && (m.role !== "superintendent" || isStaff);

    return {
      id: m.person_id,
      title: name,
      subtitle: ROLE_LABELS[m.role],
      avatar: initials(name),
      pill,
      facts: [
        { k: "Phone", v: m.person?.phone },
        { k: "Email", v: m.person?.email },
        {
          k: "Language",
          v:
            LANGUAGES.find((l) => l.code === m.person?.preferred_language)
              ?.label ?? m.person?.preferred_language,
        },
      ],
      more: "Details ›",
      groups: [
        {
          title: "Contact",
          fields: [
            { k: "Phone", v: m.person?.phone },
            { k: "Email", v: m.person?.email },
            {
              k: "Language",
              v:
                LANGUAGES.find((l) => l.code === m.person?.preferred_language)
                  ?.label ?? m.person?.preferred_language,
            },
          ],
        },
        {
          title: `At ${course.name}`,
          fields: [
            { k: "Role", v: ROLE_LABELS[m.role] },
            {
              k: "Status",
              v: off
                ? "Deactivated"
                : m.status === "invited"
                  ? "Added, hasn't signed in yet"
                  : "Signed in",
            },
            { k: "Last signed in", v: last ? date(last) : null },
            { k: "Added", v: date(m.added_at) },
            { k: "Added by", v: m.added_by_person?.full_name },
            {
              k: "Deactivated",
              v: m.deactivated_at ? date(m.deactivated_at) : null,
            },
            {
              k: "Crew Chat",
              v:
                m.role === "owner_gm" && !can.has("view_crew_chat")
                  ? "Not in Crew Chat"
                  : "In Crew Chat",
            },
          ],
        },
      ],
      chips: [
        {
          title: "What they can do",
          items: [...can].map((p) => PERMISSION_LABELS[p]),
          empty: m.role === "crew" ? "Crew Chat only." : "Nothing extra.",
        },
      ],
      tables: other.length
        ? [{ title: "Other courses", head: ["Course", "Role"], rows: other }]
        : [],
      extra: manageable ? (
        <div
          key={m.person_id}
          className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3"
        >
          {!off && offer.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="lbl">Extra permissions</span>
              <div className="flex flex-wrap gap-2">
                {offer.map((p) => {
                  const has = granted.includes(p);
                  return (
                    <form
                      key={p}
                      action={setPermissionAction.bind(
                        null,
                        courseId,
                        m.person_id,
                        p,
                        !has,
                      )}
                    >
                      <button
                        aria-pressed={has}
                        className={`min-h-9 rounded-full px-3 text-xs ${
                          has
                            ? "bg-[var(--accent)] text-white"
                            : "border border-[var(--hair-2)] text-[var(--ink-2)]"
                        }`}
                      >
                        {has ? "✓ " : "+ "}
                        {PERMISSION_LABELS[p]}
                      </button>
                    </form>
                  );
                })}
              </div>
            </div>
          )}
          <form action={setStatusAction.bind(null, courseId, m.person_id, off)}>
            <button className={`btn text-sm ${off ? "" : "text-[var(--bad)]"}`}>
              {off ? "Reactivate" : "Deactivate"}
            </button>
          </form>
        </div>
      ) : undefined,
    };
  });

  if (canAdd)
    cards.push({
      id: "add",
      variant: "add",
      title: "+ Add someone",
      pill: { label: "", tone: "acc" },
      facts: [],
      groups: [],
      extra: (
        <AddPersonForm
          key="add"
          action={addPersonAction.bind(null, courseId)}
          roles={roles}
          defaultCountry={findCountry(course.country)?.code}
        />
      ),
    });

  const current = members.filter((m) => m.status !== "deactivated");
  const invited = current.filter((m) => m.status === "invited");
  const attention: Attention[] = [];
  if (!current.some((m) => m.role === "superintendent"))
    attention.push({
      title: "No superintendent",
      detail: "Only Spectre staff can add one.",
      tone: "bad",
      go: isStaff
        ? { label: "Add", section: "add" }
        : { label: "See people", section: current[0]?.person_id },
    });
  if (invited.length)
    attention.push({
      title: `${invited.length} ${invited.length === 1 ? "person hasn't" : "people haven't"} signed in`,
      detail: invited.map((m) => m.person?.full_name).join(", "),
      tone: "info",
      go: { label: "See", section: invited[0].person_id },
    });

  const counts = ROLE_ORDER.map(
    (r) => [r, current.filter((m) => m.role === r).length] as const,
  ).filter(([, n]) => n);

  return (
    <div className="px-4 py-6 md:px-6">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-[22px] font-bold">People</h1>
        <span className="mono text-sm text-[var(--ink-3)]">
          {counts
            .map(([r, n]) => `${n} ${ROLE_LABELS[r].toLowerCase()}`)
            .join(" · ") || "No one yet"}
        </span>
        <p className="w-full text-[var(--ink-3)]">
          Who can sign in to {course.name}. Pick a card to see their details.
        </p>
      </div>
      <SectionCards attention={attention} cards={cards} initial={section} />
    </div>
  );
}
