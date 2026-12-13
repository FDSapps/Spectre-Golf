// Country list for phone and course forms: ISO code, English name, dialling
// code and flag. Safe to use in the browser and on the server.
import { getCountries, getCountryCallingCode, type CountryCode } from "libphonenumber-js/min";

export type Country = { code: CountryCode; name: string; dial: string; flag: string };

const names = new Intl.DisplayNames(["en"], { type: "region" });

function flag(code: string) {
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export const COUNTRIES: Country[] = getCountries()
  .map((code) => ({ code, name: names.of(code) ?? code, dial: `+${getCountryCallingCode(code)}`, flag: flag(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

// Matches a stored country name (or code) back to its entry.
export function findCountry(value?: string | null): Country | undefined {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  return COUNTRIES.find((c) => c.code.toLowerCase() === v || c.name.toLowerCase() === v);
}
