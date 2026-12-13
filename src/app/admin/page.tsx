import { redirect } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import { buildNav } from "@/lib/shell";
import { LANGUAGES } from "@/lib/i18n";
import { ROLE_LABELS } from "@/lib/access";
import { loadStaff, timeSince, type StaffMember } from "@/lib/staff";
import { AppShell } from "@/components/shell/AppShell";
import {
  SectionCards,
  type Attention,
  type SectionCard,
} from "@/components/SectionCards";
import { StaffForm } from "@/components/StaffForms";
import {
  addStaffAction,
  removeStaffAction,
  updateStaffAction,
} from "./actions";

export const dynamic = "force-dynamic";

const date = (iso: string | number) =>
  new Date(
    typeof iso === "string" && iso.length === 10 ? iso + "T00:00:00Z" : iso,
  ).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: typeof iso === "string" && iso.length === 10 ? "UTC" : undefined,
  });
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

// Spectre staff: a card per person; the chosen person's details open beside
// the cards. Clients and courses have their own page.
export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string }>;
}) {
  const me = await getMe();
  if (!me || !staffView(me)) redirect("/");
  const { section } = await searchParams;
  const { staff, profilesReady, courseCount } = await loadStaff();

  const cards: SectionCard[] = staff.map((s) =>
    staffCard(s, me.personId, courseCount, profilesReady),
  );
  cards.push({
    id: "add",
    variant: "add",
    title: "+ Add a staff member",
    pill: { label: "", tone: "acc" },
    facts: [],
    groups: [],
    note: profilesReady
      ? undefined
      : "Badge photos, positions, start dates, skills and bios switch on once supabase/migrations/20261213100000_staff_profiles.sql is run in the Supabase SQL editor. Until then only name, phone, email and language are saved.",
    extra: (
      <StaffForm
        key="add"
        action={addStaffAction}
        submitLabel="Add to staff"
        profilesReady={profilesReady}
      />
    ),
  });

  const attention: Attention[] = [];
  if (!profilesReady)
    attention.push({
      title: "Staff details not switched on",
      detail:
        "Photos, roles, skills and bios save once the staff profiles SQL is run in Supabase.",
      tone: "warn",
      go: { label: "How", section: "add" },
    });
  const notSignedIn = staff.filter((s) => !s.signedIn);
  if (notSignedIn.length)
    attention.push({
      title: `${notSignedIn.length} not signed in yet`,
      detail: notSignedIn.map((s) => s.fullName).join(", "),
      tone: "info",
      go: { label: "See", section: notSignedIn[0].id },
    });

  return (
    <AppShell me={me} nav={buildNav(me)}>
      <div className="px-4 py-6 md:px-6">
        <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
          <h1 className="text-[22px] font-bold">Spectre staff</h1>
          <span className="mono text-sm text-[var(--ink-3)]">
            {staff.length} {staff.length === 1 ? "person" : "people"}
          </span>
          <p className="w-full text-[var(--ink-3)]">
            The people who run Spectre. Pick a card to see their details.
          </p>
        </div>
        <SectionCards attention={attention} cards={cards} initial={section} />
      </div>
    </AppShell>
  );
}

function staffCard(
  s: StaffMember,
  myId: string,
  courseCount: number,
  profilesReady: boolean,
): SectionCard {
  const p = s.profile;
  const isMe = s.id === myId;
  const language =
    LANGUAGES.find((l) => l.code === s.language)?.label ?? s.language;
  return {
    id: s.id,
    title: s.fullName + (isMe ? " (you)" : ""),
    subtitle: p.jobTitle ?? "Spectre staff",
    avatar: initials(s.fullName),
    photoUrl: p.photoUrl,
    pill: s.signedIn
      ? { label: "Active", tone: "ok" }
      : { label: "Not signed in", tone: "wait" },
    facts: [
      { k: "Phone", v: s.phone },
      { k: "Email", v: s.email },
      { k: "With Spectre", v: p.startedOn ? timeSince(p.startedOn) : null },
    ],
    more: "Details ›",
    groups: [
      {
        title: "Contact",
        fields: [
          { k: "Phone", v: s.phone },
          { k: "Email", v: s.email },
          { k: "Language", v: language },
          { k: "Based in", v: p.location },
        ],
      },
      {
        title: "Role",
        fields: [
          { k: "Position", v: p.jobTitle },
          { k: "Access", v: "Spectre staff: every client and course" },
          { k: "Started", v: p.startedOn ? date(p.startedOn) : null },
          {
            k: "Time with Spectre",
            v: p.startedOn ? timeSince(p.startedOn) : null,
          },
        ],
      },
      {
        title: "Account",
        fields: [
          {
            k: "Status",
            v: s.signedIn ? "Has signed in" : "Added, hasn't signed in yet",
          },
          {
            k: "Last signed in",
            v: s.lastSignInAt ? date(s.lastSignInAt) : null,
          },
          { k: "Added to Spectre", v: date(s.createdAt) },
          { k: "Added by", v: s.addedBy },
        ],
      },
    ],
    chips: [
      { title: "Skills", items: p.skills, empty: "No skills listed yet." },
    ],
    text: {
      title: "About",
      body: p.bio,
      empty: "Nothing written yet. Use Edit below to describe this person.",
    },
    tables: [
      {
        title: `Courses they can see · all ${courseCount}`,
        head: ["Course", "Their role there"],
        rows: s.memberships.map((m) => [m.courseName, ROLE_LABELS[m.role]]),
        empty: `As Spectre staff they can see all ${courseCount} ${courseCount === 1 ? "course" : "courses"}. They aren't a member of any course themselves.`,
      },
    ],
    extra: (
      <div
        key={s.id}
        className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3"
      >
        <details>
          <summary className="btn inline-flex cursor-pointer list-none items-center text-sm">
            Edit details
          </summary>
          <div className="pt-3">
            <StaffForm
              action={updateStaffAction.bind(null, s.id)}
              initial={{
                fullName: s.fullName,
                phone: s.phone,
                email: s.email,
                language: s.language,
                jobTitle: p.jobTitle,
                startedOn: p.startedOn,
                location: p.location,
                skills: p.skills,
                bio: p.bio,
                photoUrl: p.photoUrl,
              }}
              submitLabel="Save"
              profilesReady={profilesReady}
            />
          </div>
        </details>
        {!isMe && (
          <form action={removeStaffAction.bind(null, s.id)}>
            <button className="btn text-sm text-[var(--bad)]">
              Remove from staff
            </button>
          </form>
        )}
      </div>
    ),
  };
}
