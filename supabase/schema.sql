-- Run once in the Supabase SQL Editor. Safe to run again.
-- New tables: nothing from the old portfolio is changed or removed.

create table if not exists public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.site_content (
  id text primary key check (id = 'main'),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) < 200000),
  updated_at timestamptz not null default now()
);

alter table public.site_admins enable row level security;
alter table public.site_content enable row level security;

create or replace function public.is_site_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.site_admins where user_id = (select auth.uid())); $$;

revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated;

-- Start from no privileges, then grant only what is needed.
revoke all on public.site_admins, public.site_content from anon, authenticated;
grant select on public.site_content to anon, authenticated;
grant insert, update on public.site_content to authenticated;
grant select on public.site_admins to authenticated;

drop policy if exists "admin sees own row" on public.site_admins;
create policy "admin sees own row" on public.site_admins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "anyone reads content" on public.site_content;
create policy "anyone reads content" on public.site_content
  for select to anon, authenticated using (true);

drop policy if exists "admin inserts content" on public.site_content;
create policy "admin inserts content" on public.site_content
  for insert to authenticated with check (public.is_site_admin());

drop policy if exists "admin updates content" on public.site_content;
create policy "admin updates content" on public.site_content
  for update to authenticated using (public.is_site_admin()) with check (public.is_site_admin());

-- Make your login the admin. First create the user in
-- Authentication > Users, then change the email below if you use another one.
insert into public.site_admins (user_id)
select id from auth.users where lower(email) = lower('Kamarothusanjay@gmail.com')
on conflict do nothing;

-- This should return one row. No row means the email above did not match.
select u.email from public.site_admins a join auth.users u on u.id = a.user_id;
