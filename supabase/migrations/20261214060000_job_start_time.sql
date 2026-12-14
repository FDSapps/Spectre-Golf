-- Optional start time for a run sheet job, so the day can be sorted and
-- filtered by time (Michael, Dec 14 2026). Jobs without one stay in their
-- morning or afternoon slot.
alter table jobs add column if not exists start_time time;
