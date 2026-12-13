-- A permission for building the schedule (annual program, weekly plan,
-- daily run sheets). Superintendents and assistants have it by default.
alter type course_permission add value if not exists 'manage_schedule';
