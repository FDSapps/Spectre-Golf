"use client";

import { useActionState } from "react";
import type { IntegrationFormState } from "@/app/courses/[courseId]/data/actions";

// Paste the course's POGO partner feed link (POGO sends it, with its key in
// it). Saving checks it with POGO and copies the readings straight away.
export function PogoLink({
  action,
  linked,
}: {
  action: (prev: IntegrationFormState, form: FormData) => Promise<IntegrationFormState>;
  linked?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="grid gap-1">
        <span className="text-sm text-[var(--ink-2)]">
          {linked ? "Replace the POGO feed link" : "POGO feed link"}
        </span>
        <input
          name="feed"
          type="url"
          required
          autoComplete="off"
          spellCheck={false}
          className="field mono w-full text-[13px]"
          placeholder="https://api.pogoturfpro.com/api/partner/…/integration-1?key=…"
        />
        <span className="text-xs text-[var(--ink-3)]">
          The link holds the course&rsquo;s POGO key. Spectre keeps it locked
          away and never shows it again.
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Checking and copying…" : linked ? "Save link" : "Connect POGO"}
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
