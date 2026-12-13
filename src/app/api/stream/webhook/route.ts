import { NextResponse } from "next/server";
import { messagePushTargets, verifyStreamWebhook } from "@/lib/stream";
import { sendPush } from "@/lib/push";

// Stream calls this for every new Crew Chat message (signed with the Stream
// secret). People who aren't in the app right now get a notification.
export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyStreamWebhook(body, req.headers.get("x-signature") ?? ""))
    return NextResponse.json({ error: "bad signature" }, { status: 401 });

  const event = JSON.parse(body) as {
    type?: string;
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
