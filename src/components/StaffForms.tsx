"use client";

import { useActionState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import type { StaffFormState } from "@/app/admin/actions";
import { PhoneInput } from "@/components/PhoneInput";

const field = "field w-full placeholder:text-[var(--ink-3)]";

type Person = { fullName: string; phone: string | null; email: string | null; language: string };

// Add a Spectre staff member, or edit one (when `initial` is given).
export function StaffForm({
  action,
  initial,
  submitLabel,
}: {
  action: (prev: StaffFormState, form: FormData) => Promise<StaffFormState>;
  initial?: Person;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  // A new form after each successful add; edits keep what was typed.
  const resetKey = initial ? "edit" : (state.ok ?? "");
  return (
    <form key={resetKey} action={formAction} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Name</span>
        <input name="fullName" required defaultValue={initial?.fullName} className={field} />
      </label>
      <div className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Phone</span>
        <PhoneInput name="phone" value={initial?.phone ?? undefined} />
      </div>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">or email</span>
        <input name="email" type="email" defaultValue={initial?.email ?? undefined} className={field} placeholder="name@spectre-golf.com" />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Language</span>
        <select name="language" className={field} defaultValue={initial?.language ?? "en"}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={pending} className="btn-pri">
          {pending ? "Saving…" : submitLabel}
        </button>
        {state.error && <p role="alert" className="text-sm text-[var(--bad)]">{state.error}</p>}
        {state.ok && <p role="status" className="text-sm text-[var(--ok)]">{state.ok}</p>}
      </div>
    </form>
  );
}
