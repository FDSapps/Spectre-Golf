"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { setGroupMemberAction } from "@/app/courses/[courseId]/people/actions";

// Which crew groups a person is in. Uses the Apple-style switch.
export function GroupToggles({
  courseId,
  personId,
  groups,
  memberOf,
  canEdit,
}: {
  courseId: string;
  personId: string;
  groups: { id: string; name: string }[];
  memberOf: string[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!groups.length)
    return (
      <p className="text-sm text-[var(--ink-3)]">
        This course has no crew groups yet. Add them from the People page (for
        example Greens crew, Spray techs, Mechanics).
      </p>
    );
  return (
    <div className="flex flex-col divide-y divide-[var(--hair)] rounded-xl border border-[var(--hair)]">
      {groups.map((g) => {
        const on = memberOf.includes(g.id);
        return (
          <div
            key={g.id}
            className="flex items-center justify-between gap-3 px-3 py-2.5"
          >
            <span>{g.name}</span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={on}
              aria-label={g.name}
              disabled={!canEdit || busy === g.id}
              onClick={async () => {
                setBusy(g.id);
                setErr(null);
                try {
                  await setGroupMemberAction(courseId, g.id, personId, !on);
                  router.refresh();
                } catch (e) {
                  setErr((e as Error).message);
                } finally {
                  setBusy(null);
                }
              }}
            />
          </div>
        );
      })}
      {err && <p className="px-3 py-2 text-sm text-[var(--bad)]">{err}</p>}
    </div>
  );
}
