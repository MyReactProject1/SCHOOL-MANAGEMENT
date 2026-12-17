# Learning Library and Student Academic Journey

This release adds the first integrated Learning Hub:

- Teachers can publish weekly lesson topics, textbook/reference details, notes, assignments and optional PDF/DOC/DOCX resources for their assigned class/subject.
- Students can browse resources made available to their enrolled class and subject.
- Students can type work in the portal and submit it as a locked academic record. A PDF can be generated for viewing/printing with student identity read from the school database.
- Librarian/Principal archive view lists submitted work with student identity and submission timestamp.
- Students can submit articles to a moderated library forum. The librarian or Principal can approve or remove articles.
- Public landing page now uses generic product wording and neutral default school configuration rather than a hardcoded demo school.

## Database setup

Apply migrations in order, including `supabase/migrations/00011_learning_library_and_student_journey.sql`. Create/configure the Supabase project and environment variables using `.env.example` first. The migration creates a private `learning-resources` storage bucket and RLS policies.

## Important implementation notes

- Weekly lesson publishing depends on the existing `teacher_subject_assignments`, `academic_sessions`, `academic_terms`, `classes`, and `subjects` data.
- The term selector currently follows the school's active term (`useAcademicContext`) and the session selector follows the active session. Principal term-count/calendar management remains in Academic Setup.
- Student work is saved as structured text and converted to a PDF on demand; the PDF is not the editable source record.
- Submitted student work is not deletable by students. Archive removal is a soft-removal operation and retains the database record.
- Article publication is moderated; student posts begin in `pending` status.
- This is an initial integrated LMS release, not a claim that every future module (full timetable conflict detection, full academic-journey analytics, staff organogram, email automation) is complete.
- No payment gateway, paid email API, or Resend dependency is introduced.

## Verification

Run `npm install` and `npm run build`, then apply migrations to a non-production Supabase project and test using separate Principal, Teacher, Student, and Librarian accounts. Confirm RLS behavior with real test accounts before production deployment.

## Additional school operations (migration 00012)

- The Principal publishes lesson periods in the School Timetable by academic session, term, class, subject, teacher, weekday, time and venue. Database trigger validation rejects overlapping periods for the same teacher or class. Teachers and students can read only timetable rows relevant to their teaching/form-master assignment or enrolled class; Principal and Super Admin can read the school timetable, while only Principal can manage it.
- Principal's Staff Duty Roster supports department-independent duty descriptions, work days and working hours on staff profiles. The school-wide Staff Organogram groups staff by department/category and displays reporting relationships where configured.
- Students have a My Academic Journey page showing published subject results and attendance history. Teacher Class Performance summarizes published marks for each currently assigned class/subject, while the existing gradebook remains the operational score-entry tool.
- Apply `supabase/migrations/00012_timetable_and_school_operations.sql` after migrations 00001–00011. The profile metadata columns are optional; the roster shows “Not set” until the Principal fills them in. Work-day values are stored as weekday numbers 1–7 (Monday–Sunday).
