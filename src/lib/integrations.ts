// How a course's data gets into Spectre, besides file uploads.

export type IntegrationKind = "api" | "account" | "shared_folder";
export type Schedule = "hourly" | "daily" | "weekly" | "manual";

export const KINDS: { key: IntegrationKind; label: string; blurb: string }[] = [
  {
    key: "api",
    label: "API connection",
    blurb: "The provider gave Spectre an API key.",
  },
  {
    key: "account",
    label: "Account login",
    blurb:
      "Spectre signs in to the course's account on another system and collects the data.",
  },
  {
    key: "shared_folder",
    label: "Shared folder",
    blurb: "Documents shared from Google Drive, Dropbox or similar.",
  },
];

export const SCHEDULES: { key: Schedule; label: string }[] = [
  { key: "hourly", label: "Every hour" },
  { key: "daily", label: "Once a day" },
  { key: "weekly", label: "Once a week" },
  { key: "manual", label: "Only when asked" },
];

// Suggestions only: any provider name can be typed.
export const PROVIDERS: Record<IntegrationKind, string[]> = {
  api: [
    "Turflogic",
    "Davis WeatherLink",
    "Tempest",
    "DTN",
    "Toro Lynx",
    "Rain Bird IC System",
    "POGO",
    "Spectrum",
  ],
  account: [
    "Toro Lynx",
    "Rain Bird CirrusPRO",
    "Turf Pro",
    "Waypoint Analytical",
    "Brookside Labs",
    "Golf Course Manager",
  ],
  shared_folder: ["Google Drive", "Dropbox", "OneDrive", "Box"],
};

export type IntegrationRow = {
  id: string;
  kind: IntegrationKind;
  provider: string;
  source: string;
  config: {
    url?: string;
    username?: string;
    account?: string;
    folder?: string;
    run_at?: string; // Deacon: daily run time, "HH:MM" course time
  };
  secret_id: string | null;
  schedule: Schedule;
  status: "waiting" | "active" | "paused" | "error";
  last_run_at: string | null;
  last_error: string | null;
  note: string | null;
  created_at: string;
};

export const kindLabel = (k: string) =>
  KINDS.find((x) => x.key === k)?.label ?? k;
export const scheduleLabel = (s: string) =>
  SCHEDULES.find((x) => x.key === s)?.label ?? s;
