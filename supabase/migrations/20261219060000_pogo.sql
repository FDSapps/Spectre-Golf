-- POGO TurfPro (Stevens Water) moisture meter readings.
--
-- POGO gives each course a partner feed link (with its key in the link).
-- Spectre keeps the link in Supabase Vault (course_integrations.secret_id)
-- and a sync copies each mapped zone (greens, fairways...) and its readings:
-- moisture, EC, salinity index, surface and soil temperature, with POGO's
-- own rating and color for each, and the heatmap image POGO draws.
--
-- The feed returns the latest reading per zone, so every sync adds any new
-- reading to pogo_readings and Spectre builds its own history. Readings are
-- keyed by zone and POGO's time, so a sync can repeat safely, and a full
-- history import fills the same table.

alter table course_integrations drop constraint if exists course_integrations_source_check;
alter table course_integrations add constraint course_integrations_source_check
  check (source in ('turflogic', 'weather', 'lab', 'drive', 'pdf', 'deacon', 'pogo', 'other'));

-- One POGO link per course.
create unique index if not exists course_integrations_one_pogo
  on course_integrations(course_id) where source = 'pogo';

-- Reads a course integration's saved secret. Server (service role) only.
create or replace function integration_read_secret(p_integration uuid)
returns text
language sql security definer set search_path = public, vault as $$
  select s.decrypted_secret
  from course_integrations i
  join vault.decrypted_secrets s on s.id = i.secret_id
  where i.id = p_integration;
$$;
revoke all on function integration_read_secret(uuid) from public, anon, authenticated;
grant execute on function integration_read_secret(uuid) to service_role;

-- POGO's mapped zones. boundary is a GeoJSON Polygon (WGS84).
create table if not exists pogo_zones (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  zone_name     text not null,
  zone_type     text,
  boundary      jsonb,
  updated_at    timestamptz not null default now(),
  unique (course_id, zone_name)
);

-- One POGO sampling session of one zone (the zone's averages).
--   read_local  POGO's own timestamp text ("2026-12-16 06:44:20"), the course's local time
--   read_at     the same moment, using the course's time zone
--   ratings     {"moisture": "Optimal", ...}   colors {"moisture": "#2D882D", ...}
--   images      {"M": "<insight path, no key>", "E": ..., "S": ..., "T": ...}
--   img_extent  {min_lng, max_lng, min_lat, max_lat} for placing the images
create table if not exists pogo_readings (
  id              uuid primary key default gen_random_uuid(),
  course_id       uuid not null references courses(id) on delete cascade,
  zone_name       text not null,
  zone_type       text,
  read_local      text not null,
  read_at         timestamptz not null,
  num_samples     integer,
  moisture        numeric,
  ec              numeric,
  salinity_index  numeric,
  surface_heat_f  numeric,
  soil_temp_f     numeric,
  ratings         jsonb not null default '{}'::jsonb,
  colors          jsonb not null default '{}'::jsonb,
  images          jsonb not null default '{}'::jsonb,
  img_extent      jsonb,
  notes           jsonb,
  imported_at     timestamptz not null default now(),
  unique (course_id, zone_name, read_local)
);
create index if not exists pogo_readings_course_time
  on pogo_readings(course_id, read_at desc);

alter table pogo_zones    enable row level security;
alter table pogo_readings enable row level security;

drop policy if exists pogo_zones_read on pogo_zones;
create policy pogo_zones_read on pogo_zones
  for select using (has_course_permission(course_id, 'view_reports'));
drop policy if exists pogo_readings_read on pogo_readings;
create policy pogo_readings_read on pogo_readings
  for select using (has_course_permission(course_id, 'view_reports'));
