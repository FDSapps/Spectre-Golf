-- Course turf and season.
-- Turf: grass type per hole and feature. Hole 0 is the course-wide default;
-- a row for a real hole overrides it for that hole only.
-- Season: the months the course expects to be open (1 = January). Null means
-- open all year.

alter table courses add column open_months smallint[]
  check (open_months is null or open_months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]);

create table course_turf (
  course_id  uuid not null references courses(id) on delete cascade,
  hole       smallint not null check (hole between 0 and 72),
  feature    text not null check (feature in ('tees', 'fairway', 'approach', 'green', 'rough')),
  turf_type  text not null check (length(trim(turf_type)) between 1 and 80),
  updated_at timestamptz not null default now(),
  primary key (course_id, hole, feature)
);

alter table course_turf enable row level security;

create policy course_turf_read on course_turf
  for select using (is_spectre_staff() or is_course_member(course_id) or is_partner_admin_for_course(course_id));
create policy course_turf_write on course_turf
  for all using (is_spectre_staff() or has_course_permission(course_id, 'manage_course'))
  with check (is_spectre_staff() or has_course_permission(course_id, 'manage_course'));
