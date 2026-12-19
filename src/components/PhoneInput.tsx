"use client";

import { useMemo, useState } from "react";
import { AsYouType, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";
import { COUNTRIES } from "@/lib/countries";
import { useMounted } from "@/lib/use-mounted";

// Phone number box with a country picker on its left edge. The picker adds
// the country code; the form receives the full number (e.g. +15125550100)
// under `name`. Typing a number that starts with + overrides the picker.
export function PhoneInput({
  name,
  defaultCountry = "US",
  dark = false,
  value,
  onChange,
  onCountryChange,
  inputLabel = "Phone number",
  autoFocus,
  compact = false,
}: {
  name?: string;
  defaultCountry?: CountryCode;
  dark?: boolean;
  value?: string;
  onChange?: (e164: string) => void;
  onCountryChange?: (country: CountryCode) => void;
  inputLabel?: string;
  autoFocus?: boolean;
  compact?: boolean; // matches 13.5px body text, for in-place editing
}) {
  // A stored number (+15125550100) opens on its own country.
  const initial = value ? parsePhoneNumberFromString(value) : undefined;
  const [country, setCountry] = useState<CountryCode>(initial?.country ?? defaultCountry);
  const [local, setLocal] = useState(initial ? initial.formatNational() : (value ?? ""));
  const current = COUNTRIES.find((c) => c.code === country) ?? COUNTRIES[0];

  const mounted = useMounted();
  const full = useMemo(() => toE164(local, country), [local, country]);

  function update(nextLocal: string, nextCountry: CountryCode) {
    setLocal(nextLocal);
    setCountry(nextCountry);
    if (nextCountry !== country) onCountryChange?.(nextCountry);
    onChange?.(toE164(nextLocal, nextCountry));
  }

  const box = dark
    ? "border-[#2b4a72] bg-[var(--navy-deep)] text-white focus-within:outline-[rgba(86,182,240,.55)]"
    : "border-[var(--hair-2)] bg-[var(--panel)] text-[var(--ink)] focus-within:outline-[var(--accent-line)]";

  return (
    <div className={`flex ${compact ? "min-h-8" : "min-h-11"} w-full items-stretch overflow-hidden rounded-lg border focus-within:outline focus-within:outline-2 ${box}`}>
      <label className={`relative flex shrink-0 items-center gap-1.5 border-r ${compact ? "px-2" : "px-3"} ${dark ? "border-[#2b4a72]" : "border-[var(--hair)] bg-[var(--panel-2)]"}`}>
        <span aria-hidden="true" className={`${compact ? "text-base" : "text-lg"} leading-none`}>{current.flag}</span>
        <span aria-hidden="true" className={`${compact ? "text-[13px]" : "text-sm"} tabular-nums`}>{current.dial}</span>
        <span aria-hidden="true" className="text-[10px] opacity-60">▾</span>
        <select
          aria-label="Country code"
          value={country}
          onChange={(e) => update(local, e.target.value as CountryCode)}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {(mounted ? COUNTRIES : [current]).map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.name} ({c.dial})
            </option>
          ))}
        </select>
      </label>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        aria-label={inputLabel}
        autoFocus={autoFocus}
        value={local}
        placeholder={example(country)}
        onChange={(e) => {
          const v = e.target.value;
          // A pasted international number picks its own country.
          const parsed = v.trim().startsWith("+") ? parsePhoneNumberFromString(v) : undefined;
          if (parsed?.country) update(parsed.formatNational(), parsed.country);
          else update(v, country);
        }}
        className={`min-w-0 flex-1 bg-transparent ${compact ? "px-2 text-base md:text-[13.5px]" : "px-3 text-base"} outline-none ${dark ? "placeholder:text-[#6f87a6]" : "placeholder:text-[var(--ink-3)]"}`}
      />
      {name && <input type="hidden" name={name} value={full} />}
    </div>
  );
}

function toE164(local: string, country: CountryCode): string {
  const raw = local.trim();
  if (!raw) return "";
  const parsed = parsePhoneNumberFromString(raw, country);
  if (parsed) return parsed.number;
  // Let the server explain what's wrong rather than silently dropping it.
  const digits = raw.replace(/[^\d+]/g, "");
  return digits.startsWith("+") ? digits : `${COUNTRIES.find((c) => c.code === country)?.dial ?? ""}${digits}`;
}

function example(country: CountryCode): string {
  const samples: Partial<Record<CountryCode, string>> = { US: "512 555 0100", CA: "416 555 0100", TH: "81 234 5678", MX: "55 1234 5678", ES: "612 34 56 78", GB: "7700 900123" };
  return samples[country] ?? new AsYouType(country).input("") ?? "";
}
