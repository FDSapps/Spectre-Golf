// Day-one data sources (Michael, Oct 2026). Only some partners give API
// access, so every source can also be fed by uploading files.
export type SourceKey = "turflogic" | "weather" | "lab" | "drive" | "pdf";

export type DataSource = {
  key: SourceKey;
  label: string;
  what: string;
  feeds: string[]; // module names this source fills in
  accept: string; // file types offered in the upload box
  connection: string; // how it connects today
};

export const SOURCES: DataSource[] = [
  {
    key: "turflogic",
    label: "Turflogic",
    what: "Turf health scores and drone stress maps.",
    feeds: ["Intelligence", "Stress Maps", "3D Model"],
    accept: ".csv,.xlsx,.xls,.json,.pdf,.zip,.tif,.tiff",
    connection: "File upload for now; a direct connection is planned.",
  },
  {
    key: "weather",
    label: "Weather",
    what: "On-site station readings and the forecast.",
    feeds: ["Weather", "Intelligence", "Irrigation"],
    accept: ".csv,.xlsx,.xls,.json,.txt",
    connection: "File upload for now; a live station feed is planned.",
  },
  {
    key: "lab",
    label: "Water and soil lab results",
    what: "Soil, tissue and water test reports.",
    feeds: ["GeoCore", "Tissue", "Fertility", "Irrigation"],
    accept: ".pdf,.csv,.xlsx,.xls",
    connection: "Upload each lab report as it arrives.",
  },
  {
    key: "drive",
    label: "Google Drive",
    what: "Course documents: budgets, schedules, plans and records.",
    feeds: ["Finance", "Schedules", "Equipment", "Inventory", "Staff"],
    accept: ".pdf,.csv,.xlsx,.xls,.docx,.doc,.txt",
    connection: "Upload files from Drive for now; linking a Drive folder is planned.",
  },
  {
    key: "pdf",
    label: "PDF reports",
    what: "Any other reports Spectre should read.",
    feeds: ["Intelligence"],
    accept: ".pdf",
    connection: "Upload PDFs; Spectre will read them.",
  },
];

export const findSource = (key: string) => SOURCES.find((s) => s.key === key);
