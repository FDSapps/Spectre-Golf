-- Integrations: the ways Spectre gets a course's data, besides uploads.
--   api            a partner's API, with a key Spectre was given
--   account        a login to a third-party system; Spectre runs a routine
--                  that signs in and collects the course's data
--   shared_folder  documents shared with Spectre (Google Drive, Dropbox)
-- Secrets (API keys, passwords) are kept encrypted in Supabase Vault. Only
-- the server (service role) can write or read them; the app never shows a
-- saved secret again.

create table course_integrations (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  kind          text not null check (kind in ('api', 'account', 'shared_folder')),
  provider      text not null check (length(trim(provider)) between 1 and 80),
  source        text not null check (source in ('turflogic', 'weather', 'lab', 'drive', 'pdf', 'other')),
  config        jsonb not null default '{}'::jsonb,  -- non-secret settings: URLs, user names, folder links
  secret_id     uuid,                                -- vault.secrets id, when there is a secret
  schedule      text not null default 'daily' check (schedule in ('hourly', 'daily', 'weekly', 'manual')),
  status        text not null default 'waiting' check (status in ('waiting', 'active', 'paused', 'error')),
  last_run_at   timestamptz,
  last_error    text,
  note          text,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index course_integrations_course_idx on course_integrations(course_id, created_at);

alter table course_integrations enable row level security;

-- Anyone who can see reports at the course can see its integrations (never
-- the secrets, which live in the vault). Changes go through the server after
-- a permission check.
create policy course_integrations_read on course_integrations
  for select using (has_course_permission(course_id, 'view_reports'));

-- Server-only helpers for the vault.
create function integration_save_secret(p_integration uuid, p_secret text)
returns void
language plpgsql security definer set search_path = public, vault as $$
declare
  v_id uuid;
begin
  select secret_id into v_id from course_integrations where id = p_integration;
  if v_id is null then
    v_id := vault.create_secret(p_secret, 'integration-' || p_integration::text, 'Spectre course integration secret');
    update course_integrations set secret_id = v_id, updated_at = now() where id = p_integration;
  else
    perform vault.update_secret(v_id, p_secret);
    update course_integrations set updated_at = now() where id = p_integration;
  end if;
end;
$$;

create function integration_delete(p_integration uuid)
returns void
language plpgsql security definer set search_path = public, vault as $$
declare
  v_id uuid;
begin
  select secret_id into v_id from course_integrations where id = p_integration;
  delete from course_integrations where id = p_integration;
  if v_id is not null then
    delete from vault.secrets where id = v_id;
  end if;
end;
$$;

revoke all on function integration_save_secret(uuid, text) from public, anon, authenticated;
revoke all on function integration_delete(uuid) from public, anon, authenticated;
grant execute on function integration_save_secret(uuid, text) to service_role;
grant execute on function integration_delete(uuid) to service_role;
