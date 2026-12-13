-- People: crew groups, skills, and each person's weekly work template.

-- Weekly template: {"1":{"start":"06:00","end":"14:30"}, ...} keyed by
-- weekday (0 = Sunday). work_days / start_time / hours_per_day are kept in
-- step with it by the server for older readers.
alter table course_members
  add column if not exists week_template jsonb,
  add column if not exists skills text[] not null default '{}';

update course_members cm
set week_template = (
  select coalesce(jsonb_object_agg(
    d::text,
    jsonb_build_object(
      'start', to_char(cm.start_time, 'HH24:MI'),
      'end', to_char(cm.start_time + make_interval(mins => (cm.hours_per_day * 60)::int), 'HH24:MI')
    )
  ), '{}'::jsonb)
  from unnest(cm.work_days) d
)
where week_template is null;

alter table course_members
  alter column week_template set default '{"1":{"start":"06:00","end":"14:30"},"2":{"start":"06:00","end":"14:30"},"3":{"start":"06:00","end":"14:30"},"4":{"start":"06:00","end":"14:30"},"5":{"start":"06:00","end":"14:30"}}'::jsonb;
update course_members set week_template = '{}'::jsonb where week_template is null;
alter table course_members alter column week_template set not null;

create table if not exists crew_groups (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  name text not null,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  unique (course_id, name)
);
alter table crew_groups enable row level security;
drop policy if exists crew_groups_read on crew_groups;
create policy crew_groups_read on crew_groups for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());

create table if not exists crew_group_members (
  group_id uuid not null references crew_groups(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  primary key (group_id, person_id)
);
create index if not exists crew_group_members_course on crew_group_members(course_id);
alter table crew_group_members enable row level security;
drop policy if exists crew_group_members_read on crew_group_members;
create policy crew_group_members_read on crew_group_members for select to authenticated
  using (is_course_member(course_id) or is_spectre_staff());
-- Writes go through the server after a permission check.
