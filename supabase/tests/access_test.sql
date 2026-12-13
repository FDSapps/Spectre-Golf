-- Run after stub_auth.sql and the migrations. Raises an exception on the first failed check.
\set ON_ERROR_STOP on
grant usage on schema public, auth to authenticated;
grant all on all tables in schema public to authenticated;
grant execute on all functions in schema public, auth to authenticated;

-- Fixtures (as the owner, bypassing RLS)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000aaaa', 'staff@spectre-golf.com');
insert into people (id, full_name, email, is_spectre_staff) values
  ('10000000-0000-0000-0000-000000000001', 'Staff Person', 'staff@spectre-golf.com', true);
update people set auth_user_id = '00000000-0000-0000-0000-00000000aaaa' where id = '10000000-0000-0000-0000-000000000001';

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
insert into auth.users (id, phone) values
  ('00000000-0000-0000-0000-00000000bbbb', '15125550100'),
  ('00000000-0000-0000-0000-00000000cccc', '15125550101'),
  ('00000000-0000-0000-0000-00000000dddd', '66812345678');
do $$ begin
  assert (select count(*) from people where auth_user_id is not null) = 4, 'sign-in did not link people';
  assert (select count(*) from course_members where status = 'active') = 3, 'memberships not activated';
end $$;

create function pg_temp.as_user(u text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', u, false); $$;

set role authenticated;

-- Crew: sees their course, not the other one; cannot add people
select pg_temp.as_user('00000000-0000-0000-0000-00000000dddd');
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
select pg_temp.as_user('00000000-0000-0000-0000-00000000cccc');
do $$ begin
  assert not has_course_permission('20000000-0000-0000-0000-000000000001', 'add_people'), 'assistant should not add people by default';
end $$;

-- Superintendent grants add_people to the assistant
select pg_temp.as_user('00000000-0000-0000-0000-00000000bbbb');
insert into member_permissions (course_id, person_id, permission, granted_by) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'add_people', '10000000-0000-0000-0000-000000000002');

-- Superintendent cannot create a course
do $$ begin
  insert into courses (name) values ('Sneaky Course');
  raise exception 'superintendent created a course';
exception when insufficient_privilege then null;
end $$;

-- Assistant can now add crew, but not a superintendent
select pg_temp.as_user('00000000-0000-0000-0000-00000000cccc');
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
select pg_temp.as_user('00000000-0000-0000-0000-00000000aaaa');
insert into course_members (course_id, person_id, role, added_by) values
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000005', 'crew', '10000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select count(*) from courses) = 2, 'staff should see every course';
end $$;

reset role;
select 'ALL ACCESS TESTS PASSED' as result;
