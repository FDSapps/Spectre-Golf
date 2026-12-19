-- POGO history (integration-2): each zone's past sessions, fetched per zone
-- in windows of at most 90 days, going back until POGO has nothing older.
--   zone_id          POGO's numeric zone id (from integration-1 with include_zone_ids)
--   history_from     the earliest day fetched so far (the backfill walks back from today)
--   history_empty    empty windows in a row; the backfill stops after a year of nothing
--   history_done     true once nothing older is left
alter table pogo_zones add column if not exists zone_id bigint;
alter table pogo_zones add column if not exists history_from date;
alter table pogo_zones add column if not exists history_empty integer not null default 0;
alter table pogo_zones add column if not exists history_done boolean not null default false;

-- The newest reading of each zone.
create or replace view pogo_latest with (security_invoker = true) as
  select distinct on (course_id, zone_name) *
  from pogo_readings
  order by course_id, zone_name, read_at desc;

-- One row per zone and day (the day's last reading), for the history cards:
-- the day is the course's local date, from POGO's own timestamp.
create or replace function pogo_zone_days(p_course uuid, p_since date)
returns table (
  zone_name text, zone_type text, day date, moisture numeric, ec numeric,
  salinity_index numeric, surface_heat_f numeric, soil_temp_f numeric
)
language sql stable security invoker set search_path = public as $$
  select distinct on (r.zone_name, left(r.read_local, 10))
    r.zone_name, r.zone_type, left(r.read_local, 10)::date, r.moisture, r.ec,
    r.salinity_index, r.surface_heat_f, r.soil_temp_f
  from pogo_readings r
  where r.course_id = p_course and left(r.read_local, 10)::date >= p_since
  order by r.zone_name, left(r.read_local, 10), r.read_at desc;
$$;

-- Daily averages by zone type, over the whole history.
create or replace function pogo_daily(p_course uuid)
returns table (
  day date, zone_type text, zones integer, moisture numeric, ec numeric,
  salinity_index numeric, surface_heat_f numeric, soil_temp_f numeric
)
language sql stable security invoker set search_path = public as $$
  with d as (
    select distinct on (r.zone_name, left(r.read_local, 10))
      left(r.read_local, 10)::date as day, r.zone_type, r.moisture, r.ec,
      r.salinity_index, r.surface_heat_f, r.soil_temp_f
    from pogo_readings r
    where r.course_id = p_course
    order by r.zone_name, left(r.read_local, 10), r.read_at desc
  )
  select day, coalesce(zone_type, 'Other'), count(*)::int, avg(moisture), avg(ec),
    avg(salinity_index), avg(surface_heat_f), avg(soil_temp_f)
  from d group by day, coalesce(zone_type, 'Other')
  order by day desc;
$$;
