-- Run once in the Supabase SQL editor to make the first Spectre staff member.
-- Replace the name and email (or phone, in +country format) with your own.
-- That person must also exist in Clerk (Users > Create user) with the same email or phone.
insert into people (full_name, email, is_spectre_staff)
values ('Your Name', 'you@spectre-golf.com', true);
