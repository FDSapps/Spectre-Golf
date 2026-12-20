// The daily Deacon run time for a course: "HH:MM" in the course's own time
// zone, kept on course_integrations.config.run_at. Safe in browser and server.

import { isValidTimeZone } from "@/lib/timezones";

export const DEFAULT_RUN_AT = "06:00";

export function parseRunAt(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v.trim());
  return m ? `${m[1]}:${m[2]}` : null;
}

// "06:00" -> "6:00 AM"
export function runAtLabel(runAt: string): string {
  const [h, m] = runAt.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// The course-local date ("YYYY-MM-DD") and minutes past midnight of an instant.
function localParts(at: Date, tz: string): { day: string; minutes: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return {
    day: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

const GRACE_MIN = 60; // a run counts as missed an hour after its time

// Whether today's run is due, done or missed, in the course's time zone.
// A run done any time after the previous day's run time counts for today.
export function runState(
  runAt: string,
  timezone: string | null | undefined,
  lastRunAt: string | null,
  now = new Date(),
): "done" | "upcoming" | "missed" {
  const tz = timezone && isValidTimeZone(timezone) ? timezone : "UTC";
  const [h, m] = runAt.split(":").map(Number);
  const at = h * 60 + m;
  const today = localParts(now, tz);
  // Last run counts if it was today (local), or yesterday after the run time
  // (an early-morning run before today's time still has fresh data).
  if (lastRunAt) {
    const last = localParts(new Date(lastRunAt), tz);
    if (last.day === today.day) return "done";
    const yesterday = localParts(new Date(now.getTime() - 864e5), tz).day;
    if (today.minutes < at && last.day === yesterday && last.minutes >= at)
      return "done";
  }
  if (today.minutes < at + GRACE_MIN) return "upcoming";
  return "missed";
}

// Whether a scheduled runner should pull now: today's run time has passed
// (course time) and no pull has counted for today yet.
export function isDue(
  runAt: string,
  timezone: string | null | undefined,
  lastRunAt: string | null,
  now = new Date(),
): boolean {
  const tz = timezone && isValidTimeZone(timezone) ? timezone : "UTC";
  const [h, m] = runAt.split(":").map(Number);
  if (localParts(now, tz).minutes < h * 60 + m) return false;
  return runState(runAt, tz, lastRunAt, now) !== "done";
}
