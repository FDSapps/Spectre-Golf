"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { IntegrationFormState } from "@/app/courses/[courseId]/data/actions";
import {
  KINDS,
  PROVIDERS,
  SCHEDULES,
  type IntegrationKind,
  type IntegrationRow,
} from "@/lib/integrations";

// Turflogic has its own "Connect Turflogic" card (one Spectre-wide key).
const SOURCE_OPTIONS = [
  { key: "weather", label: "Weather" },
  { key: "lab", label: "Water & soil labs" },
  { key: "drive", label: "Documents" },
  { key: "pdf", label: "Reports (PDF)" },
  { key: "other", label: "Something else" },
];

// Sets up one way of bringing a course's data in: an API connection, a
// login to the course's account on another system, or a shared folder.
// Keys and passwords are sent once and never shown again.
export function IntegrationForm({
  action,
  row,
  doneHref,
}: {
  action: (
    prev: IntegrationFormState,
    form: FormData,
  ) => Promise<IntegrationFormState>;
  row?: IntegrationRow;
  doneHref?: string; // editing: where to go after saving or cancelling
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.ok && doneHref) router.push(doneHref);
  }, [state.ok, doneHref, router]);
  const [kind, setKind] = useState<IntegrationKind>(row?.kind ?? "api");
  const saved = !!row?.secret_id;
  const blurb = KINDS.find((k) => k.key === kind)?.blurb;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <fieldset className="grid gap-1">
        <legend className="mb-1 text-sm text-[var(--ink-2)]">
          How it connects
        </legend>
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <label key={k.key} className="month-chip relative cursor-pointer">
              <input
                type="radio"
                name="kind"
                value={k.key}
                checked={kind === k.key}
                onChange={() => setKind(k.key)}
              />
              <span className="px-3">{k.label}</span>
            </label>
          ))}
        </div>
        {blurb && <p className="text-xs text-[var(--ink-3)]">{blurb}</p>}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">
            {kind === "shared_folder" ? "Service" : "Provider"}
          </span>
          <input
            name="provider"
            required
            list={`providers-${kind}`}
            defaultValue={row?.provider}
            className="field w-full"
            placeholder={
              kind === "shared_folder" ? "Google Drive" : "Davis WeatherLink"
            }
          />
          <datalist id={`providers-${kind}`}>
            {PROVIDERS[kind].map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">What it brings in</span>
          <select
            name="source"
            defaultValue={
              row?.source ?? (kind === "shared_folder" ? "drive" : "weather")
            }
            className="field w-full"
          >
            {SOURCE_OPTIONS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {kind === "shared_folder" ? (
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">
            Shared folder link
          </span>
          <input
            name="folder"
            type="url"
            required
            defaultValue={row?.config.folder}
            className="field w-full"
            placeholder="https://drive.google.com/drive/folders/…"
          />
          <span className="text-xs text-[var(--ink-3)]">
            Share the folder with Spectre (view only), then paste its link here.
          </span>
        </label>
      ) : (
        <>
          <label className="grid gap-1">
            <span className="text-sm text-[var(--ink-2)]">
              {kind === "api"
                ? "API address (if the provider gave one)"
                : "Sign-in page"}
            </span>
            <input
              name="url"
              type="url"
              defaultValue={row?.config.url}
              className="field w-full"
              placeholder="https://"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            {kind === "account" && (
              <label className="grid gap-1">
                <span className="text-sm text-[var(--ink-2)]">User name</span>
                <input
                  name="username"
                  required
                  autoComplete="off"
                  defaultValue={row?.config.username}
                  className="field w-full"
                />
              </label>
            )}
            <label className="grid gap-1">
              <span className="text-sm text-[var(--ink-2)]">
                {kind === "api" ? "API key" : "Password"}
              </span>
              <input
                name="secret"
                type="password"
                autoComplete="new-password"
                required={!saved}
                className="field w-full"
                placeholder={saved ? "Saved. Leave blank to keep it" : ""}
              />
            </label>
            <label className="grid gap-1">
              <span className="text-sm text-[var(--ink-2)]">
                Account or site ID (optional)
              </span>
              <input
                name="account"
                defaultValue={row?.config.account}
                className="field w-full"
              />
            </label>
          </div>
          <p className="text-xs text-[var(--ink-3)]">
            {kind === "api" ? "The key" : "The password"} is stored encrypted
            and is never shown again, even to staff.
          </p>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">
            How often to collect
          </span>
          <select
            name="schedule"
            defaultValue={row?.schedule ?? "daily"}
            className="field w-full"
          >
            {SCHEDULES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Note (optional)</span>
          <input
            name="note"
            defaultValue={row?.note ?? ""}
            className="field w-full"
            placeholder="Who set it up, what's in it"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn-pri">
          {pending ? "Saving…" : row ? "Save" : "Add integration"}
        </button>
        {doneHref && (
          <button
            type="button"
            className="btn"
            onClick={() => router.push(doneHref)}
          >
            Cancel
          </button>
        )}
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
