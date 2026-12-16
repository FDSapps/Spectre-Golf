-- Green testing data from outside systems, first USGA Deacon.
--
-- Deacon records tests done with handheld devices on the greens:
--   soil            moisture meter (GS4): ~5 GPS points per green, each with
--                   moisture, soil temperature and salinity
--   roll            GS3 ball: green speed, smoothness and trueness per roll
--   drop            GS3 drop: firmness per drop
--   clipping_yield  a manual entry, one value per green
-- Until Deacon publishes an API, a script run in a browser signed in to
-- Deacon collects the tests and posts them to Spectre (see
-- src/app/api/integrations/deacon). Every row keeps Deacon's own id, so a
-- pull can be repeated safely: rows are replaced, never duplicated.

-- The integration row for a Deacon pull: source 'deacon', plus a token the
-- browser script presents. Only a SHA-256 hash of the token is kept.
alter table course_integrations drop constraint if exists course_integrations_source_check;
alter table course_integrations add constraint course_integrations_source_check
  check (source in ('turflogic', 'weather', 'lab', 'drive', 'pdf', 'deacon', 'other'));
alter table course_integrations add column if not exists ingest_token_hash text;
create unique index if not exists course_integrations_token_idx
  on course_integrations(ingest_token_hash) where ingest_token_hash is not null;

-- Mapped surfaces in the outside system (greens, fairways, tees, bunkers...),
-- with their outlines. Tests point at a surface by its outside id.
create table if not exists external_surfaces (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  source        text not null check (source in ('deacon')),
  external_id   text not null,
  name          text,
  kind          text,          -- green, fairway, tee, rough, bunker, water, other
  hole          smallint,
  area_acres    numeric,
  geom          jsonb,         -- GeoJSON polygon, WGS84
  center        jsonb,         -- GeoJSON point
  raw           jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now(),
  unique (course_id, source, external_id)
);

-- Target ranges set in the outside system (e.g. green speed 10'0"-11'8").
create table if not exists external_targets (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  source        text not null check (source in ('deacon')),
  external_id   text not null,
  metric        text not null,  -- GreenSpeed, Smoothness, SoilMoisture, ...
  start_date    date,
  low           numeric,
  high          numeric,
  raw           jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now(),
  unique (course_id, source, external_id)
);

-- One test on one surface. Averages are kept on the test for quick charts;
-- each point, roll or drop is a row in green_test_readings.
create table if not exists green_tests (
  id                  uuid primary key default gen_random_uuid(),
  course_id           uuid not null references courses(id) on delete cascade,
  source              text not null check (source in ('deacon')),
  external_id         text not null,  -- Deacon test id (clipping yield: entry id + ':' + surface id)
  kind                text not null check (kind in ('soil', 'roll', 'drop', 'clipping_yield')),
  surface_external_id text,
  surface_name        text,           -- e.g. "Green 9", from the surface list
  hole                smallint,
  tested_at           timestamptz not null,
  device_serial       text,
  reading_count       int not null default 0,
  moisture_pct        numeric,        -- volumetric water content, %
  temperature_f       numeric,
  salinity_ds_m       numeric,
  green_speed_in      numeric,        -- inches (78 = 6'6")
  smoothness          numeric,
  trueness            numeric,
  firmness            numeric,        -- GS3 firmness (Deacon's own scale)
  clipping_yield      numeric,
  clipping_yield_unit text,
  raw                 jsonb not null default '{}'::jsonb,  -- Deacon's record as received
  imported_at         timestamptz not null default now(),
  unique (course_id, source, external_id)
);
create index if not exists green_tests_course_time on green_tests(course_id, tested_at desc);
create index if not exists green_tests_course_kind on green_tests(course_id, kind, tested_at desc);

create table if not exists green_test_readings (
  id              bigint generated always as identity primary key,
  test_id         uuid not null references green_tests(id) on delete cascade,
  seq             smallint not null,
  measured_at     timestamptz,
  latitude        double precision,
  longitude       double precision,
  moisture_pct    numeric,
  temperature_f   numeric,
  salinity_ds_m   numeric,
  epsilon         numeric,        -- raw dielectric reading from the soil probe
  green_speed_in  numeric,
  smoothness      numeric,
  trueness        numeric,
  firmness        numeric,
  attempts        jsonb,          -- individual GS3 roll attempts behind a reading
  unique (test_id, seq)
);

-- Each pull, for the Integrations page: when, what range, how many rows.
create table if not exists integration_runs (
  id              uuid primary key default gen_random_uuid(),
  integration_id  uuid not null references course_integrations(id) on delete cascade,
  course_id       uuid not null references courses(id) on delete cascade,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  from_date       date,
  to_date         date,
  counts          jsonb not null default '{}'::jsonb,
  error           text
);
create index if not exists integration_runs_recent on integration_runs(integration_id, started_at desc);

alter table external_surfaces   enable row level security;
alter table external_targets    enable row level security;
alter table green_tests         enable row level security;
alter table green_test_readings enable row level security;
alter table integration_runs    enable row level security;

-- Anyone who can see reports at the course can read these. Writes go
-- through the server (service role) only.
create policy external_surfaces_read on external_surfaces
  for select using (has_course_permission(course_id, 'view_reports'));
create policy external_targets_read on external_targets
  for select using (has_course_permission(course_id, 'view_reports'));
create policy green_tests_read on green_tests
  for select using (has_course_permission(course_id, 'view_reports'));
create policy green_test_readings_read on green_test_readings
  for select using (exists (
    select 1 from green_tests t
    where t.id = test_id and has_course_permission(t.course_id, 'view_reports')));
create policy integration_runs_read on integration_runs
  for select using (has_course_permission(course_id, 'view_reports'));
