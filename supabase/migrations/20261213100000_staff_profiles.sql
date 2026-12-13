-- Spectre staff profiles: badge photo, position, start date, location,
-- skills and a written description for each staff member. Kept in its own
-- table so that only Spectre staff can read or change it (course people can
-- see a staff member's name and contact through `people`, never this).

create table staff_profiles (
  person_id   uuid primary key references people(id) on delete cascade,
  job_title   text,
  started_on  date,
  location    text,
  skills      text[] not null default '{}',
  bio         text,
  photo_path  text,          -- object in the private "staff-photos" bucket
  updated_by  uuid references people(id) on delete set null,
  updated_at  timestamptz not null default now()
);

alter table staff_profiles enable row level security;

create policy staff_profiles_staff_all on staff_profiles
  for all using (is_spectre_staff()) with check (is_spectre_staff());

-- Badge photos. Private: the app uploads with the server key after checking
-- the person is Spectre staff, and shows photos through short-lived links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('staff-photos', 'staff-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
