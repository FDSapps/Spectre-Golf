"use server";

import { getMe } from "@/lib/people";
import { getCourseAccess } from "@/lib/shell";
import { chatConfigured, unreadAtCourse } from "@/lib/stream";

// The signed-in person's unread chat messages at this course. Zero when chat
// isn't set up, they can't use chat here, or the lookup fails.
export async function unreadCountAction(courseId: string): Promise<number> {
  if (!chatConfigured()) return 0;
  const me = await getMe();
  if (!me) return 0;
  const access = await getCourseAccess(me, courseId);
  if (!access?.chat) return 0;
  try {
    return await unreadAtCourse(courseId, me.personId);
  } catch {
    return 0;
  }
}
