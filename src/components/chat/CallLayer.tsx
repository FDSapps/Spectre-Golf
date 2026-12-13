"use client";

import { useEffect, useRef, useState } from "react";
import {
  CallingState,
  ParticipantsAudio,
  StreamCall,
  StreamVideo,
  StreamVideoClient,
  useCalls,
  useCallStateHooks,
  type Call,
} from "@stream-io/video-react-sdk";
import type { ChatText } from "@/lib/chat-i18n";

// Audio calls inside Crew Chat (Stream Video). Calls ring only people who
// have Spectre open; ringing a locked phone needs the store apps.

export function useVideoClient(
  apiKey: string,
  me: { id: string; name: string },
  tokenProvider: () => Promise<string>,
): StreamVideoClient | null {
  const [client, setClient] = useState<StreamVideoClient | null>(null);
  useEffect(() => {
    const c = new StreamVideoClient({
      apiKey,
      user: { id: me.id, name: me.name },
      tokenProvider,
    });
    setClient(c);
    return () => {
      c.disconnectUser().catch(() => {});
      setClient(null);
    };
  }, [apiKey, me.id, me.name, tokenProvider]);
  return client;
}

// Joins a call with the microphone on and the camera off.
export async function joinAudio(call: Call) {
  await call.camera.disable().catch(() => {});
  await call.join();
}

export function CallLayer({
  client,
  t,
}: {
  client: StreamVideoClient;
  t: ChatText;
}) {
  return (
    <StreamVideo client={client}>
      <Calls t={t} />
    </StreamVideo>
  );
}

function Calls({ t }: { t: ChatText }) {
  const calls = useCalls();
  if (!calls.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3">
      {calls.map((c) => (
        <StreamCall key={c.cid} call={c}>
          <CallCard call={c} t={t} />
        </StreamCall>
      ))}
    </div>
  );
}

const LIVE = [
  CallingState.JOINING,
  CallingState.JOINED,
  CallingState.RECONNECTING,
  CallingState.MIGRATING,
];

function CallCard({ call, t }: { call: Call; t: ChatText }) {
  const {
    useCallCallingState,
    useCallCreatedBy,
    useRemoteParticipants,
    useMicrophoneState,
    useCallMembers,
    useCallSession,
    useCallStartedAt,
  } = useCallStateHooks();
  const state = useCallCallingState();
  const createdBy = useCallCreatedBy();
  const remote = useRemoteParticipants();
  const members = useCallMembers();
  const session = useCallSession();
  const startedAt = useCallStartedAt();
  const { microphone, isMute } = useMicrophoneState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hadOthers = useRef(false);
  const [, tick] = useState(0);

  const ringing = state === CallingState.RINGING && !call.isCreatedByMe;
  const live = LIVE.includes(state);

  // Buzz the phone while it rings (where the browser allows it).
  useEffect(() => {
    if (!ringing) return;
    const buzz = () => navigator.vibrate?.([400, 200, 400]);
    buzz();
    const id = setInterval(buzz, 2500);
    return () => {
      clearInterval(id);
      navigator.vibrate?.(0);
    };
  }, [ringing]);

  // A running clock while on the call.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [live]);

  // Leave by ourselves when everyone else has gone or turned the call down.
  useEffect(() => {
    if (!live) return;
    if (remote.length) hadOthers.current = true;
    const others = members.filter((m) => m.user_id !== createdBy?.id).length;
    const rejected = Object.keys(session?.rejected_by ?? {}).length;
    const allDeclined =
      call.isCreatedByMe && others > 0 && rejected >= others && !remote.length;
    const alone = hadOthers.current && !remote.length;
    if (allDeclined || alone) call.leave().catch(() => {});
  }, [live, remote.length, members, session, createdBy, call]);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      setError(t.callFailed);
    } finally {
      setBusy(false);
    }
  };

  if (!ringing && !live) return null;

  const others = remote.map((p) => p.name || "?").join(", ");
  const seconds = startedAt
    ? Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000))
    : 0;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div
      role={ringing ? "alertdialog" : "status"}
      aria-label={
        ringing ? `${createdBy?.name ?? ""} ${t.isCalling}` : t.onCall
      }
      className="pointer-events-auto flex w-full max-w-[460px] items-center gap-3 rounded-2xl bg-[#0f1f3a] px-4 py-3 text-white shadow-xl"
    >
      <span
        aria-hidden
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${ringing ? "animate-pulse bg-[#22a06b]" : "bg-white/15"}`}
      >
        <PhoneIcon />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">
          {ringing ? (createdBy?.name ?? "") : others || t.calling}
        </div>
        <div className="truncate text-xs text-white/70">
          {error ??
            (ringing
              ? t.isCalling
              : remote.length
                ? `${t.onCall} · ${clock}`
                : t.waiting)}
        </div>
      </div>
      {ringing ? (
        <>
          <button
            disabled={busy}
            onClick={() =>
              act(() => call.leave({ reject: true, reason: "decline" }))
            }
            className="min-h-10 rounded-full bg-[#d64545] px-4 text-sm font-semibold"
          >
            {t.decline}
          </button>
          <button
            disabled={busy}
            onClick={() => act(() => joinAudio(call))}
            className="min-h-10 rounded-full bg-[#22a06b] px-4 text-sm font-semibold"
          >
            {t.answer}
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => act(() => microphone.toggle())}
            aria-pressed={isMute}
            className="min-h-10 rounded-full bg-white/15 px-3 text-sm"
          >
            {isMute ? t.unmute : t.mute}
          </button>
          <button
            disabled={busy}
            onClick={() =>
              act(() =>
                call.isCreatedByMe && !remote.length
                  ? call.endCall()
                  : call.leave(),
              )
            }
            className="min-h-10 rounded-full bg-[#d64545] px-4 text-sm font-semibold"
          >
            {t.hangUp}
          </button>
          <ParticipantsAudio participants={remote} />
        </>
      )}
    </div>
  );
}

export function PhoneIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" />
    </svg>
  );
}
