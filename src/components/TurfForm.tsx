"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/clients/actions";
import { TURF_FEATURES, TURF_TYPES, type TurfRow } from "@/lib/turf";

// Grass type per feature: a course-wide row, then one row per hole that only
// needs filling in where a hole differs.
export function TurfForm({
  action,
  holes,
  rows,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  holes: number;
  rows: TurfRow[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const value = (hole: number, feature: string) =>
    rows.find((r) => r.hole === hole && r.feature === feature)?.turf_type ?? "";
  const [defaults, setDefaults] = useState<Record<string, string>>(
    Object.fromEntries(TURF_FEATURES.map((f) => [f.key, value(0, f.key)])),
  );
  const [byHole, setByHole] = useState(rows.some((r) => r.hole > 0));

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <datalist id="turf-types">
        {TURF_TYPES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="grid gap-2 sm:grid-cols-5">
        {TURF_FEATURES.map((f) => (
          <label key={f.key} className="grid gap-1">
            <span className="text-sm text-[var(--ink-2)]">{f.label}</span>
            <input
              name={`t_0_${f.key}`}
              list="turf-types"
              defaultValue={defaults[f.key]}
              onChange={(e) =>
                setDefaults((d) => ({ ...d, [f.key]: e.target.value }))
              }
              className="field w-full"
              placeholder="Grass type"
            />
          </label>
        ))}
      </div>
      <p className="text-xs text-[var(--ink-3)]">
        These apply to every hole. Pick from the list or type any name.
      </p>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={byHole}
          onChange={(e) => setByHole(e.target.checked)}
          className="h-4 w-4"
        />
        <span className="text-sm">Some holes are different</span>
      </label>

      {byHole && (
        <div className="overflow-x-auto">
          <table className="tbl turf-grid">
            <thead>
              <tr>
                <th>Hole</th>
                {TURF_FEATURES.map((f) => (
                  <th key={f.key}>{f.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: holes }, (_, i) => i + 1).map((h) => (
                <tr key={h}>
                  <td className="mono">{h}</td>
                  {TURF_FEATURES.map((f) => (
                    <td key={f.key}>
                      <input
                        name={`t_${h}_${f.key}`}
                        list="turf-types"
                        defaultValue={value(h, f.key)}
                        placeholder={defaults[f.key] || "—"}
                        aria-label={`Hole ${h} ${f.label}`}
                        className="field w-full min-w-[130px]"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-[var(--ink-3)]">
            Leave a box empty where the hole uses the course-wide grass.
          </p>
        </div>
      )}

      <div className="flex items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Saving…" : "Save turf"}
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
