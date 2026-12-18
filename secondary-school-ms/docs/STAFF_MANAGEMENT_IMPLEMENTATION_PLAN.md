# Staff Management implementation plan

## Confirmed project decisions

- Deployment model: one school installation, one Supabase project, and one Vercel deployment.
- Preserve the current React 18, Vite, React Router, Tailwind CSS, and Supabase architecture.
- Staff recruitment and staff-account provisioning: Super Admin only. The Principal assigns the job category and associated dashboard after recruitment.
- Principal: operational staff-directory visibility, job-category/dashboard assignment, academic assignments, and read-only access to staff salary records.
- Initial development priority: Staff Management.

## Existing implementation discovered in the source package

- `src/pages/super-admin/SuperAdminDashboard.jsx` contains the employee register, staff onboarding form, employment-status controls, and Principal appointment workflow.
- `supabase/functions/create-user-account/index.ts` validates the caller's JWT and checks that only a Super Admin can provision non-student staff accounts.
- `src/pages/principal/StaffManagement.jsx` contains the Principal's staff directory, historical assignment review, and subject/Form Master assignment navigation. The original page also exposed a staff-creation modal even though the Edge Function rejects Principal staff provisioning.
- `supabase/migrations/00005_staff_salaries_and_suspension.sql` contains the existing staff salary ledger and salary acceptance workflow.
- `supabase/migrations/00007_super_admin_governance.sql` contains employment-status governance and Principal appointment RPCs.
- `supabase/migrations/00009_security_hardening.sql` tightens profile and account-provisioning controls.

## First implementation increment

1. Remove the staff-creation modal and action from the Principal staff page so the interface matches the selected authority model and backend enforcement.
2. Keep staff directory review and academic assignment navigation available to the Principal.
3. Replace the broad `profiles.select('*')` on the Principal staff page with an explicit operational field list.
4. Add visible loading and error states when staff records or review history cannot be loaded.
5. Correct the inactive filter to include non-active employment statuses, including leave and termination.
6. Correct README instructions that previously said the Principal could create staff accounts.

## Next implementation increments

### A. Staff records and onboarding

- Expand employee bio-data and employment records without overloading `profiles`; use a dedicated staff-details table linked one-to-one to `profiles`.
- Capture date of birth only if required, gender only if required, residential/contact details, next of kin, qualifications, department, employment type, hire date, confirmation date, and contract end date.
- Add server-side validation, duplicate staff-ID handling, email normalization, and clear provisioning error messages.
- Add an onboarding checklist and employee document metadata.
- Store private documents in a private Supabase Storage bucket with restrictive policies and short-lived signed URLs.

### B. Employment lifecycle

- Retain the existing Super Admin-only employment-status RPC as the authoritative path.
- Add documented status transitions for active, on leave, suspended, and terminated.
- Preserve status-change history, actor, timestamp, and reason.
- Prevent self-suspension and unsafe changes to the final Super Admin account.
- Ensure terminated or suspended accounts lose access promptly while their historical records remain retained.

### C. Staff attendance and leave

- Define staff attendance records separately from student attendance.
- Add leave types, date ranges, supporting documents, approval state, approver, and resumption date.
- Define who can apply, review, approve, and cancel leave before implementing the workflow.
- Avoid allowing users to approve their own leave requests.

### D. Payroll and sensitive data

- Review salary-table RLS and column-level update permissions before adding payroll features.
- Salary record creation and offline paid marking are restricted to Finance Admin; the Principal has read-only oversight.
- Keep staff salary acknowledgement limited to the staff member's own salary record.
- Future hardening: add unique payroll-period protection, duplicate-run prevention, and reconciliation reports.

### E. Quality and release controls

- Add unit tests for staff form validation and status display.
- Add integration tests for Super Admin provisioning and rejection of Principal staff provisioning.
- Test duplicate email and staff IDs, invalid roles, secondary-role escalation, inactive callers, and first-login password change.
- Test RLS with Super Admin, Principal, Finance Admin, Teacher, and Student sessions.
- Add CI checks for dependency installation, lint/type checks if configured, production build, and tests.
- Back up and test migrations on a disposable Supabase project before production rollout.

## Acceptance criteria for the first increment

- Principal routes contain no staff account creation control or form.
- Super Admin dashboard remains the only staff recruitment interface.
- Edge Function rejects staff provisioning from every non-Super-Admin role.
- Principal can still view permitted staff directory fields and teaching assignment history.
- Principal page does not request all columns from `profiles`.
- Loading and fetch failures are visible and do not silently appear as an empty directory.
- Existing staff, academic assignment, payroll, and Super Admin workflows remain intact. Phase 2 adds job categories, in-app messaging, and the offline salary acknowledgement lifecycle.
- Production build and role-based integration tests pass before release.

## Deployment note

This plan is for a single-school installation. It intentionally does not introduce tenant IDs, cross-school routing, or SaaS tenancy abstractions. The school's production Supabase project and Vercel environment must remain separate from development and test environments.


## Phase 2 implementation direction

The employee lifecycle is split into three authorities:

1. Super Admin recruits the employee and creates their portal login. The initial employee category is `unassigned`.
2. Principal assigns the employee's job category (Teacher, Cleaner, Driver, Librarian, Laboratory Attendant, Security, Accountant, Bursar, Administrative Officer, Student Administrator, or Finance Admin). Each non-teaching category receives a category-specific staff dashboard; Teacher, Student Admin, and Finance Admin retain their corresponding existing module dashboards.
3. Finance Admin records the salary and later marks it paid only after an offline transaction. Staff acknowledge receipt in their portal. Principal can inspect the full salary record and acknowledgement history.

An in-app staff message centre provides direct messages and replies between staff and management. It does not depend on email, SMS, payment gateways, or paid APIs. Acknowledgement is an audit record, not proof of bank settlement.


## Migration and deployment sequence

Apply migration `00010_staff_categories_and_offline_payroll.sql` after `00001`–`00009` on a backed-up test database first. Deploy the updated `create-user-account` Edge Function, then build and test role changes, category-specific dashboards, staff messages, salary assignment, offline paid marking, staff acknowledgement, and Principal read-only oversight before production.
