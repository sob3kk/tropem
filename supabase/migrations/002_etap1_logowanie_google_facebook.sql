-- Tropem, stage 1: Google/Facebook sign-in, reward set only by the owner, account deletion.
-- For a database created with the earlier schema.sql. (A new project only needs the current schema.sql.)
-- Run once: Supabase dashboard → SQL Editor → New query → paste → Run.
--
-- WARNING: deletes ALL reports and sightings (the test data from version 0.1).

begin;

-- 1. Clear test data ------------------------------------------------------------
delete from public.sightings;
delete from public.reports;

-- 2. Reward: one amount set by the owner, no pledges from others ------------------
alter table public.reports add column if not exists reward int not null default 0 check (reward between 0 and 100000);

drop view if exists public.reports_view;
drop table if exists public.pledges;

create view public.reports_view with (security_invoker = true) as
select r.*,
  r.reward as reward_total,
  (select count(*) from public.sightings s where s.report_id = r.id) as sightings_count,
  (select max(s.seen_at) from public.sightings s where s.report_id = r.id) as last_sighting_at
from public.reports r;
grant select on public.reports_view to anon, authenticated;

-- 3. Only Google/Facebook accounts may add content (not anonymous sessions) -------
create or replace function public.is_real_user() returns boolean
language sql stable as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false $$;

drop policy if exists "owner creates report" on public.reports;
create policy "owner creates report" on public.reports for insert to authenticated
  with check (owner_id = auth.uid() and public.is_real_user());

drop policy if exists "anyone signed in reports sighting" on public.sightings;
create policy "anyone signed in reports sighting" on public.sightings for insert to authenticated
  with check (user_id = auth.uid() and public.is_real_user()
    and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost'));

drop policy if exists "photos own upload" on storage.objects;
create policy "photos own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_real_user());

drop policy if exists "photos own delete" on storage.objects;
create policy "photos own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- 4. "Usuń konto i dane" ----------------------------------------------------------
-- The app removes the user's photos from Storage first, then calls this.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from public.sightings where user_id = auth.uid();
  delete from public.reports where owner_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

commit;
