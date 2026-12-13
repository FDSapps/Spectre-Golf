"use server";

import { getMe } from "@/lib/people";
import {
  isPushSub,
  pushPublicKey,
  removePushSub,
  savePushSub,
} from "@/lib/push";
import {
  canMessagePrivately,
  managesChannels,
  type RosterMember,
} from "@/lib/chat-rules";
import {
  chatTokenFor,
  createTeamChannel,
  deleteTeamChannel,
  loadRoster,
  openDirectChannel,
  startChannelCall,
  translateForReader,
  updateTeamChannel,
} from "@/lib/stream";

// Who the signed-in person is at this course, for chat. Spectre staff count
// as channel managers everywhere.
async function chatViewer(
  courseId: string,
): Promise<{ me: RosterMember; roster: RosterMember[]; staff: boolean }> {
  const me = await getMe();
  if (!me) throw new Error("Not signed in to Spectre");
  const roster = await loadRoster(courseId);
  const mine = roster.find(
    (m) => m.personId === me.personId && m.status !== "deactivated",
  );
  if (mine) return { me: mine, roster, staff: me.isStaff };
  if (!me.isStaff) throw new Error("Not a member of this course");
  return {
    me: {
      personId: me.personId,
      fullName: me.fullName,
      language: me.language,
      role: "superintendent",
      status: "active",
      extra: [],
    },
    roster,
    staff: true,
  };
}

export async function chatTokenAction(courseId: string): Promise<string> {
  const { me } = await chatViewer(courseId);
  return chatTokenFor(me.personId);
}

function cleanName(name: string) {
  const n = name.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!n) throw new Error("Give the channel a name");
  return n;
}

async function requireManager(courseId: string) {
  const v = await chatViewer(courseId);
  if (!v.staff && !managesChannels(v.me))
    throw new Error("You can't manage channels at this course");
  return v;
}

export async function createTeamChannelAction(
  courseId: string,
  name: string,
  memberIds: string[],
) {
  const { me } = await requireManager(courseId);
  return createTeamChannel(courseId, cleanName(name), me.personId, memberIds);
}

export async function updateTeamChannelAction(
  courseId: string,
  channelId: string,
  name: string,
  memberIds: string[],
) {
  await requireManager(courseId);
  await updateTeamChannel(courseId, channelId, cleanName(name), memberIds);
}

export async function deleteTeamChannelAction(
  courseId: string,
  channelId: string,
) {
  await requireManager(courseId);
  await deleteTeamChannel(courseId, channelId);
}

export async function openDirectChannelAction(
  courseId: string,
  otherPersonId: string,
) {
  const { me, roster, staff } = await chatViewer(courseId);
  const other = roster.find((m) => m.personId === otherPersonId);
  if (!other) throw new Error("That person isn't at this course");
  if (!staff && !canMessagePrivately(me, other))
    throw new Error("You can't message that person");
  return openDirectChannel(courseId, me.personId, other.personId);
}

export async function translateForMeAction(
  courseId: string,
  channelId: string,
  messageIds?: string[],
) {
  const { me } = await chatViewer(courseId);
  await translateForReader(
    courseId,
    channelId,
    me.personId,
    me.language,
    messageIds,
  );
}

export async function startCallAction(
  courseId: string,
  channelId: string,
): Promise<string> {
  const { me } = await chatViewer(courseId);
  return startChannelCall(courseId, channelId, me.personId);
}

export async function pushKeyAction(): Promise<string> {
  return pushPublicKey();
}

export async function subscribePushAction(
  courseId: string,
  sub: unknown,
  userAgent: string | null,
) {
  const { me } = await chatViewer(courseId);
  if (!isPushSub(sub))
    throw new Error("That notification setup didn't look right");
  await savePushSub(me.personId, sub, userAgent);
}

export async function unsubscribePushAction(
  courseId: string,
  endpoint: string,
) {
  const { me } = await chatViewer(courseId);
  await removePushSub(me.personId, endpoint);
}
