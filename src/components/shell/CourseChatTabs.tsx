"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { unreadCountAction } from "@/app/courses/[courseId]/chat/unread";

// Top-bar pill beside the course name: jump between the course and its
// Crew Chat. Desktop users switch between the two a lot. Chat shows the
// person's unread messages at this course, checked every 30 seconds.
export function CourseChatTabs({
  courseId,
  courseHref,
  chatHref,
}: {
  courseId: string;
  courseHref: string;
  chatHref: string;
}) {
  const path = usePathname();
  const inChat = path.startsWith(chatHref);

  // "Course" returns to the last course page you were on (Weather, People...).
  const key = `spectre:last:${courseHref}`;
  const [back, setBack] = useState(courseHref);
  useEffect(() => {
    if (!inChat) sessionStorage.setItem(key, path);
    setBack(sessionStorage.getItem(key) ?? courseHref);
  }, [inChat, path, key, courseHref]);

  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (inChat) {
      // Reading happens in the chat itself; hide the count while you're there.
      setUnread(0);
      return;
    }
    let live = true;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      unreadCountAction(courseId)
        .then((n) => live && setUnread(n))
        .catch(() => {});
    };
    check();
    const timer = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [courseId, inChat]);

  return (
    <nav
      aria-label="Course or Crew Chat"
      className="topbar-tabs hidden md:inline-flex"
    >
      <Link
        href={inChat ? back : courseHref}
        aria-current={!inChat ? "page" : undefined}
      >
        Course
      </Link>
      <Link href={chatHref} aria-current={inChat ? "page" : undefined}>
        Chat
        {unread > 0 && (
          <span className="unread-badge" aria-label={`${unread} unread`}>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Link>
    </nav>
  );
}
