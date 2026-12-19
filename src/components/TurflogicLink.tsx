"use client";

import { useActionState, useState } from "react";
import type { IntegrationFormState } from "@/app/courses/[courseId]/data/actions";

export type TurflogicChoice = {
  id: number;
  label: string; // name, city and state, latest flight
  suggested: boolean;
};

// Spectre staff pick which Turflogic course this is. Linking copies the
// course's Turflogic data straight away, which can take a little while.
export function TurflogicLink({
  action,
  choices,
  current,
}: {
  action: (prev: IntegrationFormState, form: FormData) => Promise<IntegrationFormState>;
  choices: TurflogicChoice[];
  current?: number | null;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [filter, setFilter] = useState("");
  const shown = filter
    ? choices.filter((c) => c.label.toLowerCase().includes(filter.toLowerCase()))
    : choices;
  const first = current ?? choices.find((c) => c.suggested)?.id;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Find the course in Turflogic</span>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="field w-full"
          placeholder="Type part of the name or city"
        />
      </label>
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">Turflogic course</span>
        <select
          name="turflogic_course_id"
          defaultValue={first ?? ""}
          key={filter}
          required
          className="field w-full"
        >
          <option value="" disabled>
            Pick a course
          </option>
          {shown.map((c) => (
            <option key={c.id} value={c.id}>
              {c.suggested ? "★ " : ""}
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Linking and copying…" : current ? "Link to this course" : "Connect Turflogic"}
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

// "Sync now" for a linked course.
export function TurflogicSync({
  sync,
  label = "Sync now",
  busyLabel = "Copying…",
}: {
  sync: () => Promise<{ error?: string; ok?: string }>;
  label?: string;
  busyLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; ok?: string } | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        className="btn min-h-[34px] px-3 text-[13px]"
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          setMsg(await sync());
          setBusy(false);
        }}
      >
        {busy ? busyLabel : label}
      </button>
      {msg?.error && (
        <p role="alert" className="text-sm text-[var(--bad)]">
          {msg.error}
        </p>
      )}
      {msg?.ok && (
        <p role="status" className="text-sm text-[var(--ok)]">
          {msg.ok}
        </p>
      )}
    </div>
  );
}
