-- Phase 3: public website content management. Draft and published data are separate.
create table if not exists public.website_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  is_home boolean not null default false,
  draft_content jsonb not null default '{}'::jsonb,
  published_content jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists website_pages_one_home_idx on public.website_pages(is_home) where is_home = true;

create table if not exists public.website_settings (
  id integer primary key default 1 check (id = 1),
  draft_theme jsonb not null default '{"primary":"#1d4ed8","secondary":"#0f172a","font":"Inter"}'::jsonb,
  published_theme jsonb not null default '{"primary":"#1d4ed8","secondary":"#0f172a","font":"Inter"}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
insert into public.website_settings(id) values (1) on conflict (id) do nothing;

alter table public.website_pages enable row level security;
alter table public.website_settings enable row level security;

drop policy if exists "Super admin manages website pages" on public.website_pages;
create policy "Super admin manages website pages" on public.website_pages
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin' and p.is_active = true))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin' and p.is_active = true));
drop policy if exists "Super admin manages website theme" on public.website_settings;
create policy "Super admin manages website theme" on public.website_settings
  for all to authenticated
  using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin' and p.is_active = true))
  with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'super_admin' and p.is_active = true));

insert into public.website_pages(slug,title,is_home,draft_content,published_content,is_published)
values ('home','Home',true,
'{"sections":[{"id":"hero","type":"hero","visible":true,"eyebrow":"WELCOME TO OUR SCHOOL","heading":"A place to learn, grow and succeed","body":"We are committed to providing quality education and building confident future leaders.","buttonText":"Portal Login"},{"id":"about","type":"text","visible":true,"heading":"About Our School","body":"We nurture curiosity, character and academic excellence in every learner."},{"id":"features","type":"features","visible":true,"heading":"Why Choose Us","items":[{"title":"Academic Excellence","body":"Strong teaching and a supportive learning environment."},{"title":"A Safe Community","body":"A welcoming environment where every learner matters."},{"title":"Parent Partnership","body":"Working together for every student’s success."}]}]}'::jsonb,
'{"sections":[{"id":"hero","type":"hero","visible":true,"eyebrow":"WELCOME TO OUR SCHOOL","heading":"A place to learn, grow and succeed","body":"We are committed to providing quality education and building confident future leaders.","buttonText":"Portal Login"},{"id":"about","type":"text","visible":true,"heading":"About Our School","body":"We nurture curiosity, character and academic excellence in every learner."},{"id":"features","type":"features","visible":true,"heading":"Why Choose Us","items":[{"title":"Academic Excellence","body":"Strong teaching and a supportive learning environment."},{"title":"A Safe Community","body":"A welcoming environment where every learner matters."},{"title":"Parent Partnership","body":"Working together for every student’s success."}]}]}'::jsonb,true)
on conflict (slug) do nothing;

-- Public-facing views expose published columns only; draft content stays private.
create or replace view public.published_website_pages as
  select slug, title, is_home, published_content, published_at
  from public.website_pages where is_published = true;
create or replace view public.published_website_theme as
  select published_theme from public.website_settings where id = 1;
grant select on public.published_website_pages to anon, authenticated;
grant select on public.published_website_theme to anon, authenticated;
