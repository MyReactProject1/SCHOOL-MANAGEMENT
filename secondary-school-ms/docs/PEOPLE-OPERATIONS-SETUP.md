# People Operations (no paid API)

This update adds a People Operations workspace for school administrators and staff.

## Included
- Daily staff attendance: administrators can mark present, absent, late or excused and save records by date.
- Leave requests: staff can submit annual, sick, casual, maternity, paternity or other leave requests.
- Leave approvals: principal/super administrator can approve or reject pending requests and optionally add a decision note.
- Printable staff and student ID cards: uses existing school branding, staff IDs/admission numbers and available profile photos. Printing is handled by the browser print dialog.

## Database setup
Apply `supabase/migrations/00023_people_operations.sql` to the Supabase project before using these features. It creates the two tables and their row-level security policies.

## No paid integrations
These features use the existing Supabase database and browser printing. They do not call AI services, payment gateways, SMS providers, email APIs, biometric vendors or other paid third-party APIs. Existing finance screens are left unchanged; this update does not add payment processing or AI functionality.

## Access
- Principal and Super Admin: staff attendance, leave approvals and ID card printing.
- Signed-in staff: submit leave requests and view their own requests.

Staff attendance records are only readable by the relevant staff member and school administrators. Leave requests are only readable by the requester and school administrators. Only school administrators can mark attendance or make leave decisions.
