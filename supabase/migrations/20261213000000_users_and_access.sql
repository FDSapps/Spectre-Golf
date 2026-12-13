-- Spectre users and access
-- Hierarchy: Spectre staff > partners > organizations > courses > people.
-- See docs/users-and-access.md for the rules this schema enforces.
-- Sign-in is handled by Clerk (Supabase third-party auth): the Clerk user id
-- arrives as the JWT 'sub' claim, read here with clerk_user_id().

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type course_role as enum (
  'owner_gm',
  'superintendent',
  'assistant',
  'crew'
);

create type course_permission as enum (
  'add_people',        -- add and deactivate people at the course
  'view_crew_chat',    -- read crew chat channels
  'manage_channels',   -- create channels and manage who is in them
  'view_reports',      -- open course reports and dashboards
  'manage_course'      -- edit course profile, map and settings
);

create type member_status as enum ('invited', 'active', 'deactivated');

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------

create table partners (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

create table organizations (
  id          uuid primary key default gen_random_uuid(),
  partner_id  uuid references partners(id) on delete set null,
  name        text not null,
  created_at  timestamptz not null default now()
);

create table courses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid references organizations(id) on delete set null,
  name             text not null,
  country          text,
  timezone         text not null default 'UTC',
  holes            smallint check (holes > 0),
  created_by       uuid,            -- people.id of the Spectre staff member
  created_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- People
-- A person exists as soon as they are added (invited), before they ever sign
-- in. clerk_user_id is linked on first sign-in by matching phone or email.
-- ---------------------------------------------------------------------------

create table people (
  id                  uuid primary key default gen_random_uuid(),
  clerk_user_id       text unique,
  full_name           text not null,
  phone               text unique,          -- E.164, e.g. +66812345678
  email               citext unique,
  preferred_language  text not null default 'en',  -- BCP 47, drives chat translation
  is_spectre_staff    boolean not null default false,
  created_by          uuid references people(id) on delete set null,
  created_at          timestamptz not null default now(),
  constraint people_contact_required check (phone is not null or email is not null),
  constraint people_phone_e164 check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$')
);

alter table courses
  add constraint courses_created_by_fkey
  foreign key (created_by) references people(id) on delete set null;

create table partner_admins (
  partner_id  uuid not null references partners(id) on delete cascade,
  person_id   uuid not null references people(id) on delete cascade,
  added_by    uuid references people(id) on delete set null,
  added_at    timestamptz not null default now(),
  primary key (partner_id, person_id)
);

-- One row per person per course. A person can belong to several courses.
create table course_members (
  course_id        uuid not null references courses(id) on delete cascade,
  person_id        uuid not null references people(id) on delete cascade,
  role             course_role not null,
  status           member_status not null default 'invited',
  added_by         uuid references people(id) on delete set null,
  added_at         timestamptz not null default now(),
  deactivated_by   uuid references people(id) on delete set null,
  deactivated_at   timestamptz,
  primary key (course_id, person_id)
);

create index course_members_person_idx on course_members(person_id);

-- Extra permissions granted to one person at one course, on top of role defaults.
create table member_permissions (
  course_id   uuid not null,
  person_id   uuid not null,
  permission  course_permission not null,
  granted_by  uuid references people(id) on delete set null,
  granted_at  timestamptz not null default now(),
  primary key (course_id, person_id, permission),
  foreign key (course_id, person_id)
    references course_members(course_id, person_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- Role defaults. Keep in step with src/lib/access.ts.
-- ---------------------------------------------------------------------------

create function role_default_permissions(r course_role)
returns course_permission[]
language sql immutable as $$
  select case r
    when 'superintendent' then array['add_people','view_crew_chat','manage_channels','view_reports','manage_course']::course_permission[]
    when 'assistant'      then array['view_crew_chat','manage_channels','view_reports']::course_permission[]
    when 'owner_gm'       then array['view_reports']::course_permission[]
    when 'crew'           then array[]::course_permission[]
  end
$$;

-- ---------------------------------------------------------------------------
-- Access helpers (security definer so RLS policies can call them safely)
-- ---------------------------------------------------------------------------

create function clerk_user_id()
returns text
language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')
$$;

create function current_person_id()
returns uuid
language sql stable security definer set search_path = public as $$
  select id from people where clerk_user_id = clerk_user_id()
$$;

create function is_spectre_staff()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_spectre_staff from people where clerk_user_id = clerk_user_id()), false)
$$;

create function is_partner_admin_for_course(c uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from courses co
    join organizations o on o.id = co.organization_id
    join partner_admins pa on pa.partner_id = o.partner_id
    where co.id = c and pa.person_id = current_person_id()
  )
$$;

create function has_course_permission(c uuid, p course_permission)
returns boolean
language sql stable security definer set search_path = public as $$
  select is_spectre_staff()
    or exists (
      select 1 from course_members m
      where m.course_id = c
        and m.person_id = current_person_id()
        and m.status <> 'deactivated'
        and (
          p = any(role_default_permissions(m.role))
          or exists (
            select 1 from member_permissions mp
            where mp.course_id = m.course_id
              and mp.person_id = m.person_id
              and mp.permission = p
          )
        )
    )
$$;

create function is_course_member(c uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from course_members
    where course_id = c and person_id = current_person_id() and status <> 'deactivated'
  )
$$;

-- ---------------------------------------------------------------------------
-- Link a Clerk sign-in to the person record created when they were added.
-- Called by the server (service role) on first sign-in, with the verified
-- phone and email from Clerk. Returns the person id, or null if nobody with
-- that phone or email has been added to Spectre.
-- ---------------------------------------------------------------------------

create function link_clerk_user(p_clerk_user_id text, p_phone text, p_email text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  pid uuid;
begin
  select id into pid from people where clerk_user_id = p_clerk_user_id;
  if pid is null then
    select id into pid
      from people
     where clerk_user_id is null
       and (
         (coalesce(p_phone, '') <> '' and phone = '+' || ltrim(p_phone, '+'))
         or (coalesce(p_email, '') <> '' and email = p_email::citext)
       )
     order by (coalesce(p_phone, '') <> '' and phone = '+' || ltrim(p_phone, '+')) desc
     limit 1;
    if pid is not null then
      update people set clerk_user_id = p_clerk_user_id where id = pid;
    end if;
  end if;

  if pid is not null then
    update course_members set status = 'active'
     where person_id = pid and status = 'invited';
  end if;

  return pid;
end
$$;

-- Server only: Supabase grants new functions to anon and authenticated by default.
revoke execute on function link_clerk_user(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table partners           enable row level security;
alter table organizations      enable row level security;
alter table courses            enable row level security;
alter table people             enable row level security;
alter table partner_admins     enable row level security;
alter table course_members     enable row level security;
alter table member_permissions enable row level security;

-- Partners and organizations: Spectre staff manage; partner admins read their own.
create policy partners_staff_all on partners
  for all using (is_spectre_staff()) with check (is_spectre_staff());
create policy partners_admin_read on partners
  for select using (exists (
    select 1 from partner_admins pa
    where pa.partner_id = partners.id and pa.person_id = current_person_id()));

create policy organizations_staff_all on organizations
  for all using (is_spectre_staff()) with check (is_spectre_staff());
create policy organizations_partner_read on organizations
  for select using (exists (
    select 1 from partner_admins pa
    where pa.partner_id = organizations.partner_id and pa.person_id = current_person_id()));

-- Courses: only Spectre staff create or delete; members and partner admins read;
-- manage_course can edit.
create policy courses_staff_all on courses
  for all using (is_spectre_staff()) with check (is_spectre_staff());
create policy courses_member_read on courses
  for select using (is_course_member(id) or is_partner_admin_for_course(id));
create policy courses_manage_update on courses
  for update using (has_course_permission(id, 'manage_course'))
  with check (has_course_permission(id, 'manage_course'));

-- Course members: visible to everyone at the course. add_people can add and
-- deactivate, but only Spectre staff can make someone a superintendent.
create policy members_read on course_members
  for select using (
    is_spectre_staff() or is_course_member(course_id) or is_partner_admin_for_course(course_id));
create policy members_insert on course_members
  for insert with check (
    is_spectre_staff()
    or (has_course_permission(course_id, 'add_people') and role <> 'superintendent'));
create policy members_update on course_members
  for update using (
    is_spectre_staff()
    or (has_course_permission(course_id, 'add_people') and role <> 'superintendent'))
  with check (
    is_spectre_staff()
    or (has_course_permission(course_id, 'add_people') and role <> 'superintendent'));
create policy members_staff_delete on course_members
  for delete using (is_spectre_staff());

-- Extra permissions: granted by Spectre staff or anyone with add_people at the course.
create policy member_permissions_read on member_permissions
  for select using (is_spectre_staff() or is_course_member(course_id));
create policy member_permissions_write on member_permissions
  for all using (is_spectre_staff() or has_course_permission(course_id, 'add_people'))
  with check (is_spectre_staff() or has_course_permission(course_id, 'add_people'));

-- People: you can read yourself and anyone who shares a course with you.
-- Anyone with add_people at some course can create a person record; the
-- course_members insert policy decides where they can actually be added.
create policy people_read on people
  for select using (
    is_spectre_staff()
    or clerk_user_id = clerk_user_id()
    or exists (
      select 1 from course_members mine
      join course_members theirs on theirs.course_id = mine.course_id
      where mine.person_id = current_person_id() and theirs.person_id = people.id));
create policy people_insert on people
  for insert with check (
    is_spectre_staff()
    or (is_spectre_staff = false and exists (
      select 1 from course_members m
      where m.person_id = current_person_id()
        and has_course_permission(m.course_id, 'add_people'))));
create policy people_update_self on people
  for update using (clerk_user_id = clerk_user_id())
  with check (clerk_user_id = clerk_user_id());
create policy people_staff_update on people
  for update using (is_spectre_staff()) with check (is_spectre_staff());

create policy partner_admins_staff_all on partner_admins
  for all using (is_spectre_staff()) with check (is_spectre_staff());
create policy partner_admins_self_read on partner_admins
  for select using (person_id = current_person_id());

-- Only Spectre staff can grant or remove Spectre staff status, even on their
-- own record (people_update_self would otherwise allow it).
create function guard_spectre_staff_flag()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_spectre_staff is distinct from old.is_spectre_staff
     and clerk_user_id() is not null
     and not is_spectre_staff() then
    raise exception 'only Spectre staff can change Spectre staff status';
  end if;
  return new;
end
$$;

create trigger people_guard_spectre_staff_flag
  before update on people
  for each row execute function guard_spectre_staff_flag();
