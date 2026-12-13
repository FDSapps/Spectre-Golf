"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

// Top-bar pill beside the course name: jump between the course and its
// Crew Chat. Desktop users switch between the two a lot.
export function CourseChatTabs({
  courseHref,
  chatHref,
}: {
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
      </Link>
    </nav>
  );
}
