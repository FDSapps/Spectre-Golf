-- Phone/browser notifications for Crew Chat (Web Push).
-- One row per device that turned notifications on. Only the server
-- (service role) reads or writes it.
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_person on public.push_subscriptions(person_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Server-only secrets kept in Supabase Vault (e.g. the Web Push signing key).
create or replace function public.app_secret(p_name text)
returns text
language sql
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'app:' || p_name limit 1;
$$;
revoke all on function public.app_secret(text) from public, anon, authenticated;
grant execute on function public.app_secret(text) to service_role;
