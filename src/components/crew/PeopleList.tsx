"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { templateSummary } from "@/lib/crew";
import {
  createGroupAction,
  deleteGroupAction,
  renameGroupAction,
} from "@/app/courses/[courseId]/people/actions";
import type { CrewGroup, CrewPerson } from "@/lib/crew-data";

// The course's people: a tile for the full crew and one per crew group.
// A tile filters the list below; a row opens the person's record; the +
// above the list adds someone.
export function PeopleList({
  courseId,
  people,
  groups,
  canManage,
  addForm,
}: {
  courseId: string;
  people: CrewPerson[];
  groups: CrewGroup[];
  canManage: boolean;
  addForm?: React.ReactNode;
}) {
  const router = useRouter();
  const [tile, setTile] = useState<string>("all");
  const [adding, setAdding] = useState(false);
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const current = people.filter((p) => p.status !== "deactivated");
  const gone = people.filter((p) => p.status === "deactivated");
  const shown =
    tile === "all"
      ? current
      : tile === "off"
        ? gone
        : current.filter((p) => p.groupIds.includes(tile));
  const group = groups.find((g) => g.id === tile) ?? null;
  const title =
    tile === "all" ? "Full crew" : tile === "off" ? "Deactivated" : group?.name;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
      router.refresh();
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const Tile = ({ id, label, n }: { id: string; label: string; n: number }) => (
    <button
      type="button"
      onClick={() => setTile(id)}
      aria-pressed={tile === id}
      className={`flex min-w-[120px] flex-col items-start rounded-xl border px-3 py-2 text-left ${
        tile === id
          ? "border-[var(--navy,#0f2240)] bg-[var(--navy,#0f2240)] text-white"
          : "border-[var(--hair)] bg-[var(--panel)] hover:border-[var(--accent-line)]"
      }`}
    >
      <span className="mono text-[20px] font-semibold leading-tight">{n}</span>
      <span className="text-[12.5px]">{label}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Tile id="all" label="Full crew" n={current.length} />
        {groups.map((g) => (
          <Tile
            key={g.id}
            id={g.id}
            label={g.name}
            n={current.filter((p) => p.groupIds.includes(g.id)).length}
          />
        ))}
        {gone.length > 0 && (
          <Tile id="off" label="Deactivated" n={gone.length} />
        )}
        {canManage &&
          (newGroup === null ? (
            <button
              type="button"
              className="min-w-[120px] rounded-xl border border-dashed border-[var(--hair-2)] px-3 py-2 text-left text-[12.5px] text-[var(--ink-3)] hover:border-[var(--accent)]"
              onClick={() => setNewGroup("")}
            >
              + Crew group
            </button>
          ) : (
            <form
              className="flex items-center gap-1.5 rounded-xl border border-[var(--hair)] px-2 py-1.5"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run(() => createGroupAction(courseId, newGroup)))
                  setNewGroup(null);
              }}
            >
              <input
                autoFocus
                className="field min-h-[34px] w-[170px] py-0"
                placeholder="e.g. Greens crew"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
              />
              <button className="btn-pri min-h-[34px]" disabled={busy}>
                Add
              </button>
              <button
                type="button"
                className="btn min-h-[34px] px-2"
                onClick={() => setNewGroup(null)}
              >
                ✕
              </button>
            </form>
          ))}
      </div>

      <div className="flex items-center gap-2">
        <h3 className="font-semibold">
          {title}{" "}
          <span className="mono text-sm font-normal text-[var(--ink-3)]">
            {shown.length}
          </span>
        </h3>
        {canManage && group && renaming === null && (
          <span className="flex gap-3 text-xs">
            <button
              className="text-[var(--accent)] hover:underline"
              onClick={() => setRenaming(group.name)}
            >
              Rename
            </button>
            <button
              className="text-[var(--bad)] hover:underline"
              disabled={busy}
              onClick={async () => {
                if (
                  window.confirm(
                    `Delete the group "${group.name}"? People stay at the course.`,
                  ) &&
                  (await run(() => deleteGroupAction(courseId, group.id)))
                )
                  setTile("all");
              }}
            >
              Delete group
            </button>
          </span>
        )}
        {group && renaming !== null && (
          <form
            className="flex items-center gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await run(() => renameGroupAction(courseId, group.id, renaming))
              )
                setRenaming(null);
            }}
          >
            <input
              autoFocus
              className="field min-h-[32px] w-[180px] py-0"
              value={renaming}
              onChange={(e) => setRenaming(e.target.value)}
            />
            <button className="btn min-h-[32px]" disabled={busy}>
              Save
            </button>
            <button
              type="button"
              className="text-xs text-[var(--ink-3)]"
              onClick={() => setRenaming(null)}
            >
              Cancel
            </button>
          </form>
        )}
        {addForm && (
          <button
            type="button"
            aria-label="Add a person"
            title="Add a person"
            onClick={() => setAdding(!adding)}
            className={`ml-auto flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none ${
              adding
                ? "bg-[var(--ink-2)] text-white"
                : "bg-[var(--accent)] text-white hover:opacity-90"
            }`}
          >
            {adding ? "×" : "+"}
          </button>
        )}
      </div>
      {err && <p className="text-sm text-[var(--bad)]">{err}</p>}

      {adding && addForm && (
        <div className="rounded-xl border border-[var(--hair)] bg-[var(--panel-2)] p-4">
          <span className="lbl mb-2 block">Add a person</span>
          {addForm}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[var(--hair)]">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="bg-[#f4f6f8] text-left text-[var(--ink-3)]">
            <tr>
              <th className="px-3 py-2 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="px-3 py-2 font-medium">Works</th>
              <th className="px-3 py-2 font-medium">Skills</th>
              <th className="px-3 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const href = `/courses/${courseId}/people/${p.personId}`;
              return (
                <tr
                  key={p.personId}
                  className="cursor-pointer border-t border-[var(--hair)] hover:bg-[var(--soft)]"
                  onClick={() => router.push(href)}
                >
                  <td className="px-3 py-2 font-medium">
                    <Link href={href} onClick={(e) => e.stopPropagation()}>
                      {p.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {p.roleLabel}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {templateSummary(p.template)}
                  </td>
                  <td className="px-3 py-2 text-[var(--ink-2)]">
                    {p.skills.length
                      ? p.skills.slice(0, 3).join(", ") +
                        (p.skills.length > 3 ? ` +${p.skills.length - 3}` : "")
                      : "—"}
                  </td>
                  <td className="px-3 py-2">
                    {p.status === "deactivated" ? (
                      <span className="text-[var(--bad)]">Deactivated</span>
                    ) : p.status === "invited" ? (
                      <span className="text-[var(--ink-3)]">Not signed in</span>
                    ) : (
                      <span className="text-[var(--ok)]">Active</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-6 text-center text-[var(--ink-3)]"
                >
                  {tile === "all"
                    ? "No one has been added yet."
                    : "No one in this group yet. Add people from their record."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
