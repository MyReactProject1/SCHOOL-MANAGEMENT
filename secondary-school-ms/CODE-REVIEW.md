# Professional Code Review & Improvement Notes

## Review basis

This review is based on static inspection of the supplied source archive. The original package contains the React 18/Vite frontend, Supabase Edge Function, eight SQL migrations, and the legacy combined setup script. The improvement package adds migration `00009_security_hardening.sql`, hardens account provisioning, updates affected frontend workflows, and documents the deployment changes.

The JavaScript/JSX/TypeScript sources were parsed with the TypeScript transpiler: 66 files parsed with zero syntax errors. This is a syntax check, not a production build. Dependency installation timed out in this environment, so `npm run build`, database migration execution, and live integration tests have not been completed.

## Confirmed issues and changes

| Severity | Finding in original source | Improvement in this package |
|---|---|---|
| Critical | `create-user-account` used the Supabase service-role key without validating the caller's JWT or role. It accepted requested primary/secondary roles and wrote them directly to `profiles`. | The Edge Function now verifies the bearer token, loads the caller's current profile, checks active employment status, and applies a role-specific allowlist. Failed profile provisioning deletes the newly created Auth user. |
| Critical | `handle_new_auth_user()` trusted `raw_user_meta_data.secondary_roles`; `has_role()` treated those values as permissions. | Migration 00009 removes privileged/unsupported secondary roles, adds database constraints, and makes new non-bootstrap profiles start as `student` with no secondary roles. Trusted provisioning assigns staff roles after authorization. |
| Critical | The first account could be claimed by whoever reached public sign-up first on a fresh installation. | The app no longer offers public sign-up. Deployment instructions require public sign-ups to be disabled and the first account to be created by the project owner in Supabase Dashboard. The database bootstrap trigger remains responsible for assigning the first profile `super_admin`. |
| High | Profile visibility allowed ordinary teachers and Student Admins to read the full profile table. A broad self-update policy also allowed users to update columns beyond the password flag; the governance trigger did not protect `secondary_roles`. | Migration 00009 narrows profile visibility, protects secondary roles and account identifiers, revokes browser writes entirely; a database trigger clears `must_change_password` only after Supabase Auth changes the stored password hash. |
| High | Teacher policies allowed broad access to student records, enrolments, student course assignments, attendance, and all staff assignment rows. | Migration 00009 limits teacher roster, enrolment, course, attendance, and assignment reads to assigned classes/subjects and the relevant session. |
| High | Staff could update their own salary row under an RLS policy that did not restrict the columns they could change. | A database trigger now limits staff self-service salary updates to acknowledging or disputing a pending salary record. Amounts and payroll metadata remain read-only to the staff member. |
| High | Teachers could mark approved score-edit requests completed while the update policy did not prevent changing other request/review fields in the same update. | A database trigger now permits only the approved-to-completed status transition by the owning teacher and rejects changes to the approved request payload or Principal review. |
| Medium | Audit-log inserts accepted any `user_id`, allowing one authenticated user to attribute entries to another account. | The insert policy now requires `user_id = auth.uid()`. Principal and Super Admin can read the audit log. Client-created log entries are still not equivalent to tamper-proof server-side audit events. |
| Medium | Public access to the full `school_branding` table exposed report-card stamp/signature URLs along with public colours/logo. | Migration 00009 adds a limited `public_school_branding` view and removes anonymous direct table access. `SchoolContext` uses the limited view when no authenticated session exists. |
| Medium | Auth state handling awaited database work inside `onAuthStateChange` and could apply stale profile/assignment responses during rapid session changes. | Auth state callbacks now return synchronously, stale profile requests are discarded, and sign-in verifies the profile independently. |
| Medium | The Principal staff screen still attempted to suspend/reactivate staff directly even though migration 00007 moved employment governance to the Super Admin. Those updates conflict with the database guard. | The outdated Principal suspension UI and direct profile writes were removed. Employment status remains controlled by the Super Admin portal/RPCs. |

## Application architecture

The existing React component/page/context structure is appropriate for this size of application. The project is organized around:

- Shared layout, navigation, tables, dialogs, badges, and document previews.
- Separate Principal, Super Admin, Teacher, Student Admin, Finance Admin, and Student areas.
- `AuthContext` and `SchoolContext` for session, profile, school settings, and branding.
- Supabase PostgreSQL policies and database functions for authorization and business rules.
- Client-side PDF generation, spreadsheet import/export, and charting.

A rebuild is not currently justified. The safer route is to retain this architecture and strengthen the server-side controls and test coverage.

## Functional coverage observed

- **Super Admin:** staff employment governance, Principal appointment/succession, and public website publishing.
- **Principal:** school configuration, academic sessions/terms, grading, teacher assignments, student course assignment, score-edit approvals, report remarks, staff directory, and audit review.
- **Teacher:** assigned-class/subject dashboard, gradebook, score-edit requests, and Form Master class view.
- **Student Admin:** student registration/directory/profile, promotion, attendance, results, and report-card workflows.
- **Finance Admin:** fee configuration, invoices, payment collection, financial reports, staff payroll, and payslips.
- **Student:** results, attendance, fee information, and announcements.
- **Shared services:** PDF receipts/report cards/payslips, CSV/XLSX import, reusable tables/dialogs, and school branding/settings.

## Deployment changes required

1. Back up the Supabase database.
2. Disable public user sign-ups in Supabase Authentication settings.
3. Apply migrations `00001` through `00009` in order. Do not run `complete_supabase_setup.sql` as an additional setup script; it is a legacy baseline.
4. For a new installation, create the first Auth user from Supabase Dashboard → Authentication → Users → Add user after the migrations are applied.
5. For an existing installation with a legacy Principal but no Super Admin, review `supabase/manual/upgrade_existing_principal_to_super_admin.sql`, replace its email placeholder, and run it once as the project owner.
6. Deploy `supabase/functions/create-user-account/` and ensure the Supabase Edge Function has its server-side `SUPABASE_SERVICE_ROLE_KEY` secret. Never place this key in a `VITE_` variable.
7. Run `npm install` and `npm run build` in the project root.

## Required acceptance tests

| Test actor | Expected result |
|---|---|
| Anonymous visitor | Cannot create an account or read profile records. Can read only the limited public branding view and public school information. |
| Student | Can read their own profile, results, attendance, and fees; cannot read other students or staff profiles. Announcement audience filtering remains a follow-up item. |
| Teacher | Can read their assigned classes/subjects and the associated student roster only; cannot create staff accounts or assign themselves roles. |
| Student Admin | Can manage student records and provision student accounts only. Cannot provision staff or grant secondary roles. |
| Finance Admin | Can use finance workflows and staff payroll views; cannot alter another user's profile authority. |
| Principal | Can manage academic operations and provision permitted staff/student accounts; cannot change employment authority through direct profile writes. |
| Super Admin | Can manage staff employment status and Principal succession through protected RPCs; cannot be self-assigned through public metadata. |
| Staff member | Can acknowledge/dispute a pending payslip but cannot change salary amounts, references, or payroll metadata. |
| Teacher with approved score edit | Can mark their own approved request completed without changing the proposal or Principal review. |
| Public website visitor | Can read published website content and public branding only; draft website content and private branding fields remain unavailable. |

## Remaining production blockers / follow-up work

- **Build not verified:** dependency installation timed out in this environment. Run the production build in a network-enabled development environment or CI.
- **SQL not executed:** migration 00009 must be tested against a fresh Supabase project and a copy of any existing production database before rollout.
- **Edge Function not deployed:** deploy it and test authorized and unauthorized callers with real JWTs.
- **Announcement audience filtering remains incomplete:** the `announcements.target_audience` field is not enforced by the current RLS policy or student announcement query. All authenticated users can currently read announcement rows. Do not rely on that column to hide staff-only notices until audience-specific database policies and UI tests are added.
- **Finance data minimization needs another pass:** Finance Admin retains broad read access to student rows and staff profiles for billing/payroll workflows. Confirm the exact columns the finance screens need and replace broad reads with purpose-specific views where practical.
- **Storage security needs a dedicated pass:** `ImageUploader` assumes `school-assets` and `student-photos` buckets and calls `getPublicUrl()`. The uploader now rejects non-JPG/PNG/WebP files and files over 5 MB in the browser, but no bucket creation or storage-object policies are defined in the supplied migrations. Client checks are not a security boundary. Student photos should be treated as sensitive personal data; configure server-side MIME/size limits and upload authorization, and migrate student photos to a private bucket with signed URLs before enabling them for production.
- **Academic workflow QA:** test score calculations, grade boundaries, score locking, report-card generation, promotion, attendance, and CSV/XLSX imports using realistic test data.
- **Finance workflow QA:** test invoice totals, payment/receipt creation, immutable payment history, payroll creation, acknowledgement, and financial reports end-to-end.
- **Operational hardening:** add automated unit/integration tests, CI build checks, database backup/restore drills, error monitoring, and documented incident recovery.
- **Single-school deployment model:** the README describes one Supabase project per school. This is not a multi-tenant database; do not combine schools into one project without a separate tenant-isolation redesign.

## Overall conclusion

The source has a useful modular foundation and substantial school workflows. The most serious original weaknesses were in account provisioning and the way database roles were trusted. This improvement package closes several of those high-impact paths and tightens selected data-access rules. It should be treated as a security-hardening release candidate, not as a certified production release, until the migration, Edge Function, storage configuration, and role-by-role acceptance tests pass in a staging Supabase project.
