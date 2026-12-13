"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Channel as StreamChannel, StreamChat } from "stream-chat";
import {
  Channel,
  Chat,
  MessageComposer,
  MessageList,
  Streami18n,
  useCreateChatClient,
  WithComponents,
} from "stream-chat-react";
import { AttachLabels, CrewAttachmentSelector } from "./CrewAttachmentSelector";
import { CallLayer, joinAudio, PhoneIcon, useVideoClient } from "./CallLayer";
import { PushToggle } from "./PushToggle";
import "stream-chat-react/css/index.css";
import "./crew-chat.css";
import { chatText, type ChatText } from "@/lib/chat-i18n";
import { allCrewChannelId, type ChannelKind } from "@/lib/chat-rules";
import { ROLE_LABELS, type CourseRole } from "@/lib/access";
import {
  chatTokenAction,
  createTeamChannelAction,
  deleteTeamChannelAction,
  translateForMeAction,
  openDirectChannelAction,
  startCallAction,
  updateTeamChannelAction,
} from "@/app/courses/[courseId]/chat/actions";

type Person = {
  personId: string;
  fullName: string;
  role: CourseRole;
  always: boolean;
};
type Me = { id: string; name: string; language: string };

type Row = {
  id: string;
  kind: ChannelKind;
  name: string;
  memberIds: string[];
  preview: string;
  at: number | null;
  unread: number;
};

type Props = {
  apiKey: string;
  courseId: string;
  courseName: string;
  // Link back to the course page, for people who can open it (not crew).
  courseHref?: string;
  me: Me;
  canManage: boolean;
  people: Person[];
  // Everyone who has been at the course, including people who left.
  names: Record<string, string>;
};

export function CrewChat({
  apiKey,
  courseId,
  courseName,
  courseHref,
  me,
  canManage,
  people,
  names,
}: Props) {
  const t = chatText(me.language);
  const tokenProvider = useCallback(
    () => chatTokenAction(courseId),
    [courseId],
  );
  const userData = useMemo(
    () => ({ id: me.id, name: me.name, language: me.language }),
    [me],
  );
  const client = useCreateChatClient({
    apiKey,
    tokenOrProvider: tokenProvider,
    userData,
  });
  const video = useVideoClient(apiKey, userData, tokenProvider);
  const [calling, setCalling] = useState(false);
  const startCall = async (channelId: string) => {
    if (!video || calling) return;
    setCalling(true);
    try {
      const id = await startCallAction(courseId, channelId);
      await joinAudio(video.call("audio_call", id));
    } catch (e) {
      console.error(e);
      setError(t.callFailed);
    } finally {
      setCalling(false);
    }
  };
  const i18n = useMemo(
    () => new Streami18n({ language: me.language === "es" ? "es" : "en" }),
    [me.language],
  );

  const [rows, setRows] = useState<Row[] | null>(null);
  const [active, setActive] = useState<StreamChannel | null>(null);
  const [activeRow, setActiveRow] = useState<Row | null>(null);
  const [sheet, setSheet] = useState<
    null | "newChannel" | "newMessage" | "edit"
  >(null);
  const [error, setError] = useState<string | null>(null);

  const peopleById = useMemo(
    () => new Map(people.map((p) => [p.personId, p])),
    [people],
  );

  // Fill in my language where Stream's automatic translation skipped it
  // (it only covers one language when a channel mixes three or more).
  const asked = useRef(new Set<string>());
  const translateMissing = useCallback(
    (channelId: string, msgs: object[] | null) => {
      if (msgs === null) {
        const key = `channel:${channelId}`;
        if (asked.current.has(key)) return;
        asked.current.add(key);
        translateForMeAction(courseId, channelId).catch((e) =>
          console.error(e),
        );
        return;
      }
      const ids = msgs.flatMap((m) => {
        const msg = m as MsgLike & { id?: string };
        if (!msg.id || asked.current.has(msg.id) || !needsTranslation(msg, me))
          return [];
        asked.current.add(msg.id);
        return [msg.id];
      });
      if (ids.length)
        translateForMeAction(courseId, channelId, ids).catch((e) =>
          console.error(e),
        );
    },
    [courseId, me],
  );

  const load = useCallback(async () => {
    if (!client) return;
    try {
      const res = await client.queryChannels({
        // course_id is a custom field Spectre sets on every channel.
        filter_conditions: {
          type: "messaging",
          members: { $in: [me.id] },
          course_id: courseId,
        } as never,
        sort: [{ field: "last_message_at", direction: -1 }],
        limit: 30,
        message_limit: 1,
        member_limit: 100,
        state: true,
        watch: true,
      });
      setRows(
        res.channels.flatMap((c) => {
          if (!c.channel) return [];
          const custom = flatCustom(c.channel);
          if (custom.course_id !== courseId) return [];
          const kind = (custom.kind as ChannelKind) ?? "team";
          const memberIds = (c.members ?? []).flatMap((m) =>
            m.user_id ? [m.user_id] : [],
          );
          const pair = Array.isArray(custom.pair)
            ? (custom.pair as string[])
            : [];
          const other =
            memberIds.find((id) => id !== me.id && id !== "spectre") ??
            pair.find((id) => id !== me.id);
          const left = !!other && !peopleById.has(other);
          const otherName =
            ((other && (peopleById.get(other)?.fullName || names[other])) ||
              c.members?.find((m) => m.user_id === other)?.user?.name ||
              t.someone) + (left ? ` (${t.noLongerHere})` : "");
          const last = c.messages?.[c.messages.length - 1];
          if (last) translateMissing(c.channel.id, [last]);
          return [
            {
              id: c.channel.id,
              kind,
              name:
                kind === "all"
                  ? t.allCrew
                  : kind === "dm"
                    ? otherName
                    : String(custom.name ?? ""),
              memberIds: memberIds.filter((id) => id !== "spectre"),
              preview: last ? previewOf(last, me, t) : "",
              at: toMs(c.channel.last_message_at),
              unread:
                c.read?.find((r) => r.user?.id === me.id)?.unread_messages ?? 0,
            },
          ];
        }),
      );
    } catch (e) {
      console.error(e);
      setError(t.error);
    }
  }, [client, courseId, me, peopleById, names, t, translateMissing]);

  const activeId = useRef<string | null>(null);
  const leave = useCallback(() => {
    activeId.current = null;
    setSheet(null);
    setActive(null);
    setActiveRow(null);
    if ((history.state as { crewChat?: string } | null)?.crewChat)
      history.replaceState(null, "");
  }, []);

  // Refresh the list when something changes on any of my channels.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!client) return;
    load();
    const sub = client.on((event) => {
      const type = (event as { type?: string }).type ?? "";
      const ev = event as { channel_id?: string; message?: object };
      // The open conversation was deleted, or I was taken out of it: go back
      // to the list before Stream's view tries to use the ended channel.
      if (
        (type === "channel.deleted" ||
          type === "notification.channel_deleted" ||
          type === "notification.removed_from_channel") &&
        ev.channel_id &&
        ev.channel_id === activeId.current
      ) {
        leave();
      }
      if (type === "message.new" && ev.channel_id && ev.message)
        translateMissing(ev.channel_id, [ev.message]);
      if (
        type.startsWith("message.") ||
        type.startsWith("notification.") ||
        type.startsWith("channel.") ||
        type.startsWith("member.")
      ) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(load, 400);
      }
    });
    return () => sub.unsubscribe();
  }, [client, load, translateMissing, leave]);

  const open = useCallback(
    (row: Row, push = true) => {
      if (!client) return;
      const ch = client.channel("messaging", row.id);
      const entering = !activeId.current;
      setActive(null);
      setActiveRow(row);
      activeId.current = row.id;
      if (push && entering) history.pushState({ crewChat: row.id }, "");
      // Stream's channel view expects the channel to be loaded first.
      translateMissing(row.id, null);
      ch.watch()
        .then(() => setActive(ch))
        .catch((e) => {
          console.error(e);
          setError(t.error);
          setActiveRow(null);
        });
    },
    [client, t, translateMissing],
  );
  const close = useCallback(() => {
    activeId.current = null;
    setActive(null);
    setActiveRow(null);
    load();
  }, [load]);

  // Opening a notification lands on ?c=<chat>: open that chat once loaded.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current || !rows) return;
    const want = new URLSearchParams(window.location.search).get("c");
    if (!want) return;
    deepLinked.current = true;
    const row = rows.find((r) => r.id === want);
    history.replaceState(history.state, "", window.location.pathname);
    if (row) open(row);
  }, [rows, open]);

  // The phone's back gesture leaves a conversation instead of the page.
  useEffect(() => {
    const onPop = () => close();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [close]);

  const openById = useCallback(
    (id: string, kind: ChannelKind, name: string, memberIds: string[]) => {
      open({ id, kind, name, memberIds, preview: "", at: null, unread: 0 });
    },
    [open],
  );

  const sheets = (
    <>
      {sheet === "newChannel" && (
        <ChannelSheet
          t={t}
          title={t.newChannel}
          people={people}
          me={me}
          initialName=""
          initialMembers={[]}
          submitLabel={t.create}
          onCancel={() => setSheet(null)}
          onSubmit={async (name, ids) => {
            const id = await createTeamChannelAction(courseId, name, ids);
            setSheet(null);
            openById(id, "team", name, [me.id, ...ids]);
          }}
        />
      )}
      {sheet === "newMessage" && (
        <PersonSheet
          t={t}
          people={people.filter((p) => p.personId !== me.id)}
          onCancel={() => setSheet(null)}
          onPick={async (p) => {
            const id = await openDirectChannelAction(courseId, p.personId);
            setSheet(null);
            openById(id, "dm", p.fullName, [me.id, p.personId]);
          }}
        />
      )}
      {sheet === "edit" && activeRow && (
        <ChannelSheet
          t={t}
          title={t.edit}
          people={people}
          me={me}
          initialName={activeRow.name}
          initialMembers={activeRow.memberIds}
          submitLabel={t.save}
          onCancel={() => setSheet(null)}
          onSubmit={async (name, ids) => {
            await updateTeamChannelAction(courseId, activeRow.id, name, ids);
            setActiveRow({ ...activeRow, name, memberIds: ids });
            setSheet(null);
          }}
          onDelete={async () => {
            if (!confirm(t.confirmDelete)) return;
            const id = activeRow.id;
            // Leave the conversation first: Stream ends the channel the
            // moment it is deleted.
            leave();
            await deleteTeamChannelAction(courseId, id);
            load();
          }}
        />
      )}
    </>
  );

  // Cards on the left (one per channel or private conversation); the chosen
  // one's live thread on the right. On phones the thread takes the screen.
  const list = (
    <section
      aria-label={t.title}
      className={`${activeRow ? "hidden md:flex" : "flex"} min-h-0 w-full shrink-0 flex-col overflow-y-auto border-[var(--hair)] md:w-[360px] md:border-r lg:w-[400px]`}
    >
      <header className="px-4 pt-5">
        {courseHref && (
          <Link
            href={courseHref}
            className="mb-1 inline-flex items-center gap-1 text-[13px] text-[var(--accent)] hover:underline"
          >
            <span aria-hidden="true">←</span> {courseName}
          </Link>
        )}
        <h1 className="text-[22px] font-bold">{t.title}</h1>
        {!courseHref && (
          <div className="text-sm text-[var(--ink-3)]">{courseName}</div>
        )}
      </header>
      {error && (
        <p className="mx-4 mt-3 rounded-lg bg-[var(--bad-wash)] px-3 py-2 text-sm text-[var(--bad)]">
          {error}
        </p>
      )}
      <ChannelCards
        t={t}
        rows={client ? rows : null}
        allCrewId={allCrewChannelId(courseId)}
        activeId={activeRow?.id ?? null}
        onOpen={(r) => open(r)}
      />
      <div className="sticky bottom-0 mt-auto flex flex-col gap-3 border-t border-[var(--hair)] bg-[var(--ground)] px-4 py-3">
        <PushToggle courseId={courseId} t={t} />
        <div className="flex gap-2">
          {canManage && (
            <button
              onClick={() => setSheet("newChannel")}
              disabled={!client}
              className="btn flex-1"
            >
              + {t.newChannel}
            </button>
          )}
          <button
            onClick={() => setSheet("newMessage")}
            disabled={!client}
            className="btn-pri flex-1"
          >
            {t.newMessage}
          </button>
        </div>
      </div>
    </section>
  );

  const thread =
    client && active && activeRow ? (
      <div className="crew-chat flex h-full min-h-0 flex-col">
        <AttachLabels.Provider value={{ photoVideo: t.photoVideo }}>
          <WithComponents
            overrides={{ AttachmentSelector: CrewAttachmentSelector }}
          >
            <Channel channel={active}>
              <div className="flex h-full min-h-0 flex-col">
                <header className="flex items-center gap-3 border-b border-[var(--hair)] bg-[var(--panel)] px-3 py-2">
                  <button
                    onClick={() => history.back()}
                    className="min-h-11 min-w-11 text-2xl text-[var(--accent)] md:hidden"
                    aria-label={t.back}
                  >
                    ‹
                  </button>
                  <div className="min-w-0 flex-1 md:pl-2">
                    <div className="truncate font-semibold">
                      {activeRow.name}
                    </div>
                    <div className="truncate text-xs text-[var(--ink-3)]">
                      {activeRow.kind === "all"
                        ? t.allCrewSub
                        : activeRow.kind === "team"
                          ? `${activeRow.memberIds.length} ${t.members}`
                          : courseName}
                    </div>
                  </div>
                  {video && activeRow.kind !== "all" && (
                    <button
                      onClick={() => startCall(activeRow.id)}
                      disabled={calling}
                      aria-label={t.call}
                      title={t.call}
                      className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[var(--accent)] hover:bg-[var(--soft)] disabled:opacity-50"
                    >
                      <PhoneIcon size={20} />
                    </button>
                  )}
                  {canManage && activeRow.kind === "team" && (
                    <button
                      onClick={() => setSheet("edit")}
                      className="min-h-11 rounded-lg px-3 text-sm text-[var(--accent)]"
                    >
                      {t.edit}
                    </button>
                  )}
                </header>
                <MessageList />
                <MessageComposer audioRecordingEnabled />
              </div>
            </Channel>
          </WithComponents>
        </AttachLabels.Provider>
      </div>
    ) : (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-[var(--ink-3)]">
        {activeRow ? (
          <>
            <div className="font-semibold text-[var(--ink)]">
              {activeRow.name}
            </div>
            <div>{t.connecting}</div>
          </>
        ) : (
          <div>{client ? t.pickChannel : (error ?? t.connecting)}</div>
        )}
      </div>
    );

  const layout = (
    <div className="flex h-full min-h-0 text-[var(--ink)]">
      {list}
      <section
        className={`${activeRow ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-1 flex-col bg-[var(--panel)]`}
      >
        {thread}
      </section>
      {sheets}
      {video && <CallLayer client={video} t={t} />}
    </div>
  );

  if (!client) return layout;
  return (
    <Chat
      client={client as unknown as StreamChat}
      i18nInstance={i18n}
      theme="str-chat__theme-light"
    >
      {layout}
    </Chat>
  );
}

function ChannelCards({
  t,
  rows,
  allCrewId,
  activeId,
  onOpen,
}: {
  t: ChatText;
  rows: Row[] | null;
  allCrewId: string;
  activeId: string | null;
  onOpen: (r: Row) => void;
}) {
  if (!rows)
    return <p className="px-4 py-8 text-[var(--ink-3)]">{t.connecting}</p>;
  // "All crew" first, then team channels, then private messages, newest first.
  const all = rows.filter((r) => r.id === allCrewId);
  const teams = rows.filter((r) => r.kind === "team");
  const dms = rows.filter((r) => r.kind === "dm");
  return (
    <div className="flex flex-1 flex-col gap-4 px-4 py-4">
      <CardGroup label={t.channels}>
        {[...all, ...teams].map((r) => (
          <ChannelCard
            key={r.id}
            r={r}
            t={t}
            icon="#"
            active={r.id === activeId}
            onOpen={onOpen}
          />
        ))}
      </CardGroup>
      {dms.length > 0 && (
        <CardGroup label={t.messages}>
          {dms.map((r) => (
            <ChannelCard
              key={r.id}
              r={r}
              t={t}
              icon={initials(r.name)}
              active={r.id === activeId}
              onOpen={onOpen}
            />
          ))}
        </CardGroup>
      )}
    </div>
  );
}

function CardGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <span className="lbl">{label}</span>
      <ul className="flex flex-col gap-2">{children}</ul>
    </section>
  );
}

function ChannelCard({
  r,
  t,
  icon,
  active,
  onOpen,
}: {
  r: Row;
  t: ChatText;
  icon: string;
  active: boolean;
  onOpen: (r: Row) => void;
}) {
  const kind =
    r.kind === "all" ? t.allCrewSub : r.kind === "team" ? t.team : t.private;
  return (
    <li>
      <button
        onClick={() => onOpen(r)}
        aria-pressed={active}
        className="sec-card w-full !gap-2"
      >
        <span className="flex w-full items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-wash)] text-sm font-semibold text-[var(--accent)]">
            {icon}
          </span>
          <span className="flex min-w-0 flex-1 flex-col text-left">
            <span
              className={`truncate text-sm ${r.unread ? "font-bold" : "font-semibold"}`}
            >
              {r.name}
            </span>
            <span className="truncate text-xs text-[var(--ink-3)]">
              {kind}
              {r.kind === "team" && ` · ${r.memberIds.length} ${t.members}`}
            </span>
          </span>
          {r.unread > 0 ? (
            <span className="pill p-acc">
              <i />
              {r.unread}
            </span>
          ) : (
            <span className="shrink-0 text-xs text-[var(--ink-3)]">
              {r.at ? shortTime(r.at) : ""}
            </span>
          )}
        </span>
        <span
          className={`w-full truncate text-left text-sm ${r.unread ? "text-[var(--ink)]" : "text-[var(--ink-2)]"}`}
        >
          {r.preview || t.noMessages}
        </span>
      </button>
    </li>
  );
}

function Sheet({
  title,
  onCancel,
  t,
  children,
}: {
  title: string;
  onCancel: () => void;
  t: ChatText;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--navy)] text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <button onClick={onCancel} className="min-h-11 text-sky-300">
          {t.cancel}
        </button>
        <h2 className="flex-1 text-center font-semibold">{title}</h2>
        <span className="w-14" />
      </header>
      <div className="flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}

function ChannelSheet({
  t,
  title,
  people,
  me,
  initialName,
  initialMembers,
  submitLabel,
  onCancel,
  onSubmit,
  onDelete,
}: {
  t: ChatText;
  title: string;
  people: Person[];
  me: Me;
  initialName: string;
  initialMembers: string[];
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (name: string, ids: string[]) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [picked, setPicked] = useState(new Set(initialMembers));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      setErr(t.error);
      setBusy(false);
    }
  };
  // Superintendents and assistants are added to every team channel anyway.
  const choosable = people.filter((p) => p.personId !== me.id);
  return (
    <Sheet title={title} onCancel={onCancel} t={t}>
      <div className="px-5 py-4">
        <label className="block text-sm text-slate-300">
          {t.channelName}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.channelNameHint}
            maxLength={60}
            className="mt-1 block min-h-12 w-full rounded-xl bg-white px-4 text-base text-slate-900"
          />
        </label>
        <h3 className="mt-6 text-sm text-slate-300">{t.pickPeople}</h3>
        <p className="text-xs text-slate-400">{t.alwaysIn}</p>
        <ul className="mt-2">
          {choosable.map((p) => {
            const always = p.always;
            const on = always || picked.has(p.personId);
            return (
              <li key={p.personId}>
                <label className="flex min-h-12 items-center gap-3 border-b border-white/5 py-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-sky-400"
                    checked={on}
                    disabled={always}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(p.personId);
                      else next.delete(p.personId);
                      setPicked(next);
                    }}
                  />
                  <span className="flex-1">{p.fullName}</span>
                  <span className="text-xs text-slate-400">
                    {ROLE_LABELS[p.role]}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {err && (
          <p className="mt-4 rounded-lg bg-red-500/20 px-3 py-2 text-sm">
            {err}
          </p>
        )}
        <button
          disabled={busy || !name.trim()}
          onClick={() => run(() => onSubmit(name.trim(), [...picked]))}
          className="mt-6 min-h-12 w-full rounded-xl bg-[var(--sky)] font-semibold text-[var(--navy-deep)] disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onDelete && (
          <button
            disabled={busy}
            onClick={() => run(onDelete)}
            className="mt-3 min-h-12 w-full rounded-xl border border-red-400/50 text-red-300"
          >
            {t.deleteChannel}
          </button>
        )}
      </div>
    </Sheet>
  );
}

function PersonSheet({
  t,
  people,
  onCancel,
  onPick,
}: {
  t: ChatText;
  people: Person[];
  onCancel: () => void;
  onPick: (p: Person) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Sheet title={t.newMessage} onCancel={onCancel} t={t}>
      <p className="px-5 pt-4 text-sm text-slate-300">{t.messageWho}</p>
      {err && (
        <p className="mx-5 mt-3 rounded-lg bg-red-500/20 px-3 py-2 text-sm">
          {err}
        </p>
      )}
      {people.length === 0 && (
        <p className="px-5 py-6 text-slate-400">{t.nobodyElse}</p>
      )}
      <ul className="mt-2">
        {people.map((p) => (
          <li key={p.personId}>
            <button
              disabled={!!busy}
              onClick={async () => {
                setBusy(p.personId);
                setErr(null);
                try {
                  await onPick(p);
                } catch (e) {
                  console.error(e);
                  setErr(t.error);
                  setBusy(null);
                }
              }}
              className="flex min-h-14 w-full items-center gap-3 px-5 text-left active:bg-white/5 disabled:opacity-60"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--navy-deep)] text-sm font-semibold text-sky-300">
                {initials(p.fullName)}
              </span>
              <span className="flex-1">{p.fullName}</span>
              <span className="text-xs text-slate-400">
                {ROLE_LABELS[p.role]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

// ---- helpers ---------------------------------------------------------------

function flatCustom(ch: object): Record<string, unknown> {
  const c = ch as Record<string, unknown>;
  return { ...c, ...((c.custom as Record<string, unknown>) ?? {}) };
}

// Stream timestamps may arrive as ISO strings, milliseconds or nanoseconds.
function toMs(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "string") {
    const n = Date.parse(v);
    return Number.isNaN(n) ? null : n;
  }
  if (v instanceof Date) return v.getTime();
  if (typeof v === "number") return v > 1e15 ? Math.floor(v / 1e6) : v;
  return null;
}

function shortTime(ms: number) {
  const d = new Date(ms);
  const now = new Date();
  if (d.toDateString() === now.toDateString())
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

type MsgLike = {
  text?: string;
  i18n?: Record<string, string>;
  attachments?: { type?: string }[];
  user?: { id?: string; name?: string };
};

function needsTranslation(m: MsgLike, me: Me) {
  const lang = m.i18n?.language;
  return (
    !!m.text &&
    m.user?.id !== me.id &&
    !!lang &&
    lang !== me.language &&
    !m.i18n?.[`${me.language}_text`]
  );
}

function previewOf(m: object, me: Me, t: ChatText) {
  const msg = m as MsgLike;
  let body = msg.i18n?.[`${me.language}_text`] || msg.text || "";
  if (!body && msg.attachments?.length) {
    const type = msg.attachments[0]?.type;
    body =
      type === "image"
        ? t.photo
        : type === "voiceRecording" || type === "audio"
          ? t.voice
          : t.file;
  }
  const who =
    msg.user?.id === me.id ? t.you : (msg.user?.name ?? "").split(" ")[0];
  return who ? `${who}: ${body}` : body;
}
