import "server-only";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase";

// Phone/browser notifications (Web Push). The signing keys live in Supabase
// Vault and are read by the server only.

let keys: { publicKey: string; privateKey: string } | null = null;

async function vapid() {
  if (keys) return keys;
  const db = supabaseAdmin();
  const [pub, priv] = await Promise.all([
    db.rpc("app_secret", { p_name: "vapid_public" }),
    db.rpc("app_secret", { p_name: "vapid_private" }),
  ]);
  if (!pub.data || !priv.data) throw new Error("Notification keys are missing");
  keys = { publicKey: pub.data as string, privateKey: priv.data as string };
  webpush.setVapidDetails(
    "https://spectre-golf.vercel.app",
    keys.publicKey,
    keys.privateKey,
  );
  return keys;
}

export async function pushPublicKey(): Promise<string> {
  return (await vapid()).publicKey;
}

export type PushSub = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export function isPushSub(x: unknown): x is PushSub {
  const s = x as PushSub;
  return (
    !!s &&
    typeof s.endpoint === "string" &&
    s.endpoint.startsWith("https://") &&
    s.endpoint.length < 1000 &&
    typeof s.keys?.p256dh === "string" &&
    typeof s.keys?.auth === "string"
  );
}

export async function savePushSub(
  personId: string,
  sub: PushSub,
  userAgent: string | null,
) {
  const { error } = await supabaseAdmin()
    .from("push_subscriptions")
    .upsert(
      {
        person_id: personId,
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        user_agent: userAgent?.slice(0, 300) ?? null,
      },
      { onConflict: "endpoint" },
    );
  if (error) throw new Error(error.message);
}

export async function removePushSub(personId: string, endpoint: string) {
  await supabaseAdmin()
    .from("push_subscriptions")
    .delete()
    .eq("person_id", personId)
    .eq("endpoint", endpoint);
}

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
};

// Sends one notification to every device of each person. Devices the push
// service says are gone are removed.
export async function sendPush(
  personIds: string[],
  payload: PushPayload | ((personId: string) => PushPayload),
) {
  if (!personIds.length) return;
  await vapid();
  const db = supabaseAdmin();
  const { data } = await db
    .from("push_subscriptions")
    .select("id, person_id, endpoint, p256dh, auth")
    .in("person_id", personIds);
  const gone: string[] = [];
  await Promise.all(
    (data ?? []).map(async (s) => {
      const p = typeof payload === "function" ? payload(s.person_id) : payload;
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(p),
          { TTL: 60 * 60, urgency: "high" },
        );
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.id);
        else console.error("Push failed", code, (e as Error).message);
      }
    }),
  );
  if (gone.length) await db.from("push_subscriptions").delete().in("id", gone);
}
