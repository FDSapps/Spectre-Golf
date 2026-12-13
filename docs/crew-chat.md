# Crew Chat

Agreed with Michael on 2026-12-13. Chat runs on Stream; Spectre stays the source of truth for who is at a course and what they may do.

## How it works

- **All crew:** every course has one channel that everyone in chat joins automatically.
- **Team channels:** anyone with **Manage chat channels** (superintendents and assistants by default) creates them, names them and picks who is in them. Everyone with **See crew chat** is always in every team channel.
- **Private messages:** anyone in chat can message anyone else in chat at the same course, one to one. Managers can't read them.
- **Who is in chat:** everyone at the course except owners/GMs who haven't been given **See crew chat**. Deactivated people are removed from the course's channels, including their private messages, straight away; anyone with that conversation open goes back to the list. If they are reactivated they rejoin All crew and their private messages, and a manager adds them back to team channels.
- **Translation:** Stream translates each message into the reader's preferred language (set when they were added). Each translated message has a "View original" link. Stream's automatic translation only covers the most common language once a channel mixes three or more (say English, Spanish and Thai), so each reader's screen asks Spectre's server to fill in their language for any message that lacks it (`translateForReader` in `src/lib/stream.ts`). A translation is stored on the message, so each language is done once.
- **Phone first:** photos, files and voice messages are supported. Replies in side threads are off; people quote a message to reply to it.

## Where the rules live

- `src/lib/chat-rules.ts`: who is in chat, who manages channels, who may message whom.
- `src/lib/stream.ts`: copies people and channel membership onto Stream. It runs when someone opens chat (at most once a minute per course) and right after someone is added, deactivated or given a permission.
- `src/app/courses/[courseId]/chat/actions.ts`: creating, editing and deleting team channels and starting private messages, each checked against the rules above on the server.

## Setting it up

1. Add `NEXT_PUBLIC_STREAM_API_KEY` and `STREAM_API_SECRET` (Stream dashboard, app overview) to Vercel (Production and Preview) and to the cloud environment. Allow `chat.stream-io-api.com` in the cloud environment's network settings.
2. The first time anyone opens chat, Spectre turns on automatic translation for the Stream app and creates the course's All crew channel.
3. Spectre also locks down Stream's `messaging` channel type the first time chat opens: ordinary users can't create channels, and whoever a channel was created by can't add people, rename it or delete it from their phone. Spectre's server does all of that, checked against the rules above. (Tested 2026-12-13: crew can't read, join or create team channels; managers can't read or join private messages.)

## Later

- WhatsApp bridge and store apps (after the GCSAA show).
- Voice time logs from crew voice messages; Stream can also transcribe voice messages.
- Thai text for Stream's own buttons (messages are already translated into Thai).
