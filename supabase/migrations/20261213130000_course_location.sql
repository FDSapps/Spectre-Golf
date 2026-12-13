-- Where the course is, for the Layout map: the clubhouse or the middle of
-- the course, in decimal degrees.
alter table courses
  add column latitude double precision check (latitude between -90 and 90),
  add column longitude double precision check (longitude between -180 and 180);
