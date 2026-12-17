import "server-only";
import { createHash } from "node:crypto";
import { StreamClient } from "@stream-io/node-sdk";
import { supabaseAdmin } from "@/lib/supabase";
import type { CoursePermission, CourseRole } from "@/lib/access";
import {
  allCrewChannelId,
  inChat,
  seesAllTeams,
  type ChannelKind,
  type RosterMember,
} from "@/lib/chat-rules";

// Stream holds the chat itself. Spectre (Supabase) stays the source of truth
// for who is at a course and what they may do; this file copies that onto
// Stream: users, the course's "All crew" channel, and team channel members.

export const SYSTEM_USER_ID = "spectre";
const CHANNEL_TYPE = "messaging";
// Replies in side threads are off for now: crews reply inline with quotes.
const CONFIG = { replies: false };

export function chatConfigured(): boolean {
  return !!(
    process.env.NEXT_PUBLIC_STREAM_API_KEY && process.env.STREAM_API_SECRET
  );
}

let client: StreamClient | null = null;
function stream(): StreamClient {
  if (!client) {
    client = new StreamClient(
      process.env.NEXT_PUBLIC_STREAM_API_KEY!,
      process.env.STREAM_API_SECRET!,
      {
        timeout: 10_000,
      },
    );
  }
  return client;
}

// A short-lived token that lets one person's phone connect to Stream as them.
export function chatTokenFor(personId: string): string {
  return stream().generateUserToken({
    user_id: personId,
    validity_in_seconds: 60 * 60,
  });
}

export async function loadRoster(courseId: string): Promise<RosterMember[]> {
  const admin = supabaseAdmin();
  const [{ data: rows, error }, { data: grants, error: gErr }] =
    await Promise.all([
      admin
        .from("course_members")
        .select(
          "person_id, role, status, person:people!course_members_person_id_fkey(full_name, preferred_language)",
        )
        .eq("course_id", courseId),
      admin
        .from("member_permissions")
        .select("person_id, permission")
        .eq("course_id", courseId),
    ]);
  if (error) throw error;
  if (gErr) throw gErr;
  const extra = new Map<string, CoursePermission[]>();
  for (const g of grants ?? []) {
    extra.set(g.person_id, [
      ...(extra.get(g.person_id) ?? []),
      g.permission as CoursePermission,
    ]);
  }
  return (rows ?? []).map((r) => {
    const p = r.person as unknown as {
      full_name: string;
      preferred_language: string;
    } | null;
    return {
      personId: r.person_id,
      fullName: p?.full_name ?? "Unknown",
      language: p?.preferred_language ?? "en",
      role: r.role as CourseRole,
      status: r.status as RosterMember["status"],
      extra: extra.get(r.person_id) ?? [],
    };
  });
}

type ChatUser = { personId: string; fullName: string; language: string };

async function upsertUsers(users: ChatUser[]) {
  if (users.length === 0) return;
  // Stream accepts up to 100 users per call.
  for (let i = 0; i < users.length; i += 100) {
    await stream().upsertUsers(
      users.slice(i, i + 100).map((u) => ({
        id: u.personId,
        name: u.fullName,
        language: (u.language || "en").slice(0, 2),
        role: "user",
      })),
    );
  }
}

let appReady = false;
async function ensureApp() {
  if (appReady) return;
  await stream().upsertUsers([
    { id: SYSTEM_USER_ID, name: "Spectre", role: "admin" },
  ]);
  // Translate every message into each reader's language.
  await stream().updateApp({ auto_translation_enabled: true });
  await lockDownChannels();
  appReady = true;
}

// Spectre's server creates channels and decides who is in them. Stream's
// defaults would let anyone create channels from their phone, and let whoever
// a channel was created by (a team's creator, or whoever opened a private
// message) add people, rename it or delete it. Those powers are removed for
// ordinary chat users; sending, reacting, uploading and editing or deleting
// your own messages are untouched.
const LOCKED_USER_GRANTS = [
  "create-channel",
  "update-channel-owner",
  "update-channel-members-owner",
  "delete-channel-owner",
  "truncate-channel-owner",
  "recreate-channel-owner",
];
async function lockDownChannels() {
  const type = await stream().chat.getChannelType({ name: CHANNEL_TYPE });
  const user = type.grants?.user ?? [];
  const next = user.filter((g) => !LOCKED_USER_GRANTS.includes(g));
  if (next.length === user.length) return;
  await stream().chat.updateChannelType({
    name: CHANNEL_TYPE,
    grants: { user: next },
  } as never);
}

async function channelMemberIds(
  type: string,
  id: string,
): Promise<Set<string>> {
  const ids = new Set<string>();
  for (let offset = 0; ; offset += 100) {
    const res = await stream().chat.queryMembers({
      payload: { type, id, filter_conditions: {}, limit: 100, offset },
    });
    for (const m of res.members) if (m.user_id) ids.add(m.user_id);
    if (res.members.length < 100) break;
  }
  return ids;
}

// Makes a channel's members match `want`. People in `keep` (Spectre staff
// who opened the chat) are never removed.
async function setMembers(id: string, want: Set<string>, keep: Set<string>) {
  const have = await channelMemberIds(CHANNEL_TYPE, id);
  const add = [...want].filter((u) => !have.has(u));
  const remove = [...have].filter(
    (u) => !want.has(u) && !keep.has(u) && u !== SYSTEM_USER_ID,
  );
  if (add.length === 0 && remove.length === 0) return;
  await stream()
    .chat.channel(CHANNEL_TYPE, id)
    .update({
      add_members: add.length ? add.map((user_id) => ({ user_id })) : undefined,
      remove_members: remove.length ? remove : undefined,
    });
}

export type TeamChannel = { id: string; name: string; memberIds: string[] };

export async function listTeamChannels(
  courseId: string,
): Promise<TeamChannel[]> {
  const res = await stream().chat.queryChannels({
    filter_conditions: {
      type: CHANNEL_TYPE,
      course_id: courseId,
      kind: "team",
    },
    sort: [{ field: "created_at", direction: 1 }],
    limit: 30,
    member_limit: 100,
    state: true,
  });
  return res.channels.flatMap((c) => {
    if (!c.channel) return [];
    const custom = channelCustom(c.channel);
    if (custom.course_id !== courseId || custom.kind !== "team") return [];
    return [
      {
        id: c.channel.id,
        name: String(custom.name ?? "Team"),
        memberIds: (c.members ?? []).flatMap((m) =>
          m.user_id && m.user_id !== SYSTEM_USER_ID ? [m.user_id] : [],
        ),
      },
    ];
  });
}

// Custom channel fields come back either nested under `custom` or at the top
// level depending on the API path; accept both.
function channelCustom(ch: object): Record<string, unknown> {
  const c = ch as Record<string, unknown>;
  return { ...c, ...((c.custom as Record<string, unknown>) ?? {}) };
}

const lastSync = new Map<string, number>();

// Brings Stream in line with Spectre for one course. Cheap enough to run when
// someone opens chat; skipped if it ran in the last minute unless forced.
// `viewer` is added when they are Spectre staff without a course membership.
export async function syncCourseChat(
  courseId: string,
  opts: { force?: boolean; staffViewer?: ChatUser } = {},
): Promise<RosterMember[]> {
  const roster = await loadRoster(courseId);
  const recently = Date.now() - (lastSync.get(courseId) ?? 0) < 60_000;
  if (recently && !opts.force && !opts.staffViewer) return roster;

  await ensureApp();

  const chatters = roster.filter(inChat);
  const staff = opts.staffViewer ? [opts.staffViewer] : [];
  await upsertUsers([...chatters, ...staff]);

  const admin = supabaseAdmin();
  const { data: staffRows } = await admin
    .from("people")
    .select("id")
    .eq("is_spectre_staff", true);
  const keep = new Set((staffRows ?? []).map((r) => r.id as string));

  // "All crew": everyone in chat at the course.
  const allId = allCrewChannelId(courseId);
  await stream()
    .chat.channel(CHANNEL_TYPE, allId)
    .getOrCreate({
      data: {
        created_by_id: SYSTEM_USER_ID,
        auto_translation_enabled: true,
        config_overrides: CONFIG,
        custom: {
          name: "All crew",
          course_id: courseId,
          kind: "all" satisfies ChannelKind,
        },
        members: [{ user_id: SYSTEM_USER_ID }],
      },
    });
  const allWant = new Set(chatters.map((m) => m.personId));
  for (const s of staff) allWant.add(s.personId);
  await setMembers(allId, allWant, keep);

  // Team channels: whoever was picked, plus everyone who sees all teams;
  // people no longer in chat are taken out.
  const allowed = new Set(chatters.map((m) => m.personId));
  const overseers = chatters.filter(seesAllTeams).map((m) => m.personId);
  for (const team of await listTeamChannels(courseId)) {
    const want = new Set(
      team.memberIds.filter((id) => allowed.has(id) || keep.has(id)),
    );
    for (const id of overseers) want.add(id);
    for (const s of staff) want.add(s.personId);
    await setMembers(team.id, want, keep);
  }

  // Deactivated people also leave their private conversations at this course.
  const gone = roster
    .filter((m) => m.status === "deactivated")
    .map((m) => m.personId);
  if (gone.length) {
    const res = await stream().chat.queryChannels({
      filter_conditions: {
        type: CHANNEL_TYPE,
        course_id: courseId,
        kind: "dm",
        members: { $in: gone },
      },
      limit: 30,
      member_limit: 10,
      state: true,
    });
    for (const c of res.channels) {
      if (!c.channel || channelCustom(c.channel).course_id !== courseId)
        continue;
      const leave = gone.filter((id) =>
        (c.members ?? []).some((m) => m.user_id === id),
      );
      if (leave.length)
        await stream()
          .chat.channel(CHANNEL_TYPE, c.channel.id)
          .update({ remove_members: leave });
    }
  }

  lastSync.set(courseId, Date.now());
  return roster;
}

// Called after someone is added, deactivated or given permissions. Never
// blocks the people page if Stream is down or not set up yet.
export async function syncCourseChatQuietly(courseId: string) {
  if (!chatConfigured()) return;
  try {
    await syncCourseChat(courseId, { force: true });
  } catch (e) {
    console.error("Crew Chat sync failed", e);
  }
}

export async function createTeamChannel(
  courseId: string,
  name: string,
  creatorId: string,
  memberIds: string[],
) {
  const roster = await loadRoster(courseId);
  const chatters = new Set(roster.filter(inChat).map((m) => m.personId));
  const overseers = roster.filter(seesAllTeams).map((m) => m.personId);
  const members = new Set([
    creatorId,
    ...overseers,
    ...memberIds.filter((id) => chatters.has(id)),
  ]);
  const id = `team-${crypto.randomUUID()}`;
  await stream()
    .chat.channel(CHANNEL_TYPE, id)
    .getOrCreate({
      data: {
        created_by_id: creatorId,
        auto_translation_enabled: true,
        config_overrides: CONFIG,
        custom: {
          name,
          course_id: courseId,
          kind: "team" satisfies ChannelKind,
        },
        members: [...members].map((user_id) => ({ user_id })),
      },
    });
  return id;
}

export async function updateTeamChannel(
  courseId: string,
  channelId: string,
  name: string,
  memberIds: string[],
) {
  const team = (await listTeamChannels(courseId)).find(
    (t) => t.id === channelId,
  );
  if (!team) throw new Error("Channel not found at this course");
  const roster = await loadRoster(courseId);
  const chatters = new Set(roster.filter(inChat).map((m) => m.personId));
  const want = new Set([
    ...memberIds.filter((id) => chatters.has(id)),
    ...roster.filter(seesAllTeams).map((m) => m.personId),
  ]);
  await stream()
    .chat.channel(CHANNEL_TYPE, channelId)
    .updateChannelPartial({ set: { name } });
  await setMembers(channelId, want, new Set());
}

export async function deleteTeamChannel(courseId: string, channelId: string) {
  const team = (await listTeamChannels(courseId)).find(
    (t) => t.id === channelId,
  );
  if (!team) throw new Error("Channel not found at this course");
  await stream()
    .chat.channel(CHANNEL_TYPE, channelId)
    .delete({ hard_delete: false });
}

// One private conversation per pair of people per course.
export async function openDirectChannel(
  courseId: string,
  a: string,
  b: string,
) {
  const [x, y] = [a, b].sort();
  const id =
    "dm-" +
    createHash("sha256")
      .update(`${courseId}|${x}|${y}`)
      .digest("hex")
      .slice(0, 40);
  await stream()
    .chat.channel(CHANNEL_TYPE, id)
    .getOrCreate({
      data: {
        created_by_id: a,
        auto_translation_enabled: true,
        config_overrides: CONFIG,
        // `pair` keeps both names showing after one of them leaves the course.
        custom: {
          course_id: courseId,
          kind: "dm" satisfies ChannelKind,
          pair: [x, y],
        },
        members: [{ user_id: x }, { user_id: y }],
      },
    });
  // Someone who left and came back rejoins an existing conversation.
  await setMembers(id, new Set([x, y]), new Set());
  return id;
}

// Stream's automatic translation only covers the most common language in a
// channel once three or more languages are in use (e.g. English, Spanish and
// Thai at one course). This fills in the reader's own language for messages
// they can see; each translation is stored on the message, so it happens once
// per language, and Stream pushes the update to everyone watching.
export async function translateForReader(
  courseId: string,
  channelId: string,
  readerId: string,
  language: string,
  messageIds?: string[],
) {
  const lang = (language || "en").slice(0, 2);
  const ch = stream().chat.channel(CHANNEL_TYPE, channelId);
  const res = await stream().chat.queryChannels({
    filter_conditions: { cid: `${CHANNEL_TYPE}:${channelId}` },
    limit: 1,
    member_limit: 0,
    message_limit: messageIds?.length ? 0 : 50,
    state: true,
  });
  const found = res.channels[0];
  if (!found?.channel || channelCustom(found.channel).course_id !== courseId)
    return;
  const member = await stream().chat.queryMembers({
    payload: {
      type: CHANNEL_TYPE,
      id: channelId,
      filter_conditions: { id: readerId },
      limit: 1,
    },
  });
  if (!member.members.some((m) => m.user_id === readerId)) return;

  const messages = messageIds?.length
    ? (await ch.getManyMessages({ ids: messageIds.slice(0, 50) })).messages
    : (found.messages ?? []);
  const missing = messages.filter((m) => {
    const i18n = (m.i18n ?? {}) as Record<string, string>;
    return (
      m.text &&
      m.type !== "deleted" &&
      i18n.language &&
      i18n.language !== lang &&
      !i18n[`${lang}_text`]
    );
  });
  for (let i = 0; i < missing.length; i += 5) {
    await Promise.all(
      missing.slice(i, i + 5).map((m) =>
        stream()
          .chat.translateMessage({ id: m.id, language: lang as never })
          .catch((e) => console.error("Translate failed", m.id, e)),
      ),
    );
  }
}

// Unread messages for one person across their chats at one course (for the
// top-bar Course | Chat pill).
export async function unreadAtCourse(
  courseId: string,
  personId: string,
): Promise<number> {
  const res = await stream().chat.queryChannels({
    filter_conditions: {
      type: CHANNEL_TYPE,
      course_id: courseId,
      members: { $in: [personId] },
    },
    user_id: personId,
    limit: 30,
    member_limit: 0,
    message_limit: 0,
    state: true,
  });
  let total = 0;
  for (const c of res.channels) {
    if (!c.channel || channelCustom(c.channel).course_id !== courseId) continue;
    total += c.read?.find((r) => r.user?.id === personId)?.unread_messages ?? 0;
  }
  return total;
}

// Starts an audio call for everyone in one chat (a private chat or a team
// channel) and rings the others. Only a member of the chat can start it,
// and only that chat's members are rung.
export async function startChannelCall(
  courseId: string,
  channelId: string,
  callerId: string,
): Promise<string> {
  if (channelId === allCrewChannelId(courseId))
    throw new Error("Calls aren't available in the All crew channel");
  const res = await stream().chat.queryChannels({
    filter_conditions: { cid: `${CHANNEL_TYPE}:${channelId}` },
    limit: 1,
    member_limit: 100,
    message_limit: 0,
    state: true,
  });
  const found = res.channels[0];
  if (!found?.channel || channelCustom(found.channel).course_id !== courseId)
    throw new Error("That chat wasn't found");
  const ids = (found.members ?? []).flatMap((m) =>
    m.user_id && m.user_id !== SYSTEM_USER_ID ? [m.user_id] : [],
  );
  if (!ids.includes(callerId)) throw new Error("You aren't in that chat");
  if (ids.length < 2) throw new Error("No one else is in that chat");

  const callId = `${channelId}-${Date.now().toString(36)}`.slice(0, 64);
  await stream()
    .video.call("audio_call", callId)
    .getOrCreate({
      ring: true,
      data: {
        created_by_id: callerId,
        members: ids.map((user_id) => ({ user_id })),
        custom: { course_id: courseId, channel_id: channelId },
      },
    });
  return callId;
}

// Who to notify about a new message in one chat: its members other than the
// sender who aren't connected right now, with their language. Plus the
// chat's course and a title for the notification.
export async function messagePushTargets(channelId: string, senderId: string) {
  const res = await stream().chat.queryChannels({
    filter_conditions: { cid: `${CHANNEL_TYPE}:${channelId}` },
    limit: 1,
    member_limit: 100,
    message_limit: 0,
    state: true,
  });
  const found = res.channels[0];
  if (!found?.channel) return null;
  const custom = channelCustom(found.channel);
  const courseId =
    typeof custom.course_id === "string" ? custom.course_id : null;
  if (!courseId) return null;
  const kind =
    (custom.kind as ChannelKind | undefined) ??
    (channelId.startsWith("dm-") ? "dm" : "team");
  const people = (found.members ?? []).flatMap((m) => {
    const u = m.user as
      | { id?: string; online?: boolean; language?: string }
      | undefined;
    if (
      !m.user_id ||
      m.user_id === senderId ||
      m.user_id === SYSTEM_USER_ID ||
      u?.online
    )
      return [];
    return [{ id: m.user_id, language: (u?.language ?? "en").slice(0, 2) }];
  });
  return {
    courseId,
    kind,
    name: typeof custom.name === "string" ? custom.name : null,
    people,
  };
}

export function verifyStreamWebhook(body: string, signature: string): boolean {
  try {
    return stream().verifyWebhook(body, signature);
  } catch {
    return false;
  }
}

// A message from Spectre itself in a course's "All crew" channel (e.g. a
// published run sheet). Stream translates it for each reader.
export async function postToAllCrew(courseId: string, text: string) {
  await stream()
    .chat.channel(CHANNEL_TYPE, allCrewChannelId(courseId))
    .sendMessage({ message: { text, user_id: SYSTEM_USER_ID } });
}

// Deleting a course: every chat at it (All crew, teams, private messages)
// goes for good, messages and attachments included. Every course channel
// carries course_id. Stream finishes the delete in the background.
export async function deleteCourseChannels(courseId: string): Promise<number> {
  const cids: string[] = [];
  for (let offset = 0; ; offset += 30) {
    const res = await stream().chat.queryChannels({
      filter_conditions: { type: CHANNEL_TYPE, course_id: courseId },
      limit: 30,
      offset,
      state: false,
    });
    for (const c of res.channels) {
      if (c.channel && channelCustom(c.channel).course_id === courseId)
        cids.push(c.channel.cid);
    }
    if (res.channels.length < 30) break;
  }
  for (let i = 0; i < cids.length; i += 100) {
    await stream().chat.deleteChannels({
      cids: cids.slice(i, i + 100),
      hard_delete: true,
    });
  }
  return cids.length;
}
