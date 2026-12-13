import { notFound } from "next/navigation";
import { getMe } from "@/lib/people";
import { buildNav, getCourseAccess } from "@/lib/shell";
import { AppShell } from "@/components/shell/AppShell";

export const dynamic = "force-dynamic";

export default async function CourseLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const access = await getCourseAccess(me, courseId);
  if (!access) notFound();

  return (
    <AppShell
      me={me}
      course={access.course}
      nav={buildNav(me, access)}
      chatSwitch={
        access.overview && access.chat
          ? {
              courseId,
              courseHref: `/courses/${courseId}`,
              chatHref: `/courses/${courseId}/chat`,
            }
          : undefined
      }
    >
      {children}
    </AppShell>
  );
}
