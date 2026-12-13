"use client";

import { useActionState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import type { FormState } from "@/app/courses/[courseId]/people/actions";

const field = "field w-full placeholder:text-[var(--ink-3)]";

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
        <span className="text-sm text-[var(--ink-2)]">Name</span>
        <input name="fullName" required className={field} placeholder="Somchai Prasert" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Phone (with country code)</span>
        <input name="phone" type="tel" className={field} placeholder="+66 81 234 5678" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">or email</span>
        <input name="email" type="email" className={field} placeholder="name@course.com" />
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
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Role</span>
        <select name="role" className={field} defaultValue={defaultRole}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Adding…" : submitLabel}
        </button>
        {state.error && <p role="alert" className="text-sm text-[var(--bad)]">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm text-[var(--accent)]">{state.ok}</p>}
      </div>
    </form>
  );
}
