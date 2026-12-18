# Financial audit trail and offline transaction policy

## What this update adds

- An append-only `financial_audit_events` ledger.
- Database triggers capture INSERT, UPDATE and DELETE events for fee categories, fee structures, invoices, payment records, payment-code workflow records, payroll records and student fee restrictions.
- Each event stores the authenticated actor (when available), timestamp, affected record, action and before/after snapshots.
- Payment-code hashes are excluded from audit snapshots.
- Audit rows cannot be edited or deleted through the application database role.
- Super Admin, Principal and Finance Officer can read the financial audit trail. Only the Super Admin sees the institution-wide owner workspace; role permissions remain enforced by the existing role system.
- Financial Audit Trail screens are linked from the Super Admin, Principal and Finance dashboards.

## Offline-only policy

This project does not connect to a bank, bank transfer API, POS terminal API, payment gateway, webhook or external financial service. Cash, bank transfers, POS transactions and salary disbursements occur offline/outside the application. An authorised Finance Officer manually records the transaction after checking the offline evidence; the Principal approval and student payment-code workflow then records the school's internal confirmation.

The audit log proves who changed the school's record and when. It does not independently prove that cash or a bank transfer occurred. The school should retain teller slips, signed receipts, POS slips or other offline evidence under its normal records policy and enter the reference in the application.

## Apply migration

After migrations 00001–00018, apply:

`supabase/migrations/00019_financial_audit_trail.sql`

## Important review note

The audit trail records every row-level change in the listed finance tables. Database administrators with direct privileged database access can still alter the database outside the normal application controls; keep database-owner credentials restricted and backups enabled.
