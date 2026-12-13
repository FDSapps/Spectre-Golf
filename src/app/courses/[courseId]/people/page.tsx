import { redirect } from "next/navigation";

// People live on the course page's People card (tiles, list, + to add);
// each person has their own record at /people/[personId].
export default async function PeoplePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  redirect(`/courses/${courseId}?section=people`);
}
