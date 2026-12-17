import { notFound } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { supabaseForUser } from "@/lib/supabase";
import { CourseForm } from "@/components/CourseForm";
import { updateCourseAction } from "@/app/clients/actions";
import { DeleteCourse } from "@/components/DeleteCourse";
import { courseDeletionReach } from "@/lib/delete-course";

export const dynamic = "force-dynamic";

// Course details. Spectre staff and anyone with "Edit course settings".
export default async function CourseSettingsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access?.settings) notFound();

  const db = await supabaseForUser();
  const [{ data: course }, { data: clients }] = await Promise.all([
    db
      .from("courses")
      .select(
        "name, country, holes, timezone, organization_id, open_months, latitude, longitude",
      )
      .eq("id", courseId)
      .maybeSingle(),
    staffView(me)
      ? db.from("organizations").select("id, name").order("name")
      : Promise.resolve({ data: null }),
  ]);
  if (!course) notFound();
  const reach = staffView(me) ? await courseDeletionReach(courseId) : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 md:px-6">
      <h1 className="text-[22px] font-bold">Course settings</h1>
      <p className="text-[var(--ink-3)]">{course.name}</p>
      <section className="card mt-5 p-5">
        <CourseForm
          action={updateCourseAction.bind(null, courseId)}
          clients={staffView(me) ? (clients ?? []) : undefined}
          initial={{
            name: course.name,
            clientId: course.organization_id,
            country: course.country,
            holes: course.holes,
            timezone: course.timezone,
            openMonths: course.open_months,
            latitude: course.latitude,
            longitude: course.longitude,
          }}
          submitLabel="Save"
          pendingLabel="Saving…"
        />
      </section>
      {reach && (
        <section className="card mt-5 p-5">
          <h2 className="text-[15px] font-bold">Delete course</h2>
          <p className="mb-3 text-sm text-[var(--ink-3)]">Spectre staff only.</p>
          <DeleteCourse
            courseId={courseId}
            name={reach.name}
            people={reach.people}
            accountsDeleted={reach.accountsDeleted}
            files={reach.files}
          />
        </section>
      )}
    </div>
  );
}
