import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { getMe } from "@/lib/people";
import { ROLE_LABELS } from "@/lib/access";
import { PasskeyOffer } from "@/components/PasskeyOffer";

export default async function Home() {
  const me = await getMe();

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col px-6 py-10">
      <div className="font-[family-name:var(--font-inter-tight)] text-xl font-bold tracking-wide">SPECTRE</div>
      {me ? (
        <>
          <h1 className="mt-8 font-[family-name:var(--font-inter-tight)] text-3xl font-semibold">
            Welcome, {me.fullName.split(" ")[0]}
          </h1>
          {me.isStaff && (
            <Link href="/admin" className="mt-2 inline-block text-sky-200 underline">
              Spectre staff: courses
            </Link>
          )}
          <PasskeyOffer />
          <ul className="mt-6 space-y-3">
            {me.courses.map((c) => (
              <li key={c.courseId} className="rounded-xl bg-[var(--navy-deep)]">
                <div className="px-4 pt-3">
                  <div className="font-semibold">{c.courseName}</div>
                  <div className="text-sm text-slate-300">{ROLE_LABELS[c.role]}</div>
                </div>
                <div className="mt-2 flex gap-2 px-3 pb-3">
                  <Link href={`/courses/${c.courseId}/chat`} className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-[var(--sky)] font-semibold text-[var(--navy-deep)]">
                    Crew Chat
                  </Link>
                  <Link href={`/courses/${c.courseId}/people`} className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-white/30">
                    People
                  </Link>
                </div>
              </li>
            ))}
            {me.courses.length === 0 && !me.isStaff && (
              <li className="text-slate-300">You haven&apos;t been added to a course yet.</li>
            )}
          </ul>
        </>
      ) : (
        <p className="mt-8 text-slate-200">
          You&apos;re signed in, but you haven&apos;t been added to Spectre. Ask your superintendent to add you.
        </p>
      )}
      <div className="mt-auto pt-10">
        <SignOutButton>
          <button className="min-h-11 rounded-xl border border-white/30 px-4">Sign out</button>
        </SignOutButton>
      </div>
    </main>
  );
}
