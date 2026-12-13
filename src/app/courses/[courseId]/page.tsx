import { notFound, redirect } from "next/navigation";
import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";

// A course's front door. Until the module pages are built it opens Crew Chat,
// or People for owners/GMs who aren't in chat.
export default async function CoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();
  if (access.chat) redirect(`/courses/${courseId}/chat`);
  if (access.people) redirect(`/courses/${courseId}/people`);
  redirect("/");
}
