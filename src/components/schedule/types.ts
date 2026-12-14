import type { Slot } from "@/lib/schedule";

export type Assignment = {
  id: string;
  personId: string;
  personName: string;
  equipmentId: string | null;
  equipmentName: string | null;
  status: "open" | "done" | "not_done";
  reason: string | null;
  hours: number | null;
};

export type PlanJob = {
  id: string;
  date: string;
  slot: Slot;
  name: string;
  category: string;
  areas: string[];
  notes: string | null;
  startTime?: string | null; // "06:30", optional
  fromProgram: boolean;
  assignments: Assignment[];
};

// Who can work on one day.
export type DayCrew = {
  date: string;
  people: {
    personId: string;
    name: string;
    hours: number;
    off: boolean;
    working: boolean;
  }[];
};
