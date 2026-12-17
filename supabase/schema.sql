-- Tropem — database schema for Supabase.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Then enable: Authentication → Sign In / Providers → "Allow anonymous sign-ins".

create extension if not exists pgcrypto;

-- Reports of lost animals ---------------------------------------------------
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  species text not null check (species in ('dog','cat','other')),
  breed text not null default '' check (char_length(breed) <= 120),
  description text not null default '' check (char_length(description) <= 2000),
  behaviour text not null default '' check (char_length(behaviour) <= 500),
  photo_urls text[] not null default '{}' check (cardinality(photo_urls) <= 5),
  last_seen_at timestamptz not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  place_label text not null default '' check (char_length(place_label) <= 200),
  status text not null default 'lost' check (status in ('lost','found','closed')),
  alert_radius_km int not null default 3 check (alert_radius_km between 1 and 20)
);

-- Sightings reported by anyone ------------------------------------------------
create table if not exists public.sightings (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  place_label text not null default '' check (char_length(place_label) <= 200),
  certainty text not null check (certainty in ('sure','likely','unsure')),
  note text not null default '' check (char_length(note) <= 1000),
  photo_url text
);
create index if not exists sightings_report_idx on public.sightings(report_id, seen_at desc);

-- Reward pledges (declarations, no money moves through the app) --------------
create table if not exists public.pledges (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount int not null check (amount between 1 and 100000),
  created_at timestamptz not null default now()
);
create index if not exists pledges_report_idx on public.pledges(report_id);

-- Read model used by the app --------------------------------------------------
create or replace view public.reports_view with (security_invoker = true) as
select r.*,
  coalesce((select sum(p.amount) from public.pledges p where p.report_id = r.id), 0) as reward_total,
  (select count(distinct p.user_id) from public.pledges p where p.report_id = r.id) as backers,
  (select count(*) from public.sightings s where s.report_id = r.id) as sightings_count,
  (select max(s.seen_at) from public.sightings s where s.report_id = r.id) as last_sighting_at
from public.reports r;

-- Row level security ------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.sightings enable row level security;
alter table public.pledges enable row level security;

drop policy if exists "reports readable by all" on public.reports;
create policy "reports readable by all" on public.reports for select using (true);
drop policy if exists "owner creates report" on public.reports;
create policy "owner creates report" on public.reports for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "owner updates report" on public.reports;
create policy "owner updates report" on public.reports for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "owner deletes report" on public.reports;
create policy "owner deletes report" on public.reports for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "sightings readable by all" on public.sightings;
create policy "sightings readable by all" on public.sightings for select using (true);
drop policy if exists "anyone signed in reports sighting" on public.sightings;
create policy "anyone signed in reports sighting" on public.sightings for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost'));

drop policy if exists "pledges readable by all" on public.pledges;
create policy "pledges readable by all" on public.pledges for select using (true);
drop policy if exists "anyone signed in pledges" on public.pledges;
create policy "anyone signed in pledges" on public.pledges for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost'));

-- Realtime ----------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.reports, public.sightings, public.pledges;
exception when duplicate_object then null; end $$;

-- Photo storage (public read, each user writes only into their own folder) ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos public read" on storage.objects;
create policy "photos public read" on storage.objects for select using (bucket_id = 'photos');
drop policy if exists "photos own upload" on storage.objects;
create policy "photos own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
