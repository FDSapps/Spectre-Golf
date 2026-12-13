-- The drawn course: outlines of greens, fairways, tees, bunkers, water and
-- so on, as GeoJSON geometry (WGS84 longitude/latitude).
-- source: osm (pulled from OpenStreetMap), drawn (traced in Spectre),
-- import (a shapefile / GeoJSON / KML, e.g. Turflogic's traced features).
create table if not exists public.course_features (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  kind text not null check (kind in ('green','fairway','tee','approach','rough','bunker','water','path','building','other')),
  hole smallint check (hole between 1 and 72),
  name text,
  geom jsonb not null,
  area_m2 numeric,
  source text not null default 'drawn' check (source in ('osm','drawn','import')),
  source_ref text,
  created_by uuid references public.people(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists course_features_course on public.course_features(course_id);
alter table public.course_features enable row level security;
drop policy if exists course_features_read on public.course_features;
create policy course_features_read on public.course_features
  for select to authenticated
  using (public.has_course_permission(course_id, 'view_reports'));
-- Writes go through the server (service role) after a permission check.
