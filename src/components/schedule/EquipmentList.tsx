"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EQUIPMENT_KINDS, equipmentKindLabel } from "@/lib/schedule";
import {
  deleteEquipmentAction,
  saveEquipmentAction,
} from "@/app/courses/[courseId]/schedules/actions";

export type Machine = {
  id: string;
  name: string;
  kind: string;
  unit_no: string | null;
  make_model: string | null;
  status: "active" | "down" | "retired";
  notes: string | null;
};

const STATUS = {
  active: "In service",
  down: "Down for repair",
  retired: "Retired",
} as const;

// The course's machines, so the run sheet can assign them.
export function EquipmentList({
  courseId,
  machines,
  canEdit,
}: {
  courseId: string;
  machines: Machine[];
  canEdit: boolean;
}) {
  const [editId, setEditId] = useState<string | "new" | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {machines.length ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--ink-3)]">
              <th className="py-1 font-medium">Machine</th>
              <th className="py-1 font-medium">Type</th>
              <th className="py-1 font-medium">Unit</th>
              <th className="py-1 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {machines.map((m) => (
              <tr
                key={m.id}
                className={`border-t border-[var(--hair)] ${canEdit ? "cursor-pointer hover:bg-[var(--soft)]" : ""}`}
                onClick={() =>
                  canEdit && setEditId(editId === m.id ? null : m.id)
                }
              >
                <td className="py-2 font-medium">
                  {m.name}
                  {m.make_model && (
                    <span className="ml-2 text-xs text-[var(--ink-3)]">
                      {m.make_model}
                    </span>
                  )}
                </td>
                <td className="py-2">{equipmentKindLabel(m.kind)}</td>
                <td className="mono py-2">{m.unit_no ?? "—"}</td>
                <td
                  className={`py-2 ${m.status === "down" ? "text-[var(--bad)]" : m.status === "retired" ? "text-[var(--ink-3)]" : ""}`}
                >
                  {STATUS[m.status]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-[var(--ink-3)]">
          No machines yet. Add the course&rsquo;s mowers, sprayers and other
          equipment so the run sheet can assign them.
        </p>
      )}
      {canEdit && !editId && (
        <button className="btn self-start" onClick={() => setEditId("new")}>
          + Add machine
        </button>
      )}
      {canEdit && editId && (
        <MachineForm
          key={editId}
          courseId={courseId}
          machine={machines.find((m) => m.id === editId) ?? null}
          onClose={() => setEditId(null)}
        />
      )}
    </div>
  );
}

function MachineForm({
  courseId,
  machine,
  onClose,
}: {
  courseId: string;
  machine: Machine | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    name: machine?.name ?? "",
    kind: machine?.kind ?? "greens_mower",
    unit_no: machine?.unit_no ?? "",
    make_model: machine?.make_model ?? "",
    status: machine?.status ?? "active",
    notes: machine?.notes ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      router.refresh();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-xl border border-[var(--hair)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="lbl">{machine ? "Edit machine" : "New machine"}</span>
        <button
          type="button"
          className="btn min-h-[30px] px-3 text-[13px]"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Name</span>
          <input
            className="field w-full"
            value={f.name}
            onChange={set("name")}
            placeholder="e.g. Greens mower 1"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Type</span>
          <select
            className="field w-full"
            value={f.kind}
            onChange={set("kind")}
          >
            {EQUIPMENT_KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Unit number</span>
          <input
            className="field w-full"
            value={f.unit_no}
            onChange={set("unit_no")}
            placeholder="e.g. 12"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Make and model</span>
          <input
            className="field w-full"
            value={f.make_model}
            onChange={set("make_model")}
            placeholder="e.g. Toro Greensmaster 3150"
          />
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Status</span>
          <select
            className="field w-full"
            value={f.status}
            onChange={set("status")}
          >
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm text-[var(--ink-2)]">Notes</span>
          <input
            className="field w-full"
            value={f.notes}
            onChange={set("notes")}
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          className="btn-pri"
          disabled={busy}
          onClick={() =>
            run(() => saveEquipmentAction(courseId, machine?.id ?? null, f))
          }
        >
          {busy ? "Saving…" : machine ? "Save" : "Add machine"}
        </button>
        {machine && (
          <button
            className="btn text-[var(--bad)]"
            disabled={busy}
            onClick={() =>
              run(() => deleteEquipmentAction(courseId, machine.id))
            }
          >
            Remove
          </button>
        )}
        {err && (
          <p role="alert" className="text-sm text-[var(--bad)]">
            {err}
          </p>
        )}
      </div>
    </div>
  );
}
