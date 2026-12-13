"use client";

import { useState } from "react";

// An "Edit" button that opens a form in place, inside a detail panel,
// instead of sending people to a separate page.
export function InlineEditor({
  label,
  startOpen = false,
  children,
}: {
  label: string;
  startOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(startOpen);
  if (!open)
    return (
      <button type="button" className="btn-pri" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <div className="rounded-xl border border-[var(--hair)] bg-[var(--panel)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="lbl">{label}</span>
        <button
          type="button"
          className="btn min-h-[30px] px-3 text-[13px]"
          onClick={() => setOpen(false)}
        >
          Close
        </button>
      </div>
      {children}
    </div>
  );
}
