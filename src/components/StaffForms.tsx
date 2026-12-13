"use client";

import { useActionState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import type { StaffFormState } from "@/app/admin/actions";
import { PhoneInput } from "@/components/PhoneInput";
import { PhotoPicker } from "@/components/PhotoPicker";

const field = "field w-full placeholder:text-[var(--ink-3)]";

export type StaffInitial = {
  fullName: string;
  phone: string | null;
  email: string | null;
  language: string;
  jobTitle: string | null;
  startedOn: string | null;
  location: string | null;
  skills: string[];
  bio: string | null;
  photoUrl: string | null;
};

// Add a Spectre staff member, or edit one (when `initial` is given).
export function StaffForm({
  action,
  initial,
  submitLabel,
  profilesReady = true,
}: {
  action: (prev: StaffFormState, form: FormData) => Promise<StaffFormState>;
  initial?: StaffInitial;
  submitLabel: string;
  profilesReady?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  // A fresh form after each successful add; edits keep what was typed.
  const resetKey = initial ? "edit" : (state.ok ?? "");
  const initials = (initial?.fullName ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i, a) => (i === 0 || i === a.length - 1 ? w[0] : ""))
    .join("")
    .toUpperCase();

  return (
    <form key={resetKey} action={formAction} className="grid gap-3 sm:grid-cols-2">
      {profilesReady && (
        <div className="sm:col-span-2">
          <PhotoPicker name="photo" current={initial?.photoUrl} initials={initials || "+"} />
        </div>
      )}
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Name</span>
        <input name="fullName" required defaultValue={initial?.fullName} className={field} />
      </label>
      {profilesReady && (
        <>
          <label className="grid gap-1">
            <span className="text-sm text-[var(--ink-2)]">Role or position</span>
            <input name="jobTitle" defaultValue={initial?.jobTitle ?? undefined} className={field} placeholder="Agronomist" />
          </label>
          <label className="grid gap-1">
            <span className="text-sm text-[var(--ink-2)]">Started with the company</span>
            <input name="startedOn" type="date" defaultValue={initial?.startedOn ?? undefined} className={field} />
          </label>
        </>
      )}
      <div className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Phone</span>
        <PhoneInput name="phone" value={initial?.phone ?? undefined} />
      </div>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Email</span>
        <input name="email" type="email" defaultValue={initial?.email ?? undefined} className={field} placeholder="name@spectre-golf.com" />
      </label>
      {profilesReady && (
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Based in</span>
          <input name="location" defaultValue={initial?.location ?? undefined} className={field} placeholder="Fort Myers, FL" />
        </label>
      )}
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
      {profilesReady && (
        <>
          <label className="grid gap-1 sm:col-span-2">
            <span className="text-sm text-[var(--ink-2)]">Skills</span>
            <input
              name="skills"
              defaultValue={initial?.skills.join(", ")}
              className={field}
              placeholder="Turf agronomy, drone mapping, irrigation audits"
            />
            <span className="text-xs text-[var(--ink-3)]">Separate skills with commas.</span>
          </label>
          <label className="grid gap-1 sm:col-span-2">
            <span className="text-sm text-[var(--ink-2)]">About</span>
            <textarea
              name="bio"
              rows={7}
              defaultValue={initial?.bio ?? undefined}
              className="field w-full py-2.5 leading-relaxed"
              placeholder="Background, experience, what they look after, how courses should work with them…"
            />
          </label>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={pending} className="btn-pri">
          {pending ? "Saving…" : submitLabel}
        </button>
        {state.ok && <p role="status" className="text-sm text-[var(--ok)]">{state.ok}</p>}
        {state.error && <p role="alert" className="text-sm text-[var(--bad)]">{state.error}</p>}
      </div>
    </form>
  );
}
