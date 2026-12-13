"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/app/clients/actions";
import {
  MONTHS,
  TURF_FEATURES,
  type Grass,
  type TurfException,
  type TurfFeature,
  type TurfRow,
  type TurfSpec,
} from "@/lib/turf";

type Spec = TurfSpec;
const blank: Spec = {
  grass: "",
  overseed: null,
  overseed_from: null,
  overseed_to: null,
};

// Edits a course's turf in place: the grass (and any overseed) for each
// area on every hole, then the holes that differ, such as greens on holes
// 1-9 after a renovation. Grass names come only from the official list.
export function TurfForm({
  action,
  holes,
  rows,
  exceptions: initialExceptions,
  grasses,
  doneHref,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  holes: number;
  rows: TurfRow[];
  exceptions: TurfException[];
  grasses: Grass[];
  doneHref: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.ok) router.push(doneHref);
  }, [state.ok, doneHref, router]);

  const [all, setAll] = useState<Record<string, Spec>>(() =>
    Object.fromEntries(
      TURF_FEATURES.map((f) => {
        const r = rows.find((x) => x.hole === 0 && x.feature === f.key);
        return [f.key, r ? { ...r } : { ...blank }];
      }),
    ),
  );
  const [exceptions, setExceptions] =
    useState<TurfException[]>(initialExceptions);

  const payload = JSON.stringify({
    all: TURF_FEATURES.map((f) => ({ feature: f.key, ...all[f.key] })),
    exceptions,
  });
  const setEx = (i: number, patch: Partial<TurfException>) =>
    setExceptions((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="turf" value={payload} />

      <section className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5">
        <span className="lbl">Every hole</span>
        <div className="turf-edit">
          <span className="turf-h">Area</span>
          <span className="turf-h">Grass</span>
          <span className="turf-h">Overseed</span>
          <span className="turf-h">Overseed months</span>
          {TURF_FEATURES.map((f) => (
            <SpecRow
              key={f.key}
              label={f.label}
              spec={all[f.key]}
              grasses={grasses}
              onChange={(s) => setAll((a) => ({ ...a, [f.key]: s }))}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3 border-t border-[var(--hair)] pt-2.5">
        <div className="flex items-center justify-between">
          <span className="lbl">Holes that differ</span>
          <button
            type="button"
            className="btn min-h-[30px] px-3 text-[13px]"
            onClick={() =>
              setExceptions((xs) => [
                ...xs,
                { ...blank, feature: "green", holes: [] },
              ])
            }
          >
            + Add holes that differ
          </button>
        </div>
        {exceptions.length === 0 && (
          <p className="text-sm text-[var(--ink-3)]">
            None. Add an entry when some holes have a different grass, for
            example after renovating part of the course.
          </p>
        )}
        {exceptions.map((e, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-xl border border-[var(--hair)] p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={e.feature}
                onChange={(ev) =>
                  setEx(i, { feature: ev.target.value as TurfFeature })
                }
                className="field min-h-[34px] w-[140px] text-[13px]"
                aria-label="Area"
              >
                {TURF_FEATURES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
              <span className="text-sm text-[var(--ink-3)]">on holes</span>
              <button
                type="button"
                className="ml-auto text-sm text-[var(--bad)]"
                onClick={() =>
                  setExceptions((xs) => xs.filter((_, j) => j !== i))
                }
              >
                Remove
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {Array.from({ length: holes }, (_, h) => h + 1).map((h) => (
                <label key={h} className="month-chip relative cursor-pointer">
                  <input
                    type="checkbox"
                    checked={e.holes.includes(h)}
                    onChange={(ev) =>
                      setEx(i, {
                        holes: ev.target.checked
                          ? [...e.holes, h].sort((a, b) => a - b)
                          : e.holes.filter((x) => x !== h),
                      })
                    }
                  />
                  <span className="mono w-8 justify-center">{h}</span>
                </label>
              ))}
            </div>
            <div className="turf-edit">
              <span className="turf-h" />
              <span className="turf-h">Grass</span>
              <span className="turf-h">Overseed</span>
              <span className="turf-h">Overseed months</span>
              <SpecRow
                label="These holes"
                spec={e}
                grasses={grasses}
                onChange={(s) => setEx(i, s)}
              />
            </div>
          </div>
        ))}
      </section>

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

function SpecRow({
  label,
  spec,
  grasses,
  onChange,
}: {
  label: string;
  spec: Spec;
  grasses: Grass[];
  onChange: (s: Spec) => void;
}) {
  return (
    <>
      <span className="text-sm text-[var(--ink-2)]">{label}</span>
      <GrassSelect
        value={spec.grass}
        grasses={grasses}
        empty="Not set"
        label={`${label} grass`}
        onChange={(v) => onChange({ ...spec, grass: v })}
      />
      <GrassSelect
        value={spec.overseed ?? ""}
        grasses={grasses}
        empty="No overseed"
        label={`${label} overseed`}
        onChange={(v) =>
          onChange(
            v
              ? {
                  ...spec,
                  overseed: v,
                  overseed_from: spec.overseed_from ?? 11,
                  overseed_to: spec.overseed_to ?? 4,
                }
              : {
                  ...spec,
                  overseed: null,
                  overseed_from: null,
                  overseed_to: null,
                },
          )
        }
      />
      {spec.overseed ? (
        <span className="flex items-center gap-1.5">
          <MonthSelect
            value={spec.overseed_from ?? 11}
            label={`${label} overseed from`}
            onChange={(m) => onChange({ ...spec, overseed_from: m })}
          />
          <span className="text-sm text-[var(--ink-3)]">to</span>
          <MonthSelect
            value={spec.overseed_to ?? 4}
            label={`${label} overseed to`}
            onChange={(m) => onChange({ ...spec, overseed_to: m })}
          />
        </span>
      ) : (
        <span className="text-sm text-[var(--ink-3)]">—</span>
      )}
    </>
  );
}

function GrassSelect({
  value,
  grasses,
  empty,
  label,
  onChange,
}: {
  value: string;
  grasses: Grass[];
  empty: string;
  label: string;
  onChange: (v: string) => void;
}) {
  const groups = [...new Set(grasses.map((g) => g.species))];
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field w-full"
      aria-label={label}
    >
      <option value="">{empty}</option>
      {groups.map((sp) => (
        <optgroup key={sp} label={sp}>
          {grasses
            .filter((g) => g.species === sp)
            .map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
        </optgroup>
      ))}
    </select>
  );
}

function MonthSelect({
  value,
  label,
  onChange,
}: {
  value: number;
  label: string;
  onChange: (m: number) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="field w-[84px]"
      aria-label={label}
    >
      {MONTHS.map((m, i) => (
        <option key={m} value={i + 1}>
          {m}
        </option>
      ))}
    </select>
  );
}
