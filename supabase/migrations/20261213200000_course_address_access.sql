-- Course location and whether it's a public or private course.
alter table courses
  add column if not exists address text,
  add column if not exists access text not null default 'public'
    check (access in ('public','private'));
