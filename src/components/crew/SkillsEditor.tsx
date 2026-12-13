"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SKILL_SUGGESTIONS } from "@/lib/crew";
import { setSkillsAction } from "@/app/courses/[courseId]/people/actions";

// What a person can do, so the superintendent knows who can cover or cross
// over between jobs. Suggestions plus anything the course uses.
export function SkillsEditor({
  courseId,
  personId,
  skills,
  courseSkills,
  canEdit,
}: {
  courseId: string;
  personId: string;
  skills: string[];
  courseSkills: string[]; // skills others at the course have
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const save = async (next: string[]) => {
    setBusy(true);
    setErr(null);
    try {
      await setSkillsAction(courseId, personId, next);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const offer = [...new Set([...SKILL_SUGGESTIONS, ...courseSkills])].filter(
    (s) => !skills.includes(s),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {skills.length ? (
          skills.map((s) => (
            <span
              key={s}
              className="flex items-center gap-1 rounded-full bg-[var(--accent)] px-3 py-1 text-[13px] text-white"
            >
              {s}
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove ${s}`}
                  disabled={busy}
                  className="ml-0.5 opacity-80 hover:opacity-100"
                  onClick={() => save(skills.filter((x) => x !== s))}
                >
                  ×
                </button>
              )}
            </span>
          ))
        ) : (
          <span className="text-sm text-[var(--ink-3)]">No skills yet.</span>
        )}
      </div>
      {canEdit && (
        <>
          <div>
            <span className="lbl">Add a skill</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {offer.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  className="rounded-full border border-[var(--hair-2)] px-3 py-1 text-[13px] text-[var(--ink-2)] hover:border-[var(--accent)]"
                  onClick={() => save([...skills, s])}
                >
                  + {s}
                </button>
              ))}
            </div>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) {
                save([...skills, custom.trim()]);
                setCustom("");
              }
            }}
          >
            <input
              className="field w-full max-w-[280px]"
              placeholder="Another skill"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
            <button className="btn" disabled={busy || !custom.trim()}>
              Add
            </button>
          </form>
        </>
      )}
      {err && <p className="text-sm text-[var(--bad)]">{err}</p>}
    </div>
  );
}
