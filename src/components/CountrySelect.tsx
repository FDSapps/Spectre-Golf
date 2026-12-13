"use client";

import { COUNTRIES, findCountry } from "@/lib/countries";
import { useMounted } from "@/lib/use-mounted";

// Country drop-down for course forms. Stores the country's English name.
export function CountrySelect({
  name,
  defaultValue,
  className,
  onChange,
}: {
  name: string;
  defaultValue?: string | null;
  className?: string;
  onChange?: (name: string) => void;
}) {
  const mounted = useMounted();
  const match = findCountry(defaultValue);
  const list = mounted ? COUNTRIES : match ? [match] : [];
  return (
    <select name={name} defaultValue={match?.name ?? defaultValue ?? ""} className={className} onChange={(e) => onChange?.(e.target.value)}>
      <option value="">Choose a country</option>
      {defaultValue && !match && <option value={defaultValue}>{defaultValue}</option>}
      {list.map((c) => (
        <option key={c.code} value={c.name}>
          {c.flag} {c.name}
        </option>
      ))}
    </select>
  );
}
