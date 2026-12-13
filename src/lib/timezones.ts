// Time zones for the course forms, grouped by region with their current UTC
// offset, e.g. "Chicago (UTC−6)". Safe to use in the browser and on the server.

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function offset(tz: string): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" })
    .formatToParts(new Date())
    .find((p) => p.type === "timeZoneName")?.value;
  return (part ?? "GMT").replace("GMT", "UTC").replace("-", "−").replace(/^UTC$/, "UTC±0");
}

export type TimeZoneGroup = { region: string; zones: { id: string; label: string }[] };

export function timeZoneGroups(): TimeZoneGroup[] {
  const listed = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const ids = listed.includes("UTC") ? listed : [...listed, "UTC"];
  const groups = new Map<string, { id: string; label: string }[]>();
  for (const id of ids) {
    const [region, ...rest] = id.split("/");
    const place = rest.length ? rest.join(" / ").replace(/_/g, " ") : region;
    const key = rest.length ? region : "Other";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ id, label: `${place} (${offset(id)})` });
  }
  return [...groups.entries()].map(([region, zones]) => ({ region, zones }));
}

// Today's date for a course (with its local time when asked), falling back
// to UTC if its time zone is unknown.
export function courseDate(tz?: string | null, withTime = false): string {
  const zone = tz && isValidTimeZone(tz) ? tz : "UTC";
  const date = new Date().toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", timeZone: zone });
  if (!withTime) return date;
  const time = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone });
  return `${date} · ${time}${zone === "UTC" ? " UTC" : ""}`;
}
