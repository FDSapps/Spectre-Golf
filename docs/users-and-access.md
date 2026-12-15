# Users and access

The rules below were agreed with Michael on 2026-12-13. The database enforces them with row level security in `supabase/migrations/20261213000000_users_and_access.sql`, and `supabase/tests/access_test.sql` checks them.

## Structure

Spectre staff → partners (e.g. Turflogic) → organizations (owner groups, management companies) → courses → people.

A person can belong to several courses, with a different role at each.

## Roles

| Role | Where | Default permissions |
| --- | --- | --- |
| Spectre staff | Every course | Everything |
| Partner admin | Their partner's courses | Read courses and members |
| Owner / GM | One course | See reports |
| Superintendent | One course | Add people, see crew chat, manage channels, see reports, edit course |
| Assistant / Foreman | One course | See crew chat, manage channels, see reports |
| Crew | One course | Chat and voice logs only |

No guests in v1.

## Extra permissions

Any course permission can be granted to one person at one course on top of their role, by Spectre staff or by anyone who can add people there. Examples:

- **Add people** for an assistant, so they can add crew.
- **See crew chat** for an owner or GM.

## Adding people

- Only Spectre staff create courses and add the first superintendent.
- Spectre staff can also add anyone at a course on the superintendent's behalf.
- Anyone with **Add people** can add owners/GMs, assistants and crew at their own course. Only Spectre staff can make someone a superintendent.
- A person is added with a name, a phone number or email, and a preferred language (used for chat translation).
- Every membership records who added it and when.
- Seasonal staff are deactivated, not deleted, so their history stays.

## Signing in

- Sign-in runs on Clerk; data and permissions live in Supabase, which trusts Clerk's sign-in (Supabase third-party auth).
- Everyone signs in with a one-time code sent to the phone number or email they were added with. No passwords. Text codes need Clerk Pro.
- On first sign-in, the server calls `link_clerk_user` with the verified phone and email from Clerk. That links the Clerk account to the person record and activates their memberships. Someone who was never added gets no access.
- The sign-in screen is Spectre's own full-screen design (with a language picker), built on Clerk underneath.
- After a code sign-in, Spectre offers to save a passkey so later sign-ins use Face ID or a fingerprint. People who share a phone should keep using codes. Turn on Passkeys in Clerk under User & authentication.
- Google sign-in for spectre-golf.com staff can be switched on later.

## Setting it up

1. In Clerk, under User & authentication, turn on email and phone verification codes and turn off passwords. Set sign-up mode to Restricted so only people Spectre adds can sign in.
2. In Supabase, under Authentication > Third-party auth, add Clerk. Run the migration in `supabase/migrations`, then `supabase/first_staff.sql` with your own details.
3. In Clerk, create yourself as a user with the same email or phone.
4. Put the Clerk and Supabase keys from `.env.example` in the environment, then sign in at `/sign-in`.

## Adding people in the app

- **Spectre staff** use `/admin` to create a course together with its first superintendent, and can open any course's people page.
- **Anyone with Add people** uses the course's people page to add assistants, owners/GMs and crew, deactivate or reactivate them, and grant extra permissions.
- Adding someone creates their Clerk account straight away (phone or email marked verified), so they can sign in immediately. If they are already in Spectre at another course, they are added to this course instead of being duplicated.
- Deactivating someone at their last active course also locks their Clerk account; reactivating unlocks it.

## Screens for Spectre staff (Dec 13 2026)
- **Spectre staff** (`/admin`): only Spectre staff. Add someone to staff (an existing Spectre person is promoted), edit their name, phone, email and language (sign-in details follow), or remove them from staff. Nobody can remove themselves.
- **Clients & Courses** (`/clients`): clients are ownership groups (the `organizations` table); each client lists its courses. Add clients, rename them, and add courses with their first superintendent.
- **Course settings** (`/courses/<id>/settings`): Spectre staff and anyone with "Edit course settings". Only staff can move a course to another client.
- Phone boxes have a country picker that adds the country code; time zones are picked from a list.

## Editing and removing people (Dec 14 2026)
- Everything on a person's Details card is edited in place: click a value (pencil on hover), Enter or Save keeps it, Esc cancels. Name, phone, email and language belong to the person everywhere; role belongs to this course.
- **Who can edit contact details** (`can_edit_person` in `20261214180000_edit_remove_people.sql`): Spectre staff; the person themselves; or someone with Add people at *every* course the person belongs to, when the person isn't a superintendent, Spectre staff or a partner admin. Phone and email are sign-in identifiers, so a manager at one course can't take over the sign-in of someone who also works elsewhere.
- **Role**: anyone who manages them here, never their own; only Spectre staff deal in superintendents.
- **Phone or email changes** go to Clerk first (new one added as verified, old one removed so it stops working). If Clerk refuses (e.g. a country it can't text), nothing is saved unless they can still sign in another way; then it saves with a warning that shows Clerk's reason. Someone must keep at least one of phone or email.
- **Deactivate** keeps history (seasonal staff). **Remove from course** drops their membership, permissions, crew groups, days off and open run sheet lines there; logged hours stay. If it was their only course (and they aren't staff or a partner admin) it becomes **Delete person**: their Clerk account and Spectre record go, logged hours included. Both ask once, in place, saying exactly what goes. Nobody removes themselves.
