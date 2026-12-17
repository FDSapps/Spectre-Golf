"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteCourseAction } from "@/app/clients/actions";

// Spectre staff only. Asks once, says exactly what goes, and needs the
// course's name typed back before the button works.
export function DeleteCourse({
  courseId,
  name,
  people,
  accountsDeleted,
  files,
}: {
  courseId: string;
  name: string;
  people: number;
  accountsDeleted: string[];
  files: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const matches = typed.trim().toLowerCase() === name.trim().toLowerCase();

  if (warnings)
    return (
      <div className="att warn flex-col !items-start gap-2 p-3 text-sm">
        <span className="font-semibold">
          {name} was deleted, with some loose ends:
        </span>
        <ul className="list-disc pl-5">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <a href="/clients" className="text-[var(--accent)]">
          Back to clients ›
        </a>
      </div>
    );

  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn text-sm text-[var(--bad)]"
          onClick={() => setOpen(true)}
        >
          Delete course
        </button>
        <span className="text-xs text-[var(--ink-3)]">
          Removes the course and everything at it, for good.
        </span>
      </div>
    );

  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  return (
    <div className="att bad flex-col !items-start gap-2 p-3">
      <span className="font-semibold">Delete {name} for good?</span>
      <ul className="list-disc pl-5 text-sm text-[var(--ink-2)]">
        <li>
          Its people list ({plural(people, "person")}), permissions, crew
          groups, days off, schedules, jobs and logged hours.
        </li>
        <li>
          Course details, turf, layout map, integrations and connected data
          (such as Deacon green tests).
        </li>
        <li>{plural(files, "uploaded file")}.</li>
        <li>Every chat at the course: All crew, teams and private messages.</li>
        {accountsDeleted.length > 0 && (
          <li>
            The Spectre accounts and sign-ins of{" "}
            {plural(accountsDeleted.length, "person")} who{" "}
            {accountsDeleted.length === 1 ? "isn't" : "aren't"} at any other
            course: {accountsDeleted.join(", ")}.
          </li>
        )}
      </ul>
      <span className="text-sm text-[var(--ink-2)]">
        {"This can't be undone. People at other courses keep their accounts."}
      </span>
      <label className="flex w-full max-w-sm flex-col gap-1 text-sm">
        <span>
          Type <b>{name}</b> to confirm
        </span>
        <input
          className="field"
          value={typed}
          autoComplete="off"
          onChange={(e) => setTyped(e.target.value)}
          disabled={pending}
        />
      </label>
      {error && (
        <span role="alert" className="text-sm text-[var(--bad)]">
          {error}
        </span>
      )}
      <span className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-pri min-h-9 px-4 text-sm"
          style={{ background: "var(--bad)" }}
          disabled={!matches || pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await deleteCourseAction(courseId, typed);
              if (r.error) return setError(r.error);
              if (r.warnings?.length) return setWarnings(r.warnings);
              router.push("/clients");
            })
          }
        >
          {pending ? "Deleting…" : "Delete course"}
        </button>
        <button
          type="button"
          className="btn min-h-9 text-sm"
          disabled={pending}
          onClick={() => {
            setOpen(false);
            setTyped("");
            setError(null);
          }}
        >
          Cancel
        </button>
      </span>
    </div>
  );
}
