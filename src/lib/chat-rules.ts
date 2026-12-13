// Who takes part in Crew Chat, and how. Pure rules shared by the server
// (which sets up channels on Stream) and the chat screen.
// Agreed with Michael on 2026-12-13; see docs/crew-chat.md.

import { effectivePermissions, type CoursePermission, type CourseRole } from "@/lib/access";

export type RosterMember = {
  personId: string;
  fullName: string;
  language: string;
  role: CourseRole;
  status: "invited" | "active" | "deactivated";
  extra: CoursePermission[];
};

// Everyone at the course is in chat, except owners/GMs who haven't been
// given "See crew chat". Deactivated people are out.
export function inChat(m: RosterMember): boolean {
  if (m.status === "deactivated") return false;
  if (m.role !== "owner_gm") return true;
  return effectivePermissions(m.role, m.extra).has("view_crew_chat");
}

// Sees (and joins) every team channel at the course.
export function seesAllTeams(m: RosterMember): boolean {
  return inChat(m) && effectivePermissions(m.role, m.extra).has("view_crew_chat");
}

// Creates team channels and decides who is in them.
export function managesChannels(m: RosterMember): boolean {
  return inChat(m) && effectivePermissions(m.role, m.extra).has("manage_channels");
}

// Private 1:1 messages: anyone in chat at the same course (Michael,
// 2026-12-13). Managers can't read them.
export function canMessagePrivately(a: RosterMember, b: RosterMember): boolean {
  return a.personId !== b.personId && inChat(a) && inChat(b);
}

// Stream channel ids. Ids may only use letters, digits, "-" and "_".
export const allCrewChannelId = (courseId: string) => `crew-${courseId}`;

export type ChannelKind = "all" | "team" | "dm";
