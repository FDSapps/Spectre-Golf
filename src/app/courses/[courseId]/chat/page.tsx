import Link from "next/link";
import { notFound } from "next/navigation";
import { getMe, staffView } from "@/lib/people";
import { supabaseAdmin } from "@/lib/supabase";
import { getCourseAccess } from "@/lib/shell";
import {
  inChat,
  managesChannels,
  seesAllTeams,
  type RosterMember,
} from "@/lib/chat-rules";
import { chatConfigured, syncCourseChat } from "@/lib/stream";
import { CrewChat } from "@/components/chat/CrewChat";
import { chatText } from "@/lib/chat-i18n";

export const dynamic = "force-dynamic";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const me = await getMe();
  if (!me) notFound();
  const t = chatText(me.language);

  const membership = me.courses.find((c) => c.courseId === courseId);
  let courseName = membership?.courseName;
  if (!courseName && me.isStaff) {
    const { data } = await supabaseAdmin()
      .from("courses")
      .select("name")
      .eq("id", courseId)
      .maybeSingle();
    courseName = data?.name;
  }
  if (!courseName) notFound();

  if (!chatConfigured()) {
    return (
      <Notice title={t.title} back={t.home}>
        {t.notSetUp}
      </Notice>
    );
  }

  const staffViewer =
    me.isStaff && !membership
      ? { personId: me.personId, fullName: me.fullName, language: me.language }
      : undefined;
  const roster = await syncCourseChat(courseId, { staffViewer });
  const mine = roster.find((m) => m.personId === me.personId);

  // Staff viewing as an owner/GM see what an owner/GM without "See crew chat" sees.
  if (
    (mine && !inChat(mine) && !me.isStaff) ||
    (me.viewAs === "owner_gm" && !membership)
  ) {
    return (
      <Notice title={t.title} back={t.home}>
        {t.noAccess}
      </Notice>
    );
  }

  const viewer: RosterMember = mine ?? {
    personId: me.personId,
    fullName: me.fullName,
    language: me.language,
    role: me.viewAs ?? "superintendent",
    status: "active",
    extra: [],
  };

  const people = roster
    .filter(inChat)
    .map((m) => ({
      personId: m.personId,
      fullName: m.fullName,
      role: m.role,
      always: seesAllTeams(m),
    }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName));

  return (
    <div className="h-full min-h-0">
      <CrewChat
        apiKey={process.env.NEXT_PUBLIC_STREAM_API_KEY!}
        courseId={courseId}
        courseName={courseName}
        courseHref={
          (await getCourseAccess(me, courseId))?.overview
            ? `/courses/${courseId}`
            : undefined
        }
        me={{
          id: me.personId,
          name: me.fullName,
          language: (me.language || "en").slice(0, 2),
        }}
        canManage={staffView(me) || managesChannels(viewer)}
        people={people}
        names={Object.fromEntries(roster.map((m) => [m.personId, m.fullName]))}
      />
    </div>
  );
}

// Crew Chat keeps its dark navy look inside the light Spectre frame.
function Dark({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-full overflow-y-auto bg-[var(--navy)] text-white">
      {children}
    </div>
  );
}

function Notice({
  title,
  back,
  children,
}: {
  title: string;
  back: string;
  children: React.ReactNode;
}) {
  return (
    <Dark>
      <div className="mx-auto w-full max-w-xl px-6 py-8">
        <Link href="/" className="text-sm text-sky-300">
          ← {back}
        </Link>
        <h1 className="mt-6 font-[family-name:var(--font-inter-tight)] text-2xl font-semibold">
          {title}
        </h1>
        <p className="mt-4 text-slate-200">{children}</p>
      </div>
    </Dark>
  );
}
