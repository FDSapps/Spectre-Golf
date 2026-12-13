"use client";

import { useActionState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import type { FormState } from "@/app/courses/[courseId]/people/actions";

const field = "min-h-11 w-full rounded-lg border border-[#2b4a72] bg-[var(--navy-deep)] px-3 text-base text-white placeholder:text-[#6f87a6]";

export function AddPersonForm({
  action,
  roles,
  defaultRole = "crew",
  submitLabel = "Add person",
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  roles: CourseRole[];
  defaultRole?: CourseRole;
  submitLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-slate-300">Name</span>
        <input name="fullName" required className={field} placeholder="Somchai Prasert" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-slate-300">Phone (with country code)</span>
        <input name="phone" type="tel" className={field} placeholder="+66 81 234 5678" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-slate-300">or email</span>
        <input name="email" type="email" className={field} placeholder="name@course.com" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-slate-300">Language</span>
        <select name="language" className={field} defaultValue="en">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-slate-300">Role</span>
        <select name="role" className={field} defaultValue={defaultRole}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button disabled={pending} className="min-h-11 rounded-lg bg-[var(--sky)] px-5 font-semibold text-[#06213d] disabled:opacity-60">
          {pending ? "Adding…" : submitLabel}
        </button>
        {state.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm text-sky-200">{state.ok}</p>}
      </div>
    </form>
  );
}
