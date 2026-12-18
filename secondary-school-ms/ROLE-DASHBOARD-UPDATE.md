# Independent staff roles and dashboards

## What changed

- A staff member keeps their underlying employee identity (`staff` or `teacher`).
- Principal appointment is now an additional role grant stored in `profiles.secondary_roles`; it no longer replaces the staff member's base role.
- The Sidebar combines navigation for every assigned role. A staff member appointed Principal sees both their original Staff/Teacher dashboard and the Principal dashboard.
- Login opens the highest-priority assigned dashboard (Super Admin, Principal, Student Admin, Finance Admin, Teacher, Staff, Student). Other assigned dashboards remain available in the sidebar.
- Removing Principal access removes only the `principal` grant. The staff member's base role, account, email, messages, assignments and records remain.
- Replacing a Principal removes the previous Principal grant and gives it to the newly appointed staff member.
- Staff category assignment now updates the relevant additional dashboard grant without wiping other roles.
- Principal-specific RLS checks in the learning library, submissions, articles and timetable use `has_role('principal')`, so additional Principal assignments work.
- Super Admin's employee register now shows assigned roles and provides Assign Principal / Remove Principal actions.

## Database migration

Apply `supabase/migrations/00016_independent_staff_role_assignments.sql` after migrations `00001` through `00015` in the Supabase SQL Editor.

The migration:
- Converts legacy Principal, Student Admin and Finance Admin primary roles into an employee base role plus an additional role grant.
- Preserves teaching as the base role where appropriate.
- Replaces the Principal appointment RPC and adds `super_admin_remove_principal`.
- Updates staff-category assignment and management-contact logic to respect additional roles.
- Updates role-sensitive policies for learning and timetable features.

## Important

Take a database backup before applying the migration. Test Principal appointment, replacement and removal with test accounts before production use. Existing Supabase Auth user IDs and institutional email addresses are not changed by this role migration.

A production build could not be verified in this environment because `npm install` timed out. Source changes and migration are included in this archive.
