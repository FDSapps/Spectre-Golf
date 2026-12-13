"use client";

import { useActionState } from "react";
import { createClientAction } from "@/app/clients/actions";

export function AddClientForm() {
  const [state, action, pending] = useActionState(createClientAction, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-[240px] flex-1 gap-1">
        <span className="text-sm text-[var(--ink-2)]">Client name</span>
        <input key={state.ok ?? ""} name="clientName" required className="field w-full" placeholder="Ridgeview Golf Group" />
      </label>
      <button disabled={pending} className="btn-pri">
        {pending ? "Adding…" : "Add client"}
      </button>
      {state.error && <p role="alert" className="w-full text-sm text-[var(--bad)]">{state.error}</p>}
      {state.ok && <p role="status" className="w-full text-sm text-[var(--ok)]">{state.ok}</p>}
    </form>
  );
}
