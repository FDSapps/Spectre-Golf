-- Course files: the file-import path for every data source (Turflogic
-- exports, lab reports, weather files, PDFs, documents from Google Drive).
-- Every source needs one, since only some partners give API access.
-- Files live in the private "course-files" bucket; this table lists them.

create table course_files (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references courses(id) on delete cascade,
  source        text not null check (source in ('turflogic', 'weather', 'lab', 'drive', 'pdf')),
  file_name     text not null,
  path          text not null unique,     -- object in the course-files bucket
  size_bytes    bigint,
  content_type  text,
  status        text not null default 'uploading' check (status in ('uploading', 'received', 'processed', 'failed')),
  note          text,
  uploaded_by   uuid references people(id) on delete set null,
  uploaded_at   timestamptz not null default now()
);

create index course_files_course_idx on course_files(course_id, source, uploaded_at desc);

alter table course_files enable row level security;

-- Anyone who can see reports at the course can see its files. Adding and
-- removing goes through the server (service key) after a permission check.
create policy course_files_read on course_files
  for select using (has_course_permission(course_id, 'view_reports'));

insert into storage.buckets (id, name, public, file_size_limit)
values ('course-files', 'course-files', false, 52428800)
on conflict (id) do nothing;
