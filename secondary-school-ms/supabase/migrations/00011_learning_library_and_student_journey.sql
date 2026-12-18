-- Connected learning library, student portfolio and moderated student articles.
create table if not exists public.weekly_learning_resources (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references public.academic_sessions(id) on delete cascade,
 term_id uuid not null references public.academic_terms(id) on delete cascade, class_id uuid not null references public.classes(id) on delete cascade,
 subject_id uuid not null references public.subjects(id) on delete cascade, teacher_id uuid not null references public.profiles(id),
 week_number integer not null check (week_number between 1 and 60), topic text not null, textbook text, reference_details text,
 lesson_notes text, assignment text, file_path text, file_name text, created_at timestamptz not null default now()
);
create table if not exists public.student_work_submissions (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id) on delete cascade,
 session_id uuid not null references public.academic_sessions(id), term_id uuid not null references public.academic_terms(id),
 class_id uuid not null references public.classes(id), subject_id uuid not null references public.subjects(id),
 title text not null, body text not null, submission_number bigint generated always as identity,
 status text not null default 'submitted' check (status in ('submitted','reviewed','returned')),
 teacher_feedback text, marks numeric(6,2), submitted_at timestamptz not null default now(),
 removed_at timestamptz, removed_by uuid references public.profiles(id), removal_reason text, generated_pdf_path text
);
create table if not exists public.library_articles (
 id uuid primary key default gen_random_uuid(), author_student_id uuid not null references public.students(id) on delete cascade,
 category text not null, title text not null, body text not null, status text not null default 'pending' check (status in ('pending','published','removed')),
 submitted_at timestamptz not null default now(), published_at timestamptz, moderated_by uuid references public.profiles(id), moderation_note text
);
create table if not exists public.school_timetable (
 id uuid primary key default gen_random_uuid(), session_id uuid not null references public.academic_sessions(id) on delete cascade,
 term_id uuid references public.academic_terms(id) on delete cascade, class_id uuid not null references public.classes(id) on delete cascade,
 subject_id uuid not null references public.subjects(id) on delete cascade, teacher_id uuid not null references public.profiles(id),
 day_of_week smallint not null check(day_of_week between 1 and 7), period_label text not null, starts_at time not null, ends_at time not null,
 room text, updated_at timestamptz not null default now()
);

alter table public.weekly_learning_resources enable row level security;
alter table public.student_work_submissions enable row level security;
alter table public.library_articles enable row level security;
alter table public.school_timetable enable row level security;

-- Staff can publish resources only for their actual teaching assignment; management controls all academic setup.
create policy "learning resources visible to assigned audience" on public.weekly_learning_resources for select to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('principal','super_admin','student_admin') )
 or exists(select 1 from public.teacher_subject_assignments a where a.teacher_id=auth.uid() and a.class_id=weekly_learning_resources.class_id and a.subject_id=weekly_learning_resources.subject_id and a.session_id=weekly_learning_resources.session_id)
 or exists(select 1 from public.students st join public.student_courses sc on sc.student_id=st.id where st.profile_id=auth.uid() and st.current_class_id=weekly_learning_resources.class_id and sc.subject_id=weekly_learning_resources.subject_id and sc.session_id=weekly_learning_resources.session_id)
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.staff_category='librarian')
);
create policy "assigned teachers and principal publish resources" on public.weekly_learning_resources for insert to authenticated with check (
 teacher_id = auth.uid() and (exists(select 1 from public.teacher_subject_assignments a where a.teacher_id=auth.uid() and a.class_id=weekly_learning_resources.class_id and a.subject_id=weekly_learning_resources.subject_id and a.session_id=weekly_learning_resources.session_id)
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='principal'))
);
create policy "principal or author updates resources" on public.weekly_learning_resources for update to authenticated using (
 teacher_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='principal')
) with check (teacher_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='principal'));

create policy "students and staff read submissions" on public.student_work_submissions for select to authenticated using (
 student_id in (select s.id from public.students s where s.profile_id=auth.uid())
 or exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role in ('principal','student_admin','super_admin') or p.staff_category='librarian'))
 or exists(select 1 from public.teacher_subject_assignments a where a.teacher_id=auth.uid() and a.class_id=student_work_submissions.class_id and a.subject_id=student_work_submissions.subject_id and a.session_id=student_work_submissions.session_id)
);
create policy "students create own submissions" on public.student_work_submissions for insert to authenticated with check (
 student_id in (select s.id from public.students s where s.profile_id=auth.uid())
 and removed_at is null and status='submitted'
 and exists(select 1 from public.student_courses sc where sc.student_id=student_work_submissions.student_id and sc.subject_id=student_work_submissions.subject_id and sc.session_id=student_work_submissions.session_id)
);
create policy "assigned staff review submissions" on public.student_work_submissions for update to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('principal','student_admin'))
 or exists(select 1 from public.teacher_subject_assignments a where a.teacher_id=auth.uid() and a.class_id=student_work_submissions.class_id and a.subject_id=student_work_submissions.subject_id and a.session_id=student_work_submissions.session_id)
) with check (true);
create policy "principal or librarian soft removes archive entries" on public.student_work_submissions for update to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role='principal' or p.staff_category='librarian'))
) with check (removed_at is not null and removed_by=auth.uid());

create policy "published articles visible to students and staff" on public.library_articles for select to authenticated using (
 status='published' or author_student_id in (select s.id from public.students s where s.profile_id=auth.uid())
 or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role in ('principal','librarian','super_admin'))
);
create policy "students submit articles" on public.library_articles for insert to authenticated with check (
 author_student_id in (select s.id from public.students s where s.profile_id=auth.uid()) and status='pending'
);
create policy "librarian principal moderate articles" on public.library_articles for update to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and (p.role='principal' or p.staff_category='librarian'))
) with check (true);

create policy "timetable visible to authenticated users" on public.school_timetable for select to authenticated using (true);
create policy "principal manages timetable" on public.school_timetable for all to authenticated using (
 exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='principal')
) with check (exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='principal'));

-- Private bucket: access is mediated by authenticated application policies and signed downloads.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('learning-resources','learning-resources',false,20971520,array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;
create policy "authenticated upload learning resources" on storage.objects for insert to authenticated with check (bucket_id='learning-resources');
create policy "authenticated read learning resources" on storage.objects for select to authenticated using (bucket_id='learning-resources');
