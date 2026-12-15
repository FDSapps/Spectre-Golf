-- Run after stub_auth.sql and the migrations. Raises an exception on the first failed check.
\set ON_ERROR_STOP on

-- Fixtures (as the owner, bypassing RLS)
insert into people (id, full_name, email, is_spectre_staff) values
  ('10000000-0000-0000-0000-000000000001', 'Staff Person', 'staff@spectre-golf.com', true);
select link_clerk_user('user_staff', null, 'Staff@Spectre-Golf.com');

insert into courses (id, name, created_by) values
  ('20000000-0000-0000-0000-000000000001', 'Ridgeview', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', 'Other Course', '10000000-0000-0000-0000-000000000001');

insert into people (id, full_name, phone) values
  ('10000000-0000-0000-0000-000000000002', 'Super Intendent', '+15125550100'),
  ('10000000-0000-0000-0000-000000000003', 'Assistant One', '+15125550101'),
  ('10000000-0000-0000-0000-000000000004', 'Crew One', '+66812345678');
insert into course_members (course_id, person_id, role) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 'superintendent'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'assistant'),
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'crew');

-- First sign-in links people by phone and activates their memberships
select link_clerk_user('user_super', '+15125550100', null);
select link_clerk_user('user_asst', '15125550101', null);
select link_clerk_user('user_crew', '+66812345678', null);
do $$ begin
  assert link_clerk_user('user_crew', '+66812345678', null) = '10000000-0000-0000-0000-000000000004', 'relink should return same person';
  assert link_clerk_user('user_stranger', '+19995550000', null) is null, 'unknown phone must not link';
  assert (select count(*) from people where clerk_user_id is not null) = 4, 'sign-in did not link people';
  assert (select count(*) from course_members where status = 'active') = 3, 'memberships not activated';
end $$;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u)::text, false); $$;

set role authenticated;

-- Signed-in users cannot call the server-only linking function
select pg_temp.as_user('user_crew');
do $$ begin
  perform link_clerk_user('user_crew_2', '+15125550100', null);
  raise exception 'authenticated user called link_clerk_user';
exception when insufficient_privilege then null;
end $$;

-- Crew: sees their course, not the other one; cannot add people
select pg_temp.as_user('user_crew');
do $$ begin
  assert (select count(*) from courses) = 1, 'crew should see exactly one course';
  assert not has_course_permission('20000000-0000-0000-0000-000000000001', 'add_people'), 'crew must not add people';
  assert not has_course_permission('20000000-0000-0000-0000-000000000001', 'view_crew_chat'), 'crew default excludes view_crew_chat permission';
end $$;
do $$ begin
  insert into course_members (course_id, person_id, role)
    values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'crew');
  raise exception 'crew was able to add a member';
exception when insufficient_privilege then null;
end $$;

-- Assistant: no add_people by default
select pg_temp.as_user('user_asst');
do $$ begin
  assert not has_course_permission('20000000-0000-0000-0000-000000000001', 'add_people'), 'assistant should not add people by default';
end $$;

-- Superintendent grants add_people to the assistant
select pg_temp.as_user('user_super');
insert into member_permissions (course_id, person_id, permission, granted_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'add_people', '10000000-0000-0000-0000-000000000002');

-- Superintendent cannot create a course
do $$ begin
  insert into courses (name) values ('Sneaky Course');
  raise exception 'superintendent created a course';
exception when insufficient_privilege then null;
end $$;

-- Assistant can now add crew, but not a superintendent
select pg_temp.as_user('user_asst');
do $$ begin
  assert has_course_permission('20000000-0000-0000-0000-000000000001', 'add_people'), 'grant did not take effect';
end $$;
insert into people (id, full_name, phone, preferred_language) values
  ('10000000-0000-0000-0000-000000000005', 'Crew Two', '+66812345679', 'th');
insert into course_members (course_id, person_id, role, added_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', 'crew', '10000000-0000-0000-0000-000000000003');
do $$ begin
  insert into course_members (course_id, person_id, role)
    values ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'crew');
  raise exception 'assistant added someone to a course they do not belong to';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  update course_members set role = 'superintendent'
   where person_id = '10000000-0000-0000-0000-000000000005';
  raise exception 'assistant promoted someone to superintendent';
exception when insufficient_privilege then null;
end $$;

-- A non-staff person cannot make themselves Spectre staff
do $$ begin
  update people set is_spectre_staff = true where id = '10000000-0000-0000-0000-000000000003';
  raise exception 'self-promotion to staff succeeded';
exception when raise_exception then
  if sqlerrm not like 'only Spectre staff%' then raise; end if;
end $$;

-- Spectre staff can add people at any course on the superintendent's behalf
select pg_temp.as_user('user_staff');
insert into course_members (course_id, person_id, role, added_by) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'crew', '10000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select count(*) from courses) = 2, 'staff should see every course';
end $$;
-- Staff create a course and its first superintendent, as the admin page does
insert into courses (id, name, created_by) values
  ('20000000-0000-0000-0000-000000000003', 'New Course', '10000000-0000-0000-0000-000000000001');
insert into people (id, full_name, email) values ('10000000-0000-0000-0000-000000000006', 'New Super', 'super@newcourse.com');
insert into course_members (course_id, person_id, role, added_by) values
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000006', 'superintendent', '10000000-0000-0000-0000-000000000001');

-- Superintendent deactivates crew; assistant (with add_people) cannot deactivate the superintendent
select pg_temp.as_user('user_super');
update course_members set status = 'deactivated', deactivated_at = now()
 where course_id = '20000000-0000-0000-0000-000000000001' and person_id = '10000000-0000-0000-0000-000000000004';
select pg_temp.as_user('user_asst');
do $$ begin
  update course_members set status = 'deactivated'
   where course_id = '20000000-0000-0000-0000-000000000001' and person_id = '10000000-0000-0000-0000-000000000002';
  assert (select status from course_members where person_id = '10000000-0000-0000-0000-000000000002'
          and course_id = '20000000-0000-0000-0000-000000000001') <> 'deactivated', 'assistant deactivated the superintendent';
end $$;
-- Deactivated crew lose access
select pg_temp.as_user('user_crew');
do $$ begin
  assert (select count(*) from courses) = 0, 'deactivated crew still sees the course';
end $$;

-- Editing people (20261214180000): the assistant (with add_people at Ridgeview)
-- can edit crew who only work at Ridgeview, but not someone who also works at
-- another course, not the superintendent, and never the sign-in link.
select pg_temp.as_user('user_asst');
do $$ begin
  update people set email = 'crew1@example.com' where id = '10000000-0000-0000-0000-000000000004';
  assert (select email from people where id = '10000000-0000-0000-0000-000000000004') = 'crew1@example.com', 'assistant could not edit their crew';
  update people set full_name = 'Hijack' where id = '10000000-0000-0000-0000-000000000005';
  assert (select full_name from people where id = '10000000-0000-0000-0000-000000000005') = 'Crew Two', 'assistant edited someone from another course';
  update people set phone = '+15125559999' where id = '10000000-0000-0000-0000-000000000002';
  assert (select phone from people where id = '10000000-0000-0000-0000-000000000002') = '+15125550100', 'assistant edited the superintendent';
end $$;
do $$ begin
  update people set clerk_user_id = 'user_evil' where id = '10000000-0000-0000-0000-000000000004';
  raise exception 'assistant changed a sign-in link';
exception when raise_exception then
  if sqlerrm not like 'only the server%' then raise; end if;
end $$;
-- Removing from a course: crew yes, the superintendent no
do $$ begin
  delete from course_members where course_id = '20000000-0000-0000-0000-000000000001'
    and person_id = '10000000-0000-0000-0000-000000000002';
  assert exists (select 1 from course_members where course_id = '20000000-0000-0000-0000-000000000001'
    and person_id = '10000000-0000-0000-0000-000000000002'), 'assistant removed the superintendent';
  delete from course_members where course_id = '20000000-0000-0000-0000-000000000001'
    and person_id = '10000000-0000-0000-0000-000000000004';
  assert not exists (select 1 from course_members where course_id = '20000000-0000-0000-0000-000000000001'
    and person_id = '10000000-0000-0000-0000-000000000004'), 'assistant could not remove crew';
end $$;
-- The superintendent can edit their own people and themselves
select pg_temp.as_user('user_super');
do $$ begin
  assert can_edit_person('10000000-0000-0000-0000-000000000003'), 'superintendent should edit their assistant';
  assert can_edit_person('10000000-0000-0000-0000-000000000002'), 'people can edit themselves';
end $$;

reset role;
select 'ALL ACCESS TESTS PASSED' as result;
