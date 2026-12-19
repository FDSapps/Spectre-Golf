-- Turflogic (Turfscore) integration.
--
-- Spectre holds one read-only key for Turflogic's integration API
-- (TURFLOGIC_API_KEY, server only). Each Spectre course is linked to its
-- Turflogic course by a course_integrations row (source 'turflogic',
-- config.turflogic_course_id), and a daily sync copies the course's data
-- here. Every row keeps Turflogic's own id, so a sync can repeat safely.
--
-- Turfscores are Turflogic's: Spectre stores and shows the numbers it is
-- sent, and never recomputes or explains them.

-- One Turflogic link per course.
create unique index if not exists course_integrations_one_turflogic
  on course_integrations(course_id) where source = 'turflogic';

-- One drone flight, with its Turfscores and stress levels once processed.
--   scores: {"turfscore": {"overall", "teebox", "fairway", "rough", "green"},
--            "stress_percent": {"healthy"|"visible"|"invisible"|"unhealthy": {...}}}
--   holes:  [{"hole_number", "turfscore": {...}, "stress_percent": {...}}]
create table if not exists turflogic_flights (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  flight_id     integer not null,
  flight_date   date not null,
  status        text,
  scores        jsonb,
  holes         jsonb,
  updated_at    timestamptz,
  imported_at   timestamptz not null default now(),
  unique (course_id, flight_id)
);
create index if not exists turflogic_flights_course_date
  on turflogic_flights(course_id, flight_date desc);

-- Soil moisture surveys (METOS). layers: [{"band", "name", "min", "max"}].
create table if not exists turflogic_moisture_surveys (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  survey_id     integer not null,
  survey_date   date,
  pass_number   integer,
  area_sq_ft    numeric,
  bounds        jsonb,
  layers        jsonb,
  updated_at    timestamptz,
  imported_at   timestamptz not null default now(),
  unique (course_id, survey_id)
);

-- Prescriptions (application plans) and their areas as GeoJSON.
create table if not exists turflogic_prescriptions (
  id                 uuid primary key default gen_random_uuid(),
  course_id          uuid not null references courses(id) on delete cascade,
  prescription_id    integer not null,
  name               text,
  notes              text,
  product_name       text,
  product_type       text,
  rate               numeric,
  unit               text,
  area_count         integer,
  total_area_sq_ft   numeric,
  areas              jsonb,            -- FeatureCollection
  created_at         timestamptz,
  updated_at         timestamptz,
  imported_at        timestamptz not null default now(),
  unique (course_id, prescription_id)
);

-- Irrigation heads from a course's mapped irrigation (Turflogic today).
create table if not exists irrigation_heads (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  source        text not null check (source in ('turflogic')),
  external_id   text not null,
  longitude     double precision not null,
  latitude      double precision not null,
  radius_ft     numeric,
  head_type     text,
  nozzle_type   text,
  zone          text,
  station       text,
  satellite     text,
  pump_station  text,
  arc_degrees   numeric,
  facing_degrees numeric,
  updated_at    timestamptz,
  unique (course_id, source, external_id)
);

-- Turflogic's mapped outlines join the drawn course.
alter table course_features drop constraint if exists course_features_source_check;
alter table course_features add constraint course_features_source_check
  check (source in ('osm', 'drawn', 'import', 'turflogic'));

alter table turflogic_flights          enable row level security;
alter table turflogic_moisture_surveys enable row level security;
alter table turflogic_prescriptions    enable row level security;
alter table irrigation_heads           enable row level security;

-- Readable by anyone who can see reports at the course. Writes are the
-- server's (service role) only.
drop policy if exists turflogic_flights_read on turflogic_flights;
create policy turflogic_flights_read on turflogic_flights
  for select using (has_course_permission(course_id, 'view_reports'));
drop policy if exists turflogic_moisture_read on turflogic_moisture_surveys;
create policy turflogic_moisture_read on turflogic_moisture_surveys
  for select using (has_course_permission(course_id, 'view_reports'));
drop policy if exists turflogic_prescriptions_read on turflogic_prescriptions;
create policy turflogic_prescriptions_read on turflogic_prescriptions
  for select using (has_course_permission(course_id, 'view_reports'));
drop policy if exists irrigation_heads_read on irrigation_heads;
create policy irrigation_heads_read on irrigation_heads
  for select using (has_course_permission(course_id, 'view_reports'));
