"use client";

import Link from "next/link";
import { useState } from "react";
import { templateSummary, type WeekTemplate } from "@/lib/crew";
import { WeekTemplateEditor } from "@/components/crew/WeekTemplateEditor";
import {
  TimeOffEditor,
  timeOffLabel,
  type TimeOff,
} from "@/components/crew/TimeOffEditor";

export type CrewMember = {
  personId: string;
  name: string;
  role: string;
  template: WeekTemplate;
  timeOff: TimeOff[];
};

// Each person's standard week and their days off. The weekly plan and run
// sheets use this to know who is available. The same details are on each
// person's record.
export function CrewAvailability({
  courseId,
  crew,
  canEdit,
}: {
  courseId: string;
  crew: CrewMember[];
  canEdit: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!crew.length)
    return (
      <p className="text-sm text-[var(--ink-3)]">
        No one has been added to this course yet.
      </p>
    );
  return (
    <div className="flex flex-col divide-y divide-[var(--hair)] rounded-xl border border-[var(--hair)]">
      {crew.map((m) => (
        <div key={m.personId} className="flex flex-col gap-2 p-3">
          <button
            type="button"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left"
            onClick={() => setOpenId(openId === m.personId ? null : m.personId)}
          >
            <span className="min-w-[160px] font-semibold">{m.name}</span>
            <span className="text-xs text-[var(--ink-3)]">{m.role}</span>
            <span className="text-xs text-[var(--ink-2)]">
              {templateSummary(m.template)}
            </span>
            {m.timeOff.length > 0 && (
              <span className="text-xs text-[var(--warn)]">
                Off: {m.timeOff.map(timeOffLabel).join(", ")}
              </span>
            )}
          </button>
          {openId === m.personId && (
            <div className="flex flex-col gap-4 rounded-lg bg-[var(--soft)] p-3">
              <WeekTemplateEditor
                courseId={courseId}
                personId={m.personId}
                template={m.template}
                canEdit={canEdit}
              />
              <div>
                <span className="lbl">Days off</span>
                <div className="mt-1.5">
                  <TimeOffEditor
                    courseId={courseId}
                    personId={m.personId}
                    timeOff={m.timeOff}
                    canEdit={canEdit}
                  />
                </div>
              </div>
              <Link
                href={`/courses/${courseId}/people/${m.personId}`}
                className="text-sm text-[var(--accent)] hover:underline"
              >
                Open {m.name.split(" ")[0]}&rsquo;s full record →
              </Link>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
