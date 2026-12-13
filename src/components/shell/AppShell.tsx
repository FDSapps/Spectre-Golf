import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { COURSE_ROLES, ROLE_LABELS } from "@/lib/access";
import { staffView } from "@/lib/people";
import { clearViewAsAction, setViewAsAction } from "@/app/view-as/actions";
import type { Me } from "@/lib/people";
import type { ShellCourse } from "@/lib/shell";
import { courseDate } from "@/lib/timezones";
import { CourseChatTabs } from "./CourseChatTabs";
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
  chatSwitch,
  children,
}: {
  me: Me | null;
  course?: ShellCourse;
  nav: NavItem[];
  // Course | Chat pill in the top bar, for people who can open both.
  chatSwitch?: { courseId: string; courseHref: string; chatHref: string };
  children: React.ReactNode;
}) {
  const others = (me?.courses ?? []).filter((c) => c.courseId !== course?.id);
  const role =
    course && me?.courses.find((c) => c.courseId === course.id)?.role;
  const staff = staffView(me);
  const today = course ? courseDate(course.timezone, true) : courseDate(null);

  return (
    <div className="shell flex h-dvh flex-col bg-[var(--ground)] text-[var(--ink)]">
      <header className="app-header flex min-h-[52px] shrink-0 items-center gap-3 border-b border-white/10 bg-[var(--navy)] px-3 pt-[env(safe-area-inset-top)] text-[#eef6fc] md:gap-4 md:px-4">
        <div className="flex min-w-0 flex-1 basis-0 items-center gap-3 md:gap-4">
          <PhoneMenu items={nav} />
          <Brand />

          <span
            className="hidden h-6 w-px bg-white/15 sm:block"
            aria-hidden="true"
          />

          {course ? (
            // Inside a course: which course, with a switcher.
            <Dropdown className="min-w-0 max-w-[240px] shrink-0">
              <summary className="flex min-h-10 min-w-0 cursor-pointer list-none items-center gap-2 rounded-lg px-2 hover:bg-white/[.06]">
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-sm font-semibold">
                    {course.name}
                  </span>
                  <span className="hidden truncate text-[11px] text-[#93b0c8] sm:block">
                    {[
                      course.clientName,
                      course.holes && `${course.holes} holes`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Course"}
                  </span>
                </span>
                {(others.length > 0 || staff) && (
                  <span className="text-[#93b0c8]">▾</span>
                )}
              </summary>
              {(others.length > 0 || staff) && (
                <div className="menu-panel left-0">
                  <div className="lbl px-3 pb-1 pt-2">Switch course</div>
                  {others.map((c) => (
                    <Link
                      key={c.courseId}
                      href={`/courses/${c.courseId}`}
                      className="menu-item"
                    >
                      {c.courseName}
                    </Link>
                  ))}
                  <Link
                    href={staff ? "/clients" : "/"}
                    className="menu-item border-t border-[var(--hair)] text-[var(--accent)]"
                  >
                    {staff ? "All clients and courses" : "All my courses"}
                  </Link>
                </div>
              )}
            </Dropdown>
          ) : (
            // Outside a course: where you are across Spectre.
            <span className="hidden truncate text-sm font-semibold sm:inline">
              {staff ? "All clients" : "My courses"}
            </span>
          )}

          {chatSwitch && <CourseChatTabs {...chatSwitch} />}
        </div>

        <label className="hidden h-[34px] w-[min(560px,34vw)] shrink-0 items-center gap-2 rounded-[9px] border border-white/20 bg-white/[.08] px-3 text-[#93b0c8] xl:flex">
          <Icon name="search" size={15} />
          <input
            disabled
            aria-label="Search"
            placeholder={
              course
                ? `Ask Spectre about ${course.name}, or search (coming soon)`
                : staff
                  ? "Search clients, courses and people (coming soon)"
                  : "Search your courses (coming soon)"
            }
            className="flex-1 truncate bg-transparent text-sm text-[#eef6fc] outline-none placeholder:text-[#93b0c8] disabled:cursor-not-allowed"
          />
        </label>

        <div className="flex flex-1 basis-0 items-center justify-end gap-3">
          <span className="mono hidden text-xs text-[#bcd2e4] sm:inline">
            {today}
          </span>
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
                    {me.isStaff
                      ? "Spectre staff"
                      : role
                        ? ROLE_LABELS[role]
                        : ""}
                  </div>
                </div>
                {me.isStaff && (
                  <div className="border-t border-[var(--hair)] pb-1">
                    <div className="lbl px-3 pb-1 pt-2">View as</div>
                    <form action={clearViewAsAction}>
                      <button
                        className="menu-item w-full text-left"
                        aria-pressed={!me.viewAs}
                      >
                        Spectre staff (you)
                        {!me.viewAs && (
                          <span className="ml-auto text-[var(--accent)]">
                            ✓
                          </span>
                        )}
                      </button>
                    </form>
                    {COURSE_ROLES.map((r) => (
                      <form key={r} action={setViewAsAction.bind(null, r)}>
                        <button
                          className="menu-item w-full text-left"
                          aria-pressed={me.viewAs === r}
                        >
                          {ROLE_LABELS[r]}
                          {me.viewAs === r && (
                            <span className="ml-auto text-[var(--accent)]">
                              ✓
                            </span>
                          )}
                        </button>
                      </form>
                    ))}
                  </div>
                )}
                <SignOutButton>
                  <button className="menu-item w-full border-t border-[var(--hair)] text-left">
                    Sign out
                  </button>
                </SignOutButton>
              </div>
            </Dropdown>
          )}
        </div>
      </header>

      {me?.viewAs && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#f0c36d] bg-[#fff6e0] px-4 py-1.5 text-[13px] text-[#6b4a00]">
          <span>
            <b>Viewing as {ROLE_LABELS[me.viewAs]}.</b> Menus and pages show
            what {/^[aeiou]/i.test(ROLE_LABELS[me.viewAs]) ? "an" : "a"}{" "}
            {ROLE_LABELS[me.viewAs].toLowerCase()} would see at any course.
            Anything you save still saves as you.
          </span>
          <form action={clearViewAsAction} className="ml-auto">
            <button className="btn min-h-[30px] bg-white px-3 text-[13px]">
              Back to staff view
            </button>
          </form>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Rail items={nav} />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")
  ).toUpperCase();
}
