-- The live Clerk instance's session tokens carry no "role": "authenticated"
-- claim, so Supabase runs signed-in requests as anon (Dec 16 2026). The other
-- access helpers are callable by anon; can_edit_person wasn't, so the person
-- page showed contact details as read-only. It only reads the verified token's
-- sub, so anon may call it like the rest.
grant execute on function can_edit_person(uuid) to anon;
