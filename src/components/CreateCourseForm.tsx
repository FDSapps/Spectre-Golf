"use client";

import { useActionState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import { createCourseAction } from "@/app/admin/actions";

const field = "field w-full placeholder:text-[var(--ink-3)]";

export function CreateCourseForm() {
  const [state, action, pending] = useActionState(createCourseAction, {});
  const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Course name</span>
        <input name="courseName" required className={field} placeholder="Ridgeview Country Club" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Country</span>
        <input name="country" className={field} placeholder="Thailand" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Holes</span>
        <input name="holes" type="number" min={1} className={field} placeholder="18" />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Time zone</span>
        <input name="timezone" defaultValue={tz} className={field} placeholder="Asia/Bangkok" />
      </label>
      <h3 className="mt-2 font-semibold sm:col-span-2">First superintendent</h3>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Name</span>
        <input name="fullName" required className={field} />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Phone (with country code)</span>
        <input name="phone" type="tel" className={field} placeholder="+1 512 555 0100" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">or email</span>
        <input name="email" type="email" className={field} />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Language</span>
        <select name="language" className={field} defaultValue="en">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Creating…" : "Create course"}
        </button>
        {state.error && <p role="alert" className="text-sm text-[var(--bad)]">{state.error}</p>}
      </div>
    </form>
  );
}
