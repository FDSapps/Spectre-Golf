import Link from "next/link";
import { notFound } from "next/navigation";
import { clerkClient } from "@clerk/nextjs/server";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import {
  COURSE_ROLES,
  PERMISSION_LABELS,
  ROLE_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  effectivePermissions,
  type CoursePermission,
  type CourseRole,
} from "@/lib/access";
import { LANGUAGES } from "@/lib/i18n";
import { loadCrew } from "@/lib/crew-data";
import { templateSummary, weekHours } from "@/lib/crew";
import { SectionCards, type SectionCard } from "@/components/SectionCards";
import { WeekTemplateEditor } from "@/components/crew/WeekTemplateEditor";
import { SkillsEditor } from "@/components/crew/SkillsEditor";
import { GroupToggles } from "@/components/crew/GroupToggles";
import { TimeOffEditor } from "@/components/crew/TimeOffEditor";
import { PersonDetailsInline } from "@/components/crew/PersonDetailsInline";
import { removalReach } from "@/lib/manage-people";
import { setPermissionAction } from "../actions";

export const dynamic = "force-dynamic";

const GRANTABLE: CoursePermission[] = [
  "add_people",
  "view_crew_chat",
  "manage_channels",
  "view_reports",
  "manage_schedule",
];
const date = (iso: string | number) =>
  new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// One person's full record at a course: details, their standard week,
// skills, crew groups, days off and what they can do.
export default async function PersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; personId: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { courseId, personId } = await params;
  const { section } = await searchParams;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access?.people) notFound();

  const userDb = await supabaseForUser();
  const db = access.role ? userDb : supabaseAdmin();
  const [
    crew,
    { data: canAdd },
    { data: canSchedule },
    { data: realStaff },
    { data: member },
    { data: grants },
    { data: offRows },
    { data: canEditPerson },
    reach,
  ] = await Promise.all([
    loadCrew(db, courseId),
    userDb.rpc("has_course_permission", { c: courseId, p: "add_people" }),
    userDb.rpc("has_course_permission", { c: courseId, p: "manage_schedule" }),
    userDb.rpc("is_spectre_staff"),
    db
      .from("course_members")
      .select(
        "added_at, deactivated_at, person:people!course_members_person_id_fkey(clerk_user_id), added_by_person:people!course_members_added_by_fkey(full_name)",
      )
      .eq("course_id", courseId)
      .eq("person_id", personId)
      .maybeSingle(),
    db
      .from("member_permissions")
      .select("permission")
      .eq("course_id", courseId)
      .eq("person_id", personId),
    supabaseAdmin()
      .from("time_off")
      .select("id, starts_on, ends_on, reason")
      .eq("course_id", courseId)
      .eq("person_id", personId)
      .gte("ends_on", new Date().toISOString().slice(0, 10))
      .order("starts_on"),
    userDb.rpc("can_edit_person", { target: personId }),
    removalReach(courseId, personId),
  ]);
  const idx = crew.people.findIndex((p) => p.personId === personId);
  const p = crew.people[idx];
  if (!p || !member) notFound();

  const isStaff = !!realStaff && !me.viewAs;
  const canCrew = !!canAdd || !!canSchedule;
  const manageable = !!canAdd && (p.role !== "superintendent" || isStaff);
  const off = p.status === "deactivated";
  const isSelf = me.personId === personId;
  // Role: whoever manages them here, but not their own (except staff), and
  // only staff deal in superintendents (as the database enforces).
  const roleEditable = manageable && (!isSelf || isStaff);
  const roleOptions = COURSE_ROLES.filter(
    (r) => isStaff || r !== "superintendent",
  ).map((r) => ({ value: r, label: ROLE_LABELS[r] }));
  const editContact = !!canEditPerson;
  const inline = editContact || manageable;
  const granted = (grants ?? []).map((g) => g.permission as CoursePermission);
  const can = effectivePermissions(p.role as CourseRole, granted);
  const own = new Set(ROLE_DEFAULT_PERMISSIONS[p.role as CourseRole]);
  const offer = GRANTABLE.filter((x) => !own.has(x));
  const timeOff = (offRows ?? []).map((o) => ({
    id: o.id as string,
    from: o.starts_on as string,
    to: o.ends_on as string,
    reason: (o.reason as string | null) ?? null,
  }));

  let lastSignIn: number | null = null;
  const clerkId = (
    (Array.isArray(member.person) ? member.person[0] : member.person) as {
      clerk_user_id: string | null;
    } | null
  )?.clerk_user_id;
  if (clerkId) {
    try {
      const u = await (await clerkClient()).users.getUser(clerkId);
      lastSignIn = u.lastSignInAt ?? null;
    } catch {}
  }
  const addedBy = (
    (Array.isArray(member.added_by_person)
      ? member.added_by_person[0]
      : member.added_by_person) as { full_name: string } | null
  )?.full_name;
  const language =
    LANGUAGES.find((l) => l.code === p.language)?.label ?? p.language;
  const groupNames = crew.groups
    .filter((g) => p.groupIds.includes(g.id))
    .map((g) => g.name);
  const courseSkills = [
    ...new Set(crew.people.flatMap((x) => x.skills)),
  ].sort();

  const cards: SectionCard[] = [
    {
      id: "details",
      title: "Details",
      pill: off
        ? { label: "Deactivated", tone: "bad" }
        : p.status === "invited"
          ? { label: "Not signed in", tone: "wait" }
          : { label: "Active", tone: "ok" },
      facts: [
        { k: "Role", v: p.roleLabel },
        { k: "Phone", v: p.phone },
        { k: "Email", v: p.email },
      ],
      groups: inline
        ? []
        : [
            {
              title: "Contact",
              fields: [
                { k: "Phone", v: p.phone },
                { k: "Email", v: p.email },
                { k: "Language", v: language },
              ],
            },
            {
              title: `At ${access.course.name}`,
              fields: [
                { k: "Role", v: p.roleLabel },
                { k: "Last signed in", v: lastSignIn ? date(lastSignIn) : null },
                { k: "Added", v: date(member.added_at) },
                { k: "Added by", v: addedBy },
                {
                  k: "Deactivated",
                  v: member.deactivated_at ? date(member.deactivated_at) : null,
                },
              ],
            },
          ],
      extra: inline ? (
        <PersonDetailsInline
          courseId={courseId}
          personId={personId}
          name={p.name}
          groups={[
            {
              title: "Contact",
              rows: [
                { field: editContact ? "name" : undefined, label: "Name", value: p.name },
                { field: editContact ? "phone" : undefined, label: "Phone", value: p.phone },
                { field: editContact ? "email" : undefined, label: "Email", value: p.email },
                {
                  field: editContact ? "language" : undefined,
                  label: "Language",
                  value: p.language,
                  shown: language,
                  options: LANGUAGES.map((l) => ({ value: l.code, label: l.label })),
                },
              ],
            },
            {
              title: `At ${access.course.name}`,
              rows: [
                {
                  field: roleEditable ? "role" : undefined,
                  label: "Role",
                  value: p.role,
                  shown: p.roleLabel,
                  options: roleOptions,
                },
                { label: "Last signed in", value: lastSignIn ? date(lastSignIn) : null },
                { label: "Added", value: date(member.added_at) },
                { label: "Added by", value: addedBy ?? null },
                {
                  label: "Deactivated",
                  value: member.deactivated_at ? date(member.deactivated_at) : null,
                },
              ],
            },
          ]}
          manage={
            manageable && !isSelf
              ? {
                  deactivated: off,
                  canDeactivate: true,
                  canRemove: true,
                  courseName: access.course.name,
                  otherCourses: reach.otherCourses,
                  deletesAccount: reach.deletesAccount,
                }
              : undefined
          }
        />
      ) : undefined,
    },
    {
      id: "week",
      title: "Weekly schedule",
      subtitle: templateSummary(p.template),
      pill: {
        label: `${weekHours(p.template)}h a week`,
        tone: weekHours(p.template) ? "acc" : "wait",
      },
      facts: [],
      groups: [],
      note: "The days this person normally works and their usual start and stop times. Run sheets use this to show who's available.",
      extra: (
        <WeekTemplateEditor
          courseId={courseId}
          personId={personId}
          template={p.template}
          canEdit={canCrew}
        />
      ),
    },
    {
      id: "skills",
      title: "Skills",
      subtitle: p.skills.slice(0, 2).join(", ") || undefined,
      pill: p.skills.length
        ? { label: `${p.skills.length} skills`, tone: "acc" }
        : { label: "None yet", tone: "wait" },
      facts: [],
      groups: [],
      note: "What this person can do, so you know who can cover or cross over between jobs.",
      extra: (
        <SkillsEditor
          courseId={courseId}
          personId={personId}
          skills={p.skills}
          courseSkills={courseSkills}
          canEdit={canCrew}
        />
      ),
    },
    {
      id: "groups",
      title: "Crew groups",
      subtitle: groupNames.join(", ") || undefined,
      pill: groupNames.length
        ? { label: `${groupNames.length}`, tone: "acc" }
        : { label: "None", tone: "wait" },
      facts: [],
      groups: [],
      extra: (
        <GroupToggles
          courseId={courseId}
          personId={personId}
          groups={crew.groups}
          memberOf={p.groupIds}
          canEdit={canCrew}
        />
      ),
    },
    {
      id: "off",
      title: "Days off",
      pill: timeOff.length
        ? { label: `${timeOff.length} booked`, tone: "warn" }
        : { label: "None booked", tone: "wait" },
      facts: [],
      groups: [],
      extra: (
        <TimeOffEditor
          courseId={courseId}
          personId={personId}
          timeOff={timeOff}
          canEdit={!!canSchedule}
        />
      ),
    },
    {
      id: "access",
      title: "Access",
      pill: { label: p.roleLabel, tone: "acc" },
      facts: [],
      groups: [],
      chips: [
        {
          title: "What they can do",
          items: [...can].map((x) => PERMISSION_LABELS[x]),
          empty:
            p.role === "crew" ? "Crew Chat and My jobs." : "Nothing extra.",
        },
      ],
      extra: manageable ? (
        <div className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
          {!off && offer.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="lbl">Extra permissions</span>
              <div className="flex flex-wrap gap-2">
                {offer.map((x) => {
                  const has = granted.includes(x);
                  return (
                    <form
                      key={x}
                      action={setPermissionAction.bind(
                        null,
                        courseId,
                        personId,
                        x,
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
                        {PERMISSION_LABELS[x]}
                      </button>
                    </form>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : undefined,
    },
  ];

  const list = crew.people.filter((x) => x.status !== "deactivated");
  const pos = list.findIndex((x) => x.personId === personId);
  const prev = pos > 0 ? list[pos - 1] : null;
  const next = pos >= 0 && pos < list.length - 1 ? list[pos + 1] : null;
  const base = `/courses/${courseId}`;

  return (
    <div className="flex flex-col gap-4 px-4 py-5 md:px-6">
      <nav className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--ink-3)]">
        <Link href={`${base}?section=people`} className="text-[var(--accent)]">
          People
        </Link>
        <span>/</span>
        <span>{p.name}</span>
        {pos >= 0 && (
          <span className="ml-auto flex items-center gap-2">
            {prev ? (
              <Link
                href={`${base}/people/${prev.personId}`}
                className="btn min-h-[28px] px-2"
                aria-label={`Previous: ${prev.name}`}
              >
                ‹
              </Link>
            ) : null}
            <span className="mono">
              {pos + 1} of {list.length}
            </span>
            {next ? (
              <Link
                href={`${base}/people/${next.personId}`}
                className="btn min-h-[28px] px-2"
                aria-label={`Next: ${next.name}`}
              >
                ›
              </Link>
            ) : null}
          </span>
        )}
      </nav>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-[22px] font-bold">{p.name}</h1>
        <span className="text-[var(--ink-3)]">
          {p.roleLabel}
          {groupNames.length ? ` · ${groupNames.join(", ")}` : ""}
        </span>
      </div>
      <SectionCards attention={[]} cards={cards} initial={section ?? "week"} />
    </div>
  );
}
