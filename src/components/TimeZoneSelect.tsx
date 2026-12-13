"use client";

import { useEffect, useMemo, useState } from "react";
import { timeZoneGroups } from "@/lib/timezones";

// Time zone drop-down, grouped by region. Starts on the browser's own zone
// when no value is given.
export function TimeZoneSelect({ name, defaultValue, className }: { name: string; defaultValue?: string; className?: string }) {
  // Built in the browser only: the server's time zone list can differ.
  const [mounted, setMounted] = useState(false);
  const groups = useMemo(() => (mounted ? timeZoneGroups() : []), [mounted]);
  const [value, setValue] = useState(defaultValue ?? "UTC");
  useEffect(() => {
    setMounted(true);
    if (!defaultValue) setValue(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  }, [defaultValue]);
  if (!mounted) {
    return (
      <select name={name} value={value} onChange={() => {}} className={className}>
        <option value={value}>{value}</option>
      </select>
    );
  }
  const known = groups.some((g) => g.zones.some((z) => z.id === value));
  return (
    <select name={name} value={value} onChange={(e) => setValue(e.target.value)} className={className}>
      {!known && <option value={value}>{value} (not recognised, pick one)</option>}
      {groups.map((g) => (
        <optgroup key={g.region} label={g.region}>
          {g.zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
