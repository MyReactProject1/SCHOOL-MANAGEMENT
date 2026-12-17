# School Management System

React 18 + Vite + Supabase school management application. Each school is deployed as an independent installation with its own Supabase project and Vercel project.

## Requirements

- Node.js 18 or newer
- npm
- One Supabase project for this school
- GitHub and Vercel accounts for deployment

## Local setup

1. Install dependencies: `npm install`.
2. Copy `.env.example` to `.env.local`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to this school's Supabase Project URL and publishable/anon key.
4. Disable public user sign-ups in Supabase Authentication settings. Apply all eleven SQL migrations in `supabase/migrations/` in ascending numeric order (`00001` through `00011`).
5. Start the app with `npm run dev`.

## First account and authority model

- Keep public user sign-ups disabled. The first account must be created by the project owner from Supabase Dashboard → Authentication → Users → Add user, after all migrations have been applied. For an existing installation, follow the one-time upgrade procedure below instead of creating a second account.
- The auth trigger assigns the first profile the `super_admin` role. A transaction-scoped advisory lock serializes simultaneous first-account creation.
- Do not expose a public registration flow. Later accounts are provisioned by the authenticated `create-user-account` Edge Function, which checks the caller's active database role and restricts which account roles may be created.
- The Super Admin appoints an existing active staff account as Principal from the Super Admin dashboard.
- The Principal continues to manage day-to-day school operations and staff assignments. The Super Admin controls employment status and Principal succession.
- Employment status changes and Principal appointments are performed through protected database functions and recorded in `audit_logs`.
- Staff whose employment status is not `active` are denied application access. The browser rechecks status every 30 seconds while a session is active; database RLS policies also use the profile's active flag where configured.

## Important migration note

`00007_super_admin_governance.sql` extends the existing schema. `00008_school_website_builder.sql` adds the public website builder. `00009_security_hardening.sql` hardens account provisioning, role assignment, profile access, student roster visibility, payroll acknowledgement, score-edit requests, audit attribution, and public branding exposure. `00010_staff_categories_and_offline_payroll.sql` adds Principal-assigned job categories, staff messaging, and an offline salary marking/acknowledgement workflow. Apply migrations `00001` through `00011` exactly once, in numeric order. For an existing production database, take a backup first and test all pending migrations on a copy before applying them. For an existing installation with a legacy Principal but no Super Admin, review and run `supabase/manual/upgrade_existing_principal_to_super_admin.sql` once after taking a backup and applying migration 00009. Replace the placeholder email first. The script closes any current Principal appointment before promoting that account, so the new Super Admin can appoint a Principal safely.

## Environment variables

For local development, copy `.env.example` to `.env.local`. For Cloudflare Workers, configure these as build-time variables in the Worker environment. Vite reads them during `npm run build`. For Vercel, configure these under Project Settings → Environment Variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

The `VITE_` prefix means these values are delivered to the browser. Use only the Supabase publishable/anon key. Never place a `service_role` key, database password, or other server secret in a Vite variable or frontend file.

## Deploy to Cloudflare Workers (Static Assets)

This project uses Vite for the React frontend and Cloudflare Workers Static Assets to serve the compiled production site. `wrangler.jsonc` points Cloudflare at `dist/` and enables SPA fallback so React Router deep links resolve to `index.html`.

1. Connect the GitHub repository to Cloudflare Workers, or clone it locally.
2. Set the project root to `secondary-school-ms` if the repository contains this folder.
3. Set the build command to `npm run build` and the deployment command to `npx wrangler deploy` (or run `npm run deploy` locally).
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build environment variables before the build. Use only the Supabase publishable/anon key; Vite variables are included in browser assets.
5. Deploy. The Worker serves generated `dist/` files, not the source tree.
6. Configure a custom domain in Cloudflare Worker settings if required.

For local Cloudflare testing, run `npm run cf:dev`. For a local production build, run `npm run build`.

**Important:** Cloudflare hosts the frontend only. Supabase remains the backend. Apply SQL migrations in Supabase and deploy `supabase/functions/create-user-account/` separately with `supabase functions deploy create-user-account`. Set `SUPABASE_SERVICE_ROLE_KEY` as a Supabase Edge Function secret, never as a `VITE_` variable or browser-exposed Cloudflare variable.

## Deploy to Vercel

1. Push this project to GitHub.
2. Import the repository into Vercel as a Vite application.
3. Add the two environment variables above for the relevant deployment environments.
4. Deploy with `npm run build`; the output directory is `dist`.
5. Apply the Supabase migrations to the Supabase project connected to that Vercel deployment.

For another school, create a separate Supabase project and separate Vercel project, then use that school's credentials. Do not share databases between independent school installations.

## Account provisioning Edge Function

Deploy `supabase/functions/create-user-account/` with `supabase functions deploy create-user-account`. Keep the function's `SUPABASE_SERVICE_ROLE_KEY` secret server-side; never add it to Vite environment variables or browser code. The function validates the caller's JWT and active profile role before creating an account. Staff recruitment and staff-account creation are restricted to the Super Admin. The Principal and Student Admin may create student accounts only through permitted student-account workflows. Public Auth sign-ups should remain disabled.

## Build verification

Run `npm install` followed by `npm run build` before deployment. A production build and live Supabase integration test are still required after the migration is applied to the target school's Supabase project.

## Super Admin governance phase

This package adds the first implementation of the proprietor-level Super Admin portal, staff employment controls, and Principal succession. The Super Admin dashboard is the sole staff recruitment and employment-governance interface. The Principal's staff screen supports staff-directory review, job-category/dashboard assignment, historical review, and academic teaching assignments; it does not create staff accounts or control employment status.


## Phase 3 — Public Website Builder

Apply `supabase/migrations/00008_school_website_builder.sql` after migrations 00001–00007. The Super Admin can edit the home page sections, reorder or hide sections, add text/feature/hero sections, change the global colours and font, save drafts, and publish the website. The public home page reads only published content. Draft content is not exposed through the public-facing database views.

This is the first usable content-builder release, not yet a full freeform page designer. Drag-and-drop positioning, multi-page navigation, media library, revision history/restore, HTML/CSS/JS editing, and advanced responsive layout controls are planned for later increments. Do not insert untrusted custom scripts into the public website.


## Combined release contents

This ZIP combines the original school management application, the Super Admin governance phase, and the Phase 3 public website builder. It is the complete current source package; you do not need to merge earlier phase ZIPs.

### Supabase setup warning

Use the individual files in `supabase/migrations/` in numeric order (`00001` to `00010`). `supabase/complete_supabase_setup.sql` is a retired legacy entry point and intentionally raises an error if executed. Apply only the numbered migrations `00001` through `00011`.

### Before going live

This source package still requires a successful production build and live Supabase migration/integration test. Run `npm install` and `npm run build`, then apply migrations 00001–00010 to a fresh test Supabase project. Disable public sign-ups before creating the first Super Admin from the Supabase Dashboard. Deploy the account-provisioning Edge Function and verify account creation for each permitted role, role-escalation rejection, RLS isolation, payroll acknowledgement, score-edit approvals, staff status changes, Principal appointment, and website publishing before using real school data.


## Staff Management development direction

The current single-school deployment keeps the React/Vite frontend and Supabase backend. Staff recruitment is Super Admin-only. The Principal may assign employee job categories and dashboards, review the operational staff directory, and manage teaching assignments, but cannot create employee accounts or change employment status. See `docs/STAFF_MANAGEMENT_IMPLEMENTATION_PLAN.md` for the phased enhancement scope and acceptance checks.


## Staff Management and offline payroll workflow

- The Super Admin recruits employees and creates their portal accounts. Newly recruited employees start with an unassigned staff category.
- The Principal assigns the employee category from the Staff Management register. Supported categories include Teacher, Cleaner, Driver, Librarian, Laboratory Attendant, Security, Accountant, Bursar, Administrative Officer, Student Administrator, and Finance Admin. The assigned category determines the employee's dashboard and application permissions.
- Finance Admin records salary amounts and pay periods. The application does not move money or connect to a payment gateway. After making payment outside the app, Finance Admin explicitly marks the record as paid.
- The employee sees the salary record in their portal and acknowledges receipt only after actually receiving the payment. The Principal can review the salary register and acknowledgement history.
- Staff and management can exchange messages inside the portal. This is in-app communication and does not require paid email/SMS APIs.

Apply `supabase/migrations/00010_staff_categories_and_offline_payroll.sql` after migrations `00001`–`00009`. Back up the database first. Deploy the updated `create-user-account` Edge Function after applying the migration. The app does not provide a real payment confirmation; "Marked paid" is a management record based on an offline transaction.


## Learning Library and Student Academic Journey

Migration `00011_learning_library_and_student_journey.sql` adds the weekly teacher lesson/resource library, student typed-work submissions and PDF export, searchable student archive, and librarian-moderated student article forum. Teachers publish against their assigned class and subject; students see learning resources for their enrolled class/subjects. Apply migration 00011 after the earlier migrations. See `docs/LEARNING_LIBRARY_AND_STUDENT_JOURNEY.md` for the feature notes and verification steps. The public landing page uses generic school-independent wording; school branding remains configurable inside the authenticated school installation.

### School operations additions

Apply Supabase migrations `00001` through `00012` in numeric order (migration `00012_timetable_and_school_operations.sql` follows `00011`). It adds the Principal-managed timetable with clash prevention, staff duty-roster fields, and indexes for academic history/performance reporting. New screens: School Timetable, Staff Duty Roster, Staff Organogram, Student Academic Journey, and Teacher Class Performance. Timetable data is not pre-populated; the Principal must enter the school's actual periods and venues. Staff roster hours/duties and reporting lines are optional and must be configured from the Principal's roster screen/profile data.

### Cloudflare Workers deployment note

The Cloudflare deployment command builds the Vite app and then runs
`scripts/prepare-cloudflare-deploy.mjs` before Wrangler deploys the `dist` folder.
This removes any `_redirects` file that could conflict with the SPA fallback.
Single-page-app routing is handled by `not_found_handling: "single-page-application"`
in `wrangler.jsonc`; do not add a `public/_redirects` file.

In the Cloudflare dashboard, use `secondary-school-ms` as the root directory,
leave the separate build command empty/`None`, and use this deploy command:

```sh
npm run deploy
```
