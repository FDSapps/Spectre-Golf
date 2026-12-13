"use client";

import { useActionState, useState } from "react";
import { LANGUAGES } from "@/lib/i18n";
import { findCountry } from "@/lib/countries";
import type { FormState } from "@/app/clients/actions";
import { CountrySelect } from "@/components/CountrySelect";
import { PhoneInput } from "@/components/PhoneInput";
import { TimeZoneSelect } from "@/components/TimeZoneSelect";
import { MONTHS } from "@/lib/turf";

const field = "field w-full placeholder:text-[var(--ink-3)]";

export type CourseValues = {
  name: string;
  clientId: string | null;
  country: string | null;
  holes: number | null;
  timezone: string | null;
  openMonths: number[] | null;
  latitude: number | null;
  longitude: number | null;
};

// New course (with its first superintendent) or a course's settings.
// The client picker only shows when `clients` is given (Spectre staff).
export function CourseForm({
  action,
  clients,
  initial,
  withSuperintendent = false,
  submitLabel,
  pendingLabel,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  clients?: { id: string; name: string }[];
  initial?: Partial<CourseValues>;
  withSuperintendent?: boolean;
  submitLabel: string;
  pendingLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [country, setCountry] = useState(initial?.country ?? "");
  const [inGroup, setInGroup] = useState(!!initial?.clientId);
  const [yearRound, setYearRound] = useState(!initial?.openMonths);
  const phoneCountry = findCountry(country)?.code ?? "US";

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Course name</span>
        <input
          name="courseName"
          required
          defaultValue={initial?.name}
          className={field}
          placeholder="Ridgeview Country Club"
        />
      </label>
      {clients && (
        <label className="flex items-center gap-2 sm:col-span-2">
          <input
            type="checkbox"
            checked={inGroup}
            onChange={(e) => setInGroup(e.target.checked)}
            className="h-4 w-4"
          />
          <span className="text-sm">
            Part of a larger group (owner, ownership group or management
            company)
          </span>
        </label>
      )}
      {clients && inGroup && (
        <label className="grid gap-1 sm:col-span-2">
          <span className="text-sm text-[var(--ink-2)]">Which group?</span>
          <select
            name="clientId"
            required
            defaultValue={initial?.clientId ?? ""}
            className={field}
          >
            <option value="" disabled>
              Pick a group
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {clients.length === 0 && (
            <span className="text-xs text-[var(--ink-3)]">
              No groups yet. Add one under Clients &amp; Courses, then Clients
              and groups.
            </span>
          )}
        </label>
      )}
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Country</span>
        <CountrySelect
          name="country"
          defaultValue={initial?.country}
          className={field}
          onChange={setCountry}
        />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Holes</span>
        <input
          name="holes"
          type="number"
          min={1}
          defaultValue={initial?.holes ?? undefined}
          className={field}
          placeholder="18"
        />
      </label>
      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Time zone</span>
        <TimeZoneSelect
          name="timezone"
          defaultValue={initial?.timezone ?? undefined}
          className={field}
        />
      </label>

      <label className="grid gap-1 sm:col-span-2">
        <span className="text-sm text-[var(--ink-2)]">Map location</span>
        <input
          name="location"
          defaultValue={
            initial?.latitude != null && initial?.longitude != null
              ? `${initial.latitude}, ${initial.longitude}`
              : ""
          }
          className={field}
          placeholder="26.1420, -81.7948"
          inputMode="decimal"
        />
        <span className="text-xs text-[var(--ink-3)]">
          In Google Maps, right-click the middle of the course and click the
          numbers to copy them, then paste here.
        </span>
      </label>

      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-1 text-sm text-[var(--ink-2)]">
          Golf season
        </legend>
        <input type="hidden" name="seasonShown" value="1" />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="yearRound"
            checked={yearRound}
            onChange={(e) => setYearRound(e.target.checked)}
            className="h-4 w-4"
          />
          <span className="text-sm">Open all year</span>
        </label>
        {!yearRound && (
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Months open"
          >
            {MONTHS.map((m, i) => (
              <label key={m} className="month-chip">
                <input
                  type="checkbox"
                  name="month"
                  value={i + 1}
                  defaultChecked={initial?.openMonths?.includes(i + 1) ?? false}
                />
                <span>{m}</span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      {withSuperintendent && (
        <>
          <h3 className="mt-2 font-semibold sm:col-span-2">
            First superintendent
          </h3>
          <label className="grid gap-1 sm:col-span-2">
            <span className="text-sm text-[var(--ink-2)]">Name</span>
            <input name="fullName" required className={field} />
          </label>
          <div className="grid gap-1">
            <span className="text-sm text-[var(--ink-2)]">Phone</span>
            <PhoneInput
              key={phoneCountry}
              name="phone"
              defaultCountry={phoneCountry}
            />
          </div>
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
        </>
      )}

      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button disabled={pending} className="btn-pri">
          {pending ? pendingLabel : submitLabel}
        </button>
        {state.error && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {state.error}
          </p>
        )}
        {state.ok && (
          <p role="status" className="text-sm text-[var(--ok)]">
            {state.ok}
          </p>
        )}
      </div>
    </form>
  );
}
