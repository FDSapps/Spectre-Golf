"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/clients/actions";
import { CountrySelect } from "@/components/CountrySelect";
import { TimeZoneSelect } from "@/components/TimeZoneSelect";
import { MONTHS } from "@/lib/turf";

export type CourseDetailValues = {
  name: string;
  clientId: string | null;
  country: string | null;
  holes: number | null;
  timezone: string | null;
  openMonths: number[] | null;
  latitude: number | null;
  longitude: number | null;
  address: string | null;
  access: "public" | "private";
};

const field = "field w-full placeholder:text-[var(--ink-3)]";

// One label + box row, laid out like the read-only view. Defined outside the
// form so typing never remounts the boxes.
function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid items-center gap-1 sm:grid-cols-[150px_1fr] sm:gap-3">
      <span className="text-[12.5px] text-[var(--ink-3)]">{label}</span>
      <div>{children}</div>
    </div>
  );
}

// Course details edited in place: the same Course and Location sections as
// the read-only view, with each value turned into a box.
export function CourseDetailsEdit({
  action,
  initial,
  clients,
  doneHref,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  initial: CourseDetailValues;
  clients?: { id: string; name: string }[];
  doneHref: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});
  const [inGroup, setInGroup] = useState(!!initial.clientId);
  const [yearRound, setYearRound] = useState(!initial.openMonths);
  const [access, setAccess] = useState(initial.access);

  useEffect(() => {
    if (state.ok) router.push(doneHref);
  }, [state.ok, doneHref, router]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="addressShown" value="1" />
      <input type="hidden" name="seasonShown" value="1" />
      <div className="grid gap-x-8 gap-y-4 xl:grid-cols-2">
        <section className="flex flex-col gap-2.5 border-t border-[var(--hair)] pt-2.5">
          <span className="lbl">Course</span>
          <Row label="Name">
            <input
              name="courseName"
              required
              defaultValue={initial.name}
              className={field}
            />
          </Row>
          {clients && (
            <Row label="Client">
              <div className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={inGroup}
                    onChange={(e) => setInGroup(e.target.checked)}
                    className="h-4 w-4"
                  />
                  Part of a larger group
                </span>
                {inGroup && (
                  <select
                    name="clientId"
                    required
                    defaultValue={initial.clientId ?? ""}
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
                )}
              </div>
            </Row>
          )}
          <Row label="Holes">
            <input
              name="holes"
              type="number"
              min={1}
              defaultValue={initial.holes ?? undefined}
              className={`${field} max-w-[120px]`}
              placeholder="18"
            />
          </Row>
          <Row label="Public or private">
            <input type="hidden" name="access" value={access} />
            <div
              className="inline-flex rounded-full border border-[var(--hair-2)] p-0.5"
              role="radiogroup"
            >
              {(["public", "private"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={access === a}
                  className={`rounded-full px-4 py-1 text-sm ${access === a ? "bg-[var(--accent)] text-white" : "text-[var(--ink-2)]"}`}
                  onClick={() => setAccess(a)}
                >
                  {a === "public" ? "Public" : "Private"}
                </button>
              ))}
            </div>
          </Row>
          <Row label="Time zone">
            <TimeZoneSelect
              name="timezone"
              defaultValue={initial.timezone ?? undefined}
              className={field}
            />
          </Row>
          <Row label="Golf season">
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="yearRound"
                  checked={yearRound}
                  onChange={(e) => setYearRound(e.target.checked)}
                  className="h-4 w-4"
                />
                Open all year
              </span>
              {!yearRound && (
                <div className="flex flex-wrap gap-1.5">
                  {MONTHS.map((m, i) => (
                    <label key={m} className="month-chip">
                      <input
                        type="checkbox"
                        name="month"
                        value={i + 1}
                        defaultChecked={
                          initial.openMonths?.includes(i + 1) ?? false
                        }
                      />
                      <span>{m}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </Row>
        </section>

        <section className="flex flex-col gap-2.5 border-t border-[var(--hair)] pt-2.5">
          <span className="lbl">Location</span>
          <Row label="Address">
            <textarea
              name="address"
              rows={2}
              defaultValue={initial.address ?? ""}
              className={field}
              placeholder="1234 Fairway Dr, Naples, FL 34102"
            />
          </Row>
          <Row label="Country">
            <CountrySelect
              name="country"
              defaultValue={initial.country}
              className={field}
            />
          </Row>
          <Row label="Coordinates">
            <input
              name="location"
              defaultValue={
                initial.latitude != null && initial.longitude != null
                  ? `${initial.latitude}, ${initial.longitude}`
                  : ""
              }
              className={field}
              placeholder="26.1420, -81.7948"
              inputMode="decimal"
            />
            <span className="mt-1 block text-xs text-[var(--ink-3)]">
              In Google Maps, right-click the middle of the course and click the
              numbers to copy them.
            </span>
          </Row>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => router.push(doneHref)}
        >
          Cancel
        </button>
        {state.error && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
