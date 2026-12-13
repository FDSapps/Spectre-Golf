-- Schedule, part 2: the jobs on each day (the weekly plan) and who does
-- them with which machine (the daily run sheet). The crew mark their own
-- lines done or not done, with a reason, and log the hours they spent.

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  work_date date not null,
  slot text not null default 'am' check (slot in ('am','pm')),
  program_task_id uuid references program_tasks(id) on delete set null,
  name text not null,
  category text not null default 'other',
  areas text[] not null default '{}',
  notes text,
  sort integer not null default 0,
  created_by uuid references people(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists jobs_course_date on jobs(course_id, work_date);
alter table jobs enable row level security;
drop policy if exists jobs_read on jobs;
create policy jobs_read on jobs for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());

-- One line on the run sheet: a person on a job, maybe with a machine.
create table if not exists job_assignments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  equipment_id uuid references equipment(id) on delete set null,
  status text not null default 'open' check (status in ('open','done','not_done')),
  reason text,
  hours numeric(4,2) check (hours is null or (hours >= 0 and hours <= 24)),
  updated_at timestamptz not null default now(),
  unique (job_id, person_id)
);
create index if not exists job_assignments_course on job_assignments(course_id);
create index if not exists job_assignments_person on job_assignments(person_id);
alter table job_assignments enable row level security;
drop policy if exists job_assignments_read on job_assignments;
create policy job_assignments_read on job_assignments for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());

-- A run sheet is published by the superintendent (no approval step).
create table if not exists run_sheets (
  course_id uuid not null references courses(id) on delete cascade,
  work_date date not null,
  published_at timestamptz not null default now(),
  published_by uuid references people(id) on delete set null,
  primary key (course_id, work_date)
);
alter table run_sheets enable row level security;
drop policy if exists run_sheets_read on run_sheets;
create policy run_sheets_read on run_sheets for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());
-- Writes to all of these go through the server after a permission check.
