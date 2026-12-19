"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PhoneInput } from "@/components/PhoneInput";
import {
  removePersonAction,
  setStatusAction,
  updatePersonFieldAction,
} from "@/app/courses/[courseId]/people/actions";
import type { PersonField } from "@/lib/manage-people";

type Option = { value: string; label: string };
type Row = {
  field?: PersonField; // set when the value can be edited
  label: string;
  value: string | null; // what's stored (phone in +1… form, language code…)
  shown?: string | null; // how it reads, when that differs from value
  options?: Option[]; // a pick list instead of a text box
  hint?: string; // why it can't be edited, shown on hover
};

// The person's Details, edited in place (Michael, Dec 14): click a value (or
// its pencil) to turn it into a box, Enter or Save keeps it, Esc cancels.
// One field at a time; each save goes straight to the server, and a change of
// phone or email also changes how they sign in.
export function PersonDetailsInline({
  courseId,
  personId,
  name,
  groups,
  manage,
}: {
  courseId: string;
  personId: string;
  name: string;
  groups: { title: string; rows: Row[] }[];
  manage?: {
    deactivated: boolean;
    canDeactivate: boolean;
    canRemove: boolean;
    courseName: string;
    otherCourses: number;
    deletesAccount: boolean;
  };
}) {
  const [editing, setEditing] = useState<PersonField | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);

  const anyEditable = groups.some((g) => g.rows.some((r) => r.field));
  return (
    <div className="flex flex-col gap-4">
      {anyEditable && !notice && (
        <p className="flex items-center gap-1.5 text-sm text-[var(--ink-2)]">
          <Pencil />
          Click any underlined value to change it.
        </p>
      )}
      {notice && (
        <p
          role="status"
          className={`att ${notice.tone === "warn" ? "warn" : "info"} px-3 py-2 text-left text-sm`}
        >
          <span className="flex-1">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss"
            className="text-[var(--ink-3)]"
          >
            ×
          </button>
        </p>
      )}
      <div className="grid gap-x-8 gap-y-4 xl:grid-cols-2">
        {groups.map((g) => (
          <div
            key={g.title}
            className="flex flex-col gap-2 border-t border-[var(--hair)] pt-2.5"
          >
            <span className="lbl">{g.title}</span>
            <dl className="kv items-center">
              {g.rows.map((r) => (
                <InlineRow
                  key={r.label}
                  row={r}
                  courseId={courseId}
                  personId={personId}
                  open={!!r.field && editing === r.field}
                  onOpen={() => {
                    setNotice(null);
                    setEditing(r.field ?? null);
                  }}
                  onClose={(n) => {
                    setEditing(null);
                    if (n) setNotice(n);
                  }}
                />
              ))}
            </dl>
          </div>
        ))}
      </div>
      {manage && (manage.canDeactivate || manage.canRemove) && (
        <ManageBar
          courseId={courseId}
          personId={personId}
          name={name}
          {...manage}
        />
      )}
    </div>
  );
}

function InlineRow({
  row,
  courseId,
  personId,
  open,
  onOpen,
  onClose,
}: {
  row: Row;
  courseId: string;
  personId: string;
  open: boolean;
  onOpen: () => void;
  onClose: (notice?: { tone: "ok" | "warn"; text: string }) => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(row.value ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const boxRef = useRef<HTMLDivElement>(null);
  // Show what was just saved until the page's fresh data arrives.
  const [justSaved, setJustSaved] = useState<string | null>(null);
  useEffect(() => setJustSaved(null), [row.value]);

  useEffect(() => {
    if (open) {
      setDraft(current ?? "");
      setError(null);
      // Focus the box (for phones, the number rather than the country).
      const box = boxRef.current;
      (box?.querySelector("input") ?? box?.querySelector("select"))?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const current = justSaved ?? row.value;
  const shown =
    justSaved === null
      ? (row.shown ?? row.value)
      : (row.options?.find((o) => o.value === justSaved)?.label ?? justSaved);

  function save() {
    if (!row.field) return;
    if ((draft ?? "") === (current ?? "")) return onClose();
    setError(null);
    start(async () => {
      const r = await updatePersonFieldAction(courseId, personId, row.field!, draft);
      if (r.error) return setError(r.error);
      setJustSaved(draft);
      router.refresh();
      onClose(
        r.warning
          ? { tone: "warn", text: r.warning }
          : { tone: "ok", text: `${row.label} saved.` },
      );
    });
  }

  function keys(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter" && !row.options) {
      e.preventDefault();
      save();
    }
  }

  return (
    <div className="contents">
      <dt>{row.label}</dt>
      <dd className="min-w-0">
        {!open ? (
          row.field ? (
            <button
              type="button"
              onClick={onOpen}
              className="group -mx-1.5 flex w-[calc(100%+12px)] min-h-8 items-center gap-2 rounded-md px-1.5 text-left hover:bg-[var(--soft)]"
              aria-label={`Edit ${row.label.toLowerCase()}`}
            >
              <span className={`min-w-0 flex-1 underline decoration-dotted decoration-[var(--hair-2)] underline-offset-4 group-hover:decoration-[var(--accent)] ${shown ? "" : "text-[var(--ink-3)]"}`}>
                {shown || "Add"}
              </span>
              <Pencil />
            </button>
          ) : (
            <span title={row.hint} className="flex min-h-8 items-center">
              {shown || "—"}
            </span>
          )
        ) : (
          <div ref={boxRef} className="flex flex-col gap-1.5 py-0.5" onKeyDown={keys}>
            {row.options ? (
              <select
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="field w-full !min-h-8 !px-2 md:!text-[13.5px]"
                disabled={pending}
              >
                {row.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : row.field === "phone" ? (
              <PhoneInput value={current || undefined} onChange={setDraft} compact />
            ) : (
              <input
                type={row.field === "email" ? "email" : "text"}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="field w-full !min-h-8 !px-2 md:!text-[13.5px]"
                disabled={pending}
                autoComplete="off"
              />
            )}
            {(row.field === "phone" || row.field === "email") && (
              <span className="text-xs text-[var(--ink-3)]">
                They sign in with this. The old {row.field === "phone" ? "number" : "email"} stops working.
              </span>
            )}
            {error && (
              <span role="alert" className="text-sm text-[var(--bad)]">
                {error}
              </span>
            )}
            <span className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-pri !min-h-8 !px-3 text-[13px]"
                onClick={save}
                disabled={pending}
              >
                {pending ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                className="btn !min-h-8 !px-3 text-[13px]"
                onClick={() => onClose()}
                disabled={pending}
              >
                Cancel
              </button>
              {(row.field === "phone" || row.field === "email") && current && (
                <button
                  type="button"
                  className="min-h-8 px-2 text-[13px] text-[var(--ink-3)] hover:text-[var(--bad)]"
                  disabled={pending}
                  onClick={() => {
                    setError(null);
                    start(async () => {
                      const r = await updatePersonFieldAction(courseId, personId, row.field!, "");
                      if (r.error) return setError(r.error);
                      setJustSaved("");
                      router.refresh();
                      onClose(
                        r.warning
                          ? { tone: "warn", text: r.warning }
                          : { tone: "ok", text: `${row.label} removed.` },
                      );
                    });
                  }}
                >
                  Remove {row.label.toLowerCase()}
                </button>
              )}
            </span>
          </div>
        )}
      </dd>
    </div>
  );
}

function Pencil() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5 shrink-0 text-[var(--ink-3)] transition-colors group-hover:text-[var(--accent)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M11.2 2.3l2.5 2.5-8.4 8.4-3.1.6.6-3.1z" />
    </svg>
  );
}

// Deactivate (keeps history; seasonal staff) or remove. Removing asks once,
// in place, and says exactly what goes.
function ManageBar({
  courseId,
  personId,
  name,
  deactivated,
  canDeactivate,
  canRemove,
  courseName,
  otherCourses,
  deletesAccount,
}: {
  courseId: string;
  personId: string;
  name: string;
  deactivated: boolean;
  canDeactivate: boolean;
  canRemove: boolean;
  courseName: string;
  otherCourses: number;
  deletesAccount: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const first = name.split(" ")[0];

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--hair)] pt-3">
      {done ? (
        <div className="att warn flex-col !items-start gap-2 p-3 text-sm">
          <span>{done}</span>
          <a href={`/courses/${courseId}?section=people`} className="text-[var(--accent)]">
            Back to People ›
          </a>
        </div>
      ) : !confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          {canDeactivate && (
            <button
              type="button"
              className={`btn text-sm ${deactivated ? "" : "text-[var(--bad)]"}`}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await setStatusAction(courseId, personId, deactivated);
                  router.refresh();
                })
              }
            >
              {deactivated ? "Reactivate" : "Deactivate"}
            </button>
          )}
          {canRemove && (
            <button
              type="button"
              className="btn text-sm text-[var(--bad)]"
              onClick={() => setConfirming(true)}
            >
              {deletesAccount ? "Delete person" : `Remove from ${courseName}`}
            </button>
          )}
          {canDeactivate && canRemove && (
            <span className="text-xs text-[var(--ink-3)]">
              Deactivate keeps their history, for seasonal staff.
            </span>
          )}
        </div>
      ) : (
        <div className="att bad flex-col !items-start gap-2 p-3">
          <span className="font-semibold">
            {deletesAccount ? `Delete ${name}?` : `Remove ${name} from ${courseName}?`}
          </span>
          <span className="text-sm text-[var(--ink-2)]">
            {deletesAccount
              ? `${first} isn't at any other course, so their Spectre account, sign-in, days off, crew groups and logged hours are deleted for good. To keep their history, deactivate instead.`
              : `${first} stays in Spectre at ${otherCourses} other course${otherCourses === 1 ? "" : "s"}. Here they leave the crew, their crew groups, booked days off and open run sheet lines. Hours they already logged stay.`}
          </span>
          {error && (
            <span role="alert" className="text-sm text-[var(--bad)]">
              {error}
            </span>
          )}
          <span className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-pri !min-h-8 !px-3 text-[13px]"
              style={{ background: "var(--bad)" }}
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const r = await removePersonAction(courseId, personId);
                  if (r.error) return setError(r.error);
                  // A half-finished removal stays on screen so its reason is read.
                  if (r.warning) return setDone(r.warning);
                  router.push(`/courses/${courseId}?section=people`);
                })
              }
            >
              {pending ? "Removing…" : deletesAccount ? "Delete" : "Remove"}
            </button>
            <button
              type="button"
              className="btn !min-h-8 !px-3 text-[13px]"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
