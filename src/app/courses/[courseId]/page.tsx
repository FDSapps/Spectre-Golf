import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseAdmin, supabaseForUser } from "@/lib/supabase";
import { chatConfigured } from "@/lib/stream";
import { courseSections, type MemberFacts } from "@/lib/course-sections";
import type { CoursePermission, CourseRole } from "@/lib/access";
import { SectionCards } from "@/components/SectionCards";
import { CourseDetailsEdit } from "@/components/CourseDetailsEdit";
import { PeopleList } from "@/components/crew/PeopleList";
import { AddPersonForm } from "@/components/AddPersonForm";
import { loadCrew } from "@/lib/crew-data";
import { findCountry } from "@/lib/countries";
import { addPersonAction } from "./people/actions";
import { PasskeyOffer } from "@/components/PasskeyOffer";
import { TurfForm } from "@/components/TurfForm";
import { saveTurfAction } from "./turf-actions";
import { groupExceptions, type Grass, type TurfRow } from "@/lib/turf";
import { updateCourseAction } from "@/app/clients/actions";
import { DeleteCourse } from "@/components/DeleteCourse";
import { courseDeletionReach } from "@/lib/delete-course";

export const dynamic = "force-dynamic";

type MemberRow = {
  person_id: string;
  role: CourseRole;
  status: MemberFacts["status"];
  person: {
    full_name: string;
    phone: string | null;
    email: string | null;
    preferred_language: string;
  } | null;
};

// A course's own page: the ControlPoint record layout. Crew go to Crew Chat.
export default async function CoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ section?: string; edit?: string }>;
}) {
  const { courseId } = await params;
  const { section, edit } = await searchParams;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (!access.overview)
    redirect(access.chat ? `/courses/${courseId}/chat` : "/");

  const db = access.role ? await supabaseForUser() : supabaseAdmin();
  const [{ data: course }, { data: rows }, { data: grants }] =
    await Promise.all([
      db
        .from("courses")
        .select(
          "id, name, country, holes, timezone, created_at, organization_id, open_months, latitude, longitude, address, access",
        )
        .eq("id", courseId)
        .single(),
      db
        .from("course_members")
        .select(
          "person_id, role, status, person:people!course_members_person_id_fkey(full_name, phone, email, preferred_language)",
        )
        .eq("course_id", courseId),
      db
        .from("member_permissions")
        .select("person_id, permission")
        .eq("course_id", courseId),
    ]);
  if (!course) notFound();

  const members: MemberFacts[] = ((rows ?? []) as unknown as MemberRow[]).map(
    (r) => ({
      personId: r.person_id,
      fullName: r.person?.full_name ?? "Unknown",
      role: r.role,
      status: r.status,
      contact: r.person?.phone ?? r.person?.email ?? null,
      language: r.person?.preferred_language ?? "en",
      extra: (grants ?? [])
        .filter((g) => g.person_id === r.person_id)
        .map((g) => g.permission as CoursePermission),
    }),
  );

  const [{ data: turfRows }, { data: grassRows }] = await Promise.all([
    db
      .from("course_turf")
      .select("hole, feature, grass, overseed, overseed_from, overseed_to")
      .eq("course_id", courseId),
    db
      .from("turf_grasses")
      .select("id, name, species, season, active")
      .order("sort"),
  ]);
  const turf = (turfRows ?? []) as TurfRow[];
  const allGrasses = (grassRows ?? []) as (Grass & { active: boolean })[];

  const { attention, cards } = courseSections(
    {
      id: course.id,
      name: course.name,
      country: course.country,
      holes: course.holes,
      timezone: course.timezone,
      clientName: access.course.clientName,
      createdAt: course.created_at,
      openMonths: course.open_months,
      turf,
      grasses: allGrasses,
      address: course.address,
      access: course.access === "private" ? "private" : "public",
      latitude: course.latitude,
      longitude: course.longitude,
    },
    members,
    {
      isStaff: staffView(me),
      canSettings: access.settings,
      canPeople: access.people,
      canChat: access.chat,
      chatOn: chatConfigured(),
    },
  );

  // People: tiles for the full crew and each crew group over a list of
  // people; a row opens the person's record, the + adds someone.
  const peopleCard = cards.find((c) => c.id === "people");
  if (peopleCard) {
    const userDb = await supabaseForUser();
    const [crew, { data: canAdd }, { data: canSchedule }] = await Promise.all([
      loadCrew(db, courseId),
      userDb.rpc("has_course_permission", { c: courseId, p: "add_people" }),
      userDb.rpc("has_course_permission", {
        c: courseId,
        p: "manage_schedule",
      }),
    ]);
    const roles: CourseRole[] = staffView(me)
      ? ["superintendent", "assistant", "owner_gm", "crew"]
      : ["assistant", "owner_gm", "crew"];
    peopleCard.tables = [];
    peopleCard.extra = (
      <PeopleList
        key="people"
        courseId={courseId}
        people={crew.people}
        groups={crew.groups}
        canManage={!!canAdd || !!canSchedule}
        addForm={
          canAdd ? (
            <AddPersonForm
              action={addPersonAction.bind(null, courseId)}
              roles={roles}
              defaultCountry={findCountry(course.country)?.code}
            />
          ) : undefined
        }
      />
    );
  }

  // Course settings open right in the Course details panel.
  if (access.settings) {
    const { data: clients } = staffView(me)
      ? await supabaseAdmin()
          .from("organizations")
          .select("id, name")
          .order("name")
      : { data: null };
    // Turf edits in place too, from an "Edit" pill at the top right.
    const turfCard = cards.find((c) => c.id === "turf");
    if (turfCard) {
      const here = `/courses/${courseId}?section=turf`;
      turfCard.open =
        edit === "turf"
          ? undefined
          : { label: "Edit", href: `${here}&edit=turf` };
      if (edit === "turf") {
        const holes = course.holes ?? 18;
        turfCard.tables = [];
        turfCard.extra = (
          <TurfForm
            key="edit-turf"
            action={saveTurfAction.bind(null, courseId, holes)}
            holes={holes}
            rows={turf}
            exceptions={groupExceptions(turf.filter((r) => r.hole <= holes))}
            grasses={allGrasses.filter(
              (g) =>
                g.active ||
                turf.some((r) => r.grass === g.id || r.overseed === g.id),
            )}
            doneHref={here}
          />
        );
      }
    }
    // Edit in place: an "Edit" pill at the top right turns the Course and
    // Location values into boxes.
    const details = cards.find((c) => c.id === "details");
    if (details) {
      const here = `/courses/${courseId}?section=details`;
      details.open =
        edit === "1" ? undefined : { label: "Edit", href: `${here}&edit=1` };
      if (edit === "1") {
        details.groups = [];
        const reach = staffView(me)
          ? await courseDeletionReach(courseId)
          : null;
        details.extra = (
          <>
            <CourseDetailsEdit
              key="edit"
              action={updateCourseAction.bind(null, courseId)}
              clients={staffView(me) ? (clients ?? []) : undefined}
              doneHref={here}
              initial={{
                name: course.name,
                clientId: course.organization_id,
                country: course.country,
                holes: course.holes,
                timezone: course.timezone,
                openMonths: course.open_months,
                latitude: course.latitude,
                longitude: course.longitude,
                address: course.address,
                access: course.access === "private" ? "private" : "public",
              }}
            />
            {reach && (
              <div className="mt-4 border-t border-[var(--hair)] pt-4">
                <DeleteCourse
                  courseId={courseId}
                  name={reach.name}
                  people={reach.people}
                  accountsDeleted={reach.accountsDeleted}
                  files={reach.files}
                />
              </div>
            )}
          </>
        );
      }
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-5 md:px-6">
      {staffView(me) && (
        <nav
          aria-label="Breadcrumb"
          className="hidden flex-wrap sm:flex items-center gap-2 text-[12.5px] text-[var(--ink-3)]"
        >
          <Link href="/clients" className="text-[var(--accent)]">
            Clients &amp; Courses
          </Link>
          {access.course.clientName && (
            <>
              <span>/</span>
              <span>{access.course.clientName}</span>
            </>
          )}
          <span>/</span>
          <span className="font-semibold text-[var(--ink)]">{course.name}</span>
        </nav>
      )}

      <section
        aria-label="Course"
        className="card flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3"
      >
        <div className="flex min-w-[220px] flex-col">
          <h1 className="text-[22px] font-bold leading-tight">{course.name}</h1>
          <span className="text-[12.5px] text-[var(--ink-2)]">
            {[
              access.course.clientName,
              course.country,
              course.holes && `${course.holes} holes`,
            ]
              .filter(Boolean)
              .join(" · ") || "No details yet"}
          </span>
        </div>
      </section>

      <PasskeyOffer />

      <SectionCards
        attention={attention}
        cards={cards}
        initial={cards.some((c) => c.id === section) ? section : undefined}
        notInUse="Module sections (Weather, Ground Sensors, Stress Maps, Irrigation, Fertility and the rest) appear here as each one is built and connected."
      />
    </div>
  );
}
