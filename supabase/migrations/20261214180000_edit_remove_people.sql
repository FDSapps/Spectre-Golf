-- Editing and removing people from their page (Michael, Dec 14 2026).
--
-- Who can change a person's name, phone, email and language:
--   * Spectre staff, anyone;
--   * the person themselves;
--   * someone who can add people at EVERY course the person belongs to,
--     provided the person is not a superintendent anywhere, not Spectre staff
--     and not a partner admin. Phone and email are how people sign in, so a
--     manager at one course must not be able to take over the sign-in of
--     someone who also works somewhere they don't manage.

create or replace function can_edit_person(target uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select is_spectre_staff()
    or target = current_person_id()
    or (
      not exists (select 1 from people p where p.id = target and p.is_spectre_staff)
      and not exists (select 1 from partner_admins pa where pa.person_id = target)
      and exists (select 1 from course_members m where m.person_id = target)
      and not exists (
        select 1 from course_members m
        where m.person_id = target
          and (m.role = 'superintendent'
               or not has_course_permission(m.course_id, 'add_people')))
    )
$$;
revoke execute on function can_edit_person(uuid) from public, anon;
grant execute on function can_edit_person(uuid) to authenticated;

drop policy if exists people_manager_update on people;
create policy people_manager_update on people
  for update using (can_edit_person(id)) with check (can_edit_person(id));

-- Removing someone from a course: Spectre staff (already allowed), or anyone
-- with add_people there, for people who aren't the superintendent.
drop policy if exists members_manager_delete on course_members;
create policy members_manager_delete on course_members
  for delete using (
    has_course_permission(course_id, 'add_people') and role <> 'superintendent');

-- The sign-in link (clerk_user_id) is set only by the server when someone
-- first signs in, or by Spectre staff. Editing a person never changes it.
create or replace function guard_spectre_staff_flag()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_spectre_staff is distinct from old.is_spectre_staff
     and clerk_user_id() is not null
     and not is_spectre_staff() then
    raise exception 'only Spectre staff can change Spectre staff status';
  end if;
  if new.clerk_user_id is distinct from old.clerk_user_id
     and clerk_user_id() is not null
     and not is_spectre_staff() then
    raise exception 'only the server can change a sign-in link';
  end if;
  return new;
end
$$;
