-- Schedule, part 1: who is available, the course's equipment, and the
-- annual program (the year's projection, like a budget; no hours in it).

create or replace function role_default_permissions(r course_role)
returns course_permission[]
language sql immutable as $$
  select case r
    when 'superintendent' then array['add_people','view_crew_chat','manage_channels','view_reports','manage_course','manage_schedule']::course_permission[]
    when 'assistant'      then array['view_crew_chat','manage_channels','view_reports','manage_schedule']::course_permission[]
    when 'owner_gm'       then array['view_reports']::course_permission[]
    when 'crew'           then array[]::course_permission[]
  end
$$;

-- Normal working pattern per person per course (0 = Sunday .. 6 = Saturday).
alter table course_members
  add column if not exists work_days smallint[] not null default '{1,2,3,4,5}',
  add column if not exists hours_per_day numeric(4,2) not null default 8,
  add column if not exists start_time time not null default '06:00';

-- Days off: vacation, sick, training...
create table if not exists time_off (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text,
  created_by uuid references people(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists time_off_course on time_off(course_id, starts_on);
alter table time_off enable row level security;
drop policy if exists time_off_read on time_off;
create policy time_off_read on time_off for select to authenticated
  using (has_course_permission(course_id, 'manage_schedule') or person_id = current_person_id());

-- The course's machines, for the run sheet (and the Equipment page later).
create table if not exists equipment (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  name text not null,
  kind text not null default 'other',
  unit_no text,
  make_model text,
  status text not null default 'active' check (status in ('active','down','retired')),
  notes text,
  created_by uuid references people(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists equipment_course on equipment(course_id);
alter table equipment enable row level security;
drop policy if exists equipment_read on equipment;
create policy equipment_read on equipment for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());

-- The annual program: one row per task. schedule = {"weeks":[ISO weeks],
-- "days":[0-6]}; no days means once in each of those weeks, any day.
create table if not exists program_tasks (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  year smallint not null,
  name text not null,
  category text not null default 'other',
  areas text[] not null default '{}',
  schedule jsonb not null default '{"weeks":[],"days":[]}',
  notes text,
  sort integer not null default 0,
  created_by uuid references people(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists program_tasks_course on program_tasks(course_id, year);
alter table program_tasks enable row level security;
drop policy if exists program_tasks_read on program_tasks;
create policy program_tasks_read on program_tasks for select to authenticated
  using (has_course_permission(course_id, 'view_reports') or has_course_permission(course_id, 'manage_schedule'));

-- "Lock as the plan": a snapshot of the program that actuals are compared to.
create table if not exists program_plans (
  course_id uuid not null references courses(id) on delete cascade,
  year smallint not null,
  snapshot jsonb not null,
  locked_by uuid references people(id) on delete set null,
  locked_at timestamptz not null default now(),
  primary key (course_id, year)
);
alter table program_plans enable row level security;
drop policy if exists program_plans_read on program_plans;
create policy program_plans_read on program_plans for select to authenticated
  using (has_course_permission(course_id, 'view_reports') or has_course_permission(course_id, 'manage_schedule'));
-- Writes to all of these go through the server after a permission check.
