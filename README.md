# Spectre

Golf course intelligence platform. Built one piece at a time:

1. Users, roles and sign-in (in progress) — see [docs/users-and-access.md](docs/users-and-access.md)
2. Crew Chat on Stream
3. Data sources and connections

## Stack

- Next.js (TypeScript) web app
- Clerk: one-time-code sign-in (phone and email)
- Supabase: Postgres database, permissions, file storage
- Stream for Crew Chat

## Local development

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill in the values. Never commit secrets.

## Database tests

The access rules are tested on plain Postgres with a stub of Supabase's auth schema:

```bash
createdb sgtest
psql -d sgtest -v ON_ERROR_STOP=1 \
  -f supabase/tests/stub_auth.sql \
  -f supabase/migrations/20261213000000_users_and_access.sql \
  -f supabase/tests/access_test.sql
```
