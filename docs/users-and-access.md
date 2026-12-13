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

- Everyone signs in with a one-time code sent to the phone number or email they were added with. No passwords.
- On first sign-in, the account is linked to the person record by phone or email, and their memberships become active.
- Google sign-in for spectre-golf.com staff can be switched on later.
