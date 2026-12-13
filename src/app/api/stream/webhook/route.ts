import { NextResponse } from "next/server";
import { messagePushTargets, verifyStreamWebhook } from "@/lib/stream";
import { sendPush } from "@/lib/push";

// Stream calls this for every new Crew Chat message and every ringing call
// (signed with the Stream secret). People who aren't in the app right now
// get a notification.
export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyStreamWebhook(body, req.headers.get("x-signature") ?? ""))
    return NextResponse.json({ error: "bad signature" }, { status: 401 });

  const event = JSON.parse(body) as {
    type?: string;
    call?: {
      custom?: { course_id?: string; channel_id?: string };
      created_by?: { id?: string; name?: string };
    };
    members?: { user_id?: string }[];
    channel_id?: string;
    message?: {
      id?: string;
      text?: string;
      type?: string;
      silent?: boolean;
      user?: { id?: string; name?: string };
      attachments?: { type?: string }[];
      i18n?: Record<string, string>;
    };
  };
  // A call ringing: tell the people being rung, so they can open Spectre.
  if (event.type === "call.ring") {
    const c = event.call;
    const caller = c?.created_by;
    const courseId = c?.custom?.course_id;
    const channelId = c?.custom?.channel_id;
    if (!caller?.id || !courseId || !channelId)
      return NextResponse.json({ ok: true });
    const ids = (event.members ?? []).flatMap((m) =>
      m.user_id && m.user_id !== caller.id ? [m.user_id] : [],
    );
    await sendPush(ids, {
      title: `📞 ${caller.name ?? "Someone"}`,
      body: "Calling you in Crew Chat",
      url: `/courses/${courseId}/chat?c=${encodeURIComponent(channelId)}`,
      tag: `call-${channelId}`,
    });
    return NextResponse.json({ ok: true });
  }

  const msg = event.message;
  if (
    event.type !== "message.new" ||
    !event.channel_id ||
    !msg?.user?.id ||
    msg.silent ||
    msg.type === "system"
  )
    return NextResponse.json({ ok: true });

  const target = await messagePushTargets(event.channel_id, msg.user.id);
  if (!target?.people.length) return NextResponse.json({ ok: true });

  const sender = msg.user.name ?? "Someone";
  const kindOf = msg.attachments?.[0]?.type;
  const fallback =
    kindOf === "image"
      ? "📷 Photo"
      : kindOf === "video"
        ? "🎬 Video"
        : kindOf === "voiceRecording" || kindOf === "audio"
          ? "🎤 Voice message"
          : kindOf
            ? "📎 File"
            : "";
  const lang = new Map(target.people.map((p) => [p.id, p.language]));
  const title =
    target.kind === "dm"
      ? sender
      : target.kind === "all"
        ? "All crew"
        : (target.name ?? "Crew Chat");

  await sendPush(
    target.people.map((p) => p.id),
    (personId) => {
      const l = lang.get(personId) ?? "en";
      const text =
        (msg.i18n?.[`${l}_text`] ?? msg.text ?? "").trim() || fallback;
      return {
        title,
        body: (target.kind === "dm" ? text : `${sender}: ${text}`).slice(
          0,
          180,
        ),
        url: `/courses/${target.courseId}/chat?c=${encodeURIComponent(event.channel_id!)}`,
        tag: event.channel_id,
      };
    },
  );
  return NextResponse.json({ ok: true });
}
