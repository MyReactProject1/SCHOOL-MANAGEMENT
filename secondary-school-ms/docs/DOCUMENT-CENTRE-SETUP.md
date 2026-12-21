# Professional Document Centre

The Document Centre is available to Principal and Super Admin roles from the dashboard sidebar.

## Features
- Draft templates for staff appointment, promotion, warning and confirmation letters.
- Student admission letters, transfer certificates, school leaving certificates and good-conduct certificates.
- General official letters with editable text.
- School name/logo/contact details on printouts where configured in School Settings.
- Save documents to the school's Supabase database and search the latest 100 saved records.
- Print using the browser or choose **Save as PDF** in the print dialog.

## Deployment
1. Apply `supabase/migrations/00024_school_document_centre.sql` to the same Supabase project used by this app.
2. Deploy the updated frontend.
3. Sign in as Principal or Super Admin and open **Document Centre**.

No AI, email, SMS, payment, or other paid API is used. The templates are editable starter wording, not legal advice; management should verify every detail and obtain appropriate approval/signatures before issuing a document.
