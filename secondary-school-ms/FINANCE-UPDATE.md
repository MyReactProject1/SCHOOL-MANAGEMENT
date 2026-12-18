# Finance management update

## New Super Admin financial oversight

The Super Admin dashboard now includes a finance summary and a dedicated read-only Finance Records page. The Principal and Finance Officer dashboards use the same financial overview. It includes expected fees for the active academic session, term-by-term expected/received/outstanding amounts, verified student payments, students with balances, outstanding fee categories, and staff payroll totals. Salary is treated as paid only when the staff member acknowledges receipt.

Expected totals use generated invoices plus fee structures multiplied by active students who have not yet been invoiced. When a new fee structure is inserted for a class/session/term, existing invoices are increased and missing student invoices are created automatically.

## Payment verification workflow

1. The Finance Officer selects a student's outstanding invoice and records the amount, method and payment reference.
2. The system generates a unique 10-character one-time code. Only the code hash is stored in the payment-code table; the clear code is displayed once to the Finance Officer and delivered to the student through the private in-app mailbox/message notification.
3. The payment record appears in the Principal's Payment Approvals page.
4. The Principal approves or rejects it. A rejected or unapproved code cannot be redeemed.
5. The student enters the approved code in Student Dashboard → Fees & Receipts.
6. The database verifies that the code belongs to that student, is approved, has not expired or been used, and does not exceed the remaining invoice balance. It then creates the official payment row and updates the invoice amount/status.

This code is an internal school record verification step. It does not independently verify a bank transfer or contact a bank. The Finance Officer must check the actual cash, POS or bank evidence before issuing a code, and the Principal must approve the record.

## Fee account holds

The Finance Officer can apply fee holds to students with outstanding invoices for the active session and term. Students with an active hold are redirected to Fees & Receipts (and can still access messages). A valid code redemption releases the hold once all invoices for that held term are fully settled. The lock operation excludes students with an unexpired payment code awaiting Principal approval or student redemption.

## Database migration

Apply `supabase/migrations/00018_finance_governance_and_payment_codes.sql` after migrations `00001`–`00017`. It also reconciles existing payment rows into invoice balances. Back up the database and test the migration in a staging Supabase project first.

## Verification status

The modified JSX and SQL were reviewed statically, but a full Vite build and live PostgreSQL/Supabase RLS test were not completed. Dependency installation timed out in this environment. Run `npm install` and `npm run build`, then test each workflow using separate Super Admin, Principal, Finance Officer and Student accounts before production deployment.
