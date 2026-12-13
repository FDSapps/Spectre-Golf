import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { ROLE_LABELS } from "@/lib/access";
import type { Me } from "@/lib/people";
import type { ShellCourse } from "@/lib/shell";
import { Dropdown } from "./Dropdown";
import { Icon } from "./icons";
import { Brand, PhoneMenu, Rail } from "./Nav";
import type { NavItem } from "./nav";

// Spectre's frame around every signed-in screen: dark navy top bar, labelled
// icon rail on the left (a slide-in menu on phones), light content area.
// Follows the Spectre UI mockup (ControlPoint skeleton).
export function AppShell({
  me,
  course,
  nav,
  children,
}: {
  me: Me | null;
  course?: ShellCourse;
  nav: NavItem[];
  children: React.ReactNode;
}) {
  const others = (me?.courses ?? []).filter((c) => c.courseId !== course?.id);
  const role = course && me?.courses.find((c) => c.courseId === course.id)?.role;
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: course?.timezone || undefined,
  });

  return (
    <div className="shell flex h-dvh flex-col bg-[var(--ground)] text-[var(--ink)]">
      <header className="app-header flex min-h-[52px] shrink-0 items-center gap-3 border-b border-white/10 bg-[var(--navy)] px-3 pt-[env(safe-area-inset-top)] text-[#eef6fc] md:gap-4 md:px-4">
        <PhoneMenu items={nav} />
        <Brand />

        {course && (
          <Dropdown className="min-w-0">
            <summary className="flex h-9 min-w-0 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-white/10 px-3 text-sm font-medium">
              <span className="truncate">{course.name}</span>
              {course.holes && <span className="hidden text-[#93b0c8] sm:inline">· {course.holes} holes</span>}
              {(others.length > 0 || me?.isStaff) && <span className="text-[#93b0c8]">▾</span>}
            </summary>
            {(others.length > 0 || me?.isStaff) && (
              <div className="menu-panel left-0">
                <div className="lbl px-3 pb-1 pt-2">Switch course</div>
                {others.map((c) => (
                  <Link key={c.courseId} href={`/courses/${c.courseId}`} className="menu-item">
                    {c.courseName}
                  </Link>
                ))}
                {me?.isStaff && (
                  <Link href="/admin" className="menu-item text-[var(--accent)]">
                    All courses
                  </Link>
                )}
              </div>
            )}
          </Dropdown>
        )}

        <label className="hidden h-[34px] max-w-[520px] flex-1 items-center gap-2 rounded-[9px] border border-white/20 bg-white/[.08] px-3 text-[#93b0c8] lg:flex">
          <Icon name="search" size={15} />
          <input
            disabled
            aria-label="Ask Spectre or search"
            placeholder="Ask Spectre, or search (coming soon)"
            className="flex-1 bg-transparent text-sm text-[#eef6fc] outline-none placeholder:text-[#93b0c8] disabled:cursor-not-allowed"
          />
        </label>

        <div className="ml-auto flex items-center gap-3">
          <span className="mono hidden text-xs text-[#bcd2e4] sm:inline">{today}</span>
          {me && (
            <Dropdown>
              <summary
                className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full border border-[rgba(86,182,240,.55)] bg-[rgba(86,182,240,.2)] text-xs font-semibold text-[#8fd4f8]"
                aria-label="Account"
              >
                {initials(me.fullName)}
              </summary>
              <div className="menu-panel right-0">
                <div className="px-3 pb-2 pt-2.5">
                  <div className="font-semibold">{me.fullName}</div>
                  <div className="text-xs text-[var(--ink-3)]">
                    {me.isStaff ? "Spectre staff" : role ? ROLE_LABELS[role] : ""}
                  </div>
                </div>
                <SignOutButton>
                  <button className="menu-item w-full border-t border-[var(--hair)] text-left">Sign out</button>
                </SignOutButton>
              </div>
            </Dropdown>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <Rail items={nav} />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
