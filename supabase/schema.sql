-- Tropem — database schema for Supabase.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Then switch on Google and Facebook in Authentication → Sign In / Providers (see README).
-- Upgrading a database made with an older version? Run the files in supabase/migrations instead.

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
  alert_radius_km int not null default 3 check (alert_radius_km between 1 and 20),
  -- Reward offered by the owner (0 = none). A declaration only: no money moves through the app.
  reward int not null default 0 check (reward between 0 and 100000)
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

-- Read model used by the app --------------------------------------------------
create or replace view public.reports_view with (security_invoker = true) as
select r.*,
  r.reward as reward_total,
  (select count(*) from public.sightings s where s.report_id = r.id) as sightings_count,
  (select max(s.seen_at) from public.sightings s where s.report_id = r.id) as last_sighting_at
from public.reports r;

-- Row level security ------------------------------------------------------------
alter table public.reports enable row level security;
alter table public.sightings enable row level security;

drop policy if exists "reports readable by all" on public.reports;
create policy "reports readable by all" on public.reports for select using (true);
-- Only Google/Facebook accounts may add content (not anonymous sessions).
create or replace function public.is_real_user() returns boolean
language sql stable as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false $$;

drop policy if exists "owner creates report" on public.reports;
create policy "owner creates report" on public.reports for insert to authenticated with check (owner_id = auth.uid() and public.is_real_user());
drop policy if exists "owner updates report" on public.reports;
create policy "owner updates report" on public.reports for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "owner deletes report" on public.reports;
create policy "owner deletes report" on public.reports for delete to authenticated using (owner_id = auth.uid());

drop policy if exists "sightings readable by all" on public.sightings;
create policy "sightings readable by all" on public.sightings for select using (true);
drop policy if exists "anyone signed in reports sighting" on public.sightings;
create policy "anyone signed in reports sighting" on public.sightings for insert to authenticated
  with check (user_id = auth.uid() and public.is_real_user()
    and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost'));

-- Realtime ----------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.reports, public.sightings;
exception when duplicate_object then null; end $$;

-- Photo storage (public read, each user writes only into their own folder) ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos public read" on storage.objects;
create policy "photos public read" on storage.objects for select using (bucket_id = 'photos');
drop policy if exists "photos own upload" on storage.objects;
create policy "photos own upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text and public.is_real_user());
drop policy if exists "photos own delete" on storage.objects;
create policy "photos own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);

-- =========================================================================================
-- "Mam go!", chat, blocking and notifications (stage 2)
-- =========================================================================================

-- Public first names ------------------------------------------------------------------
-- Only the first name from Google/Facebook is shown to the other person in a chat. E-mail stays private.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default ''
);
alter table public.profiles enable row level security;
drop policy if exists "profiles readable when signed in" on public.profiles;
create policy "profiles readable when signed in" on public.profiles for select to authenticated using (true);

create or replace function public.first_name(meta jsonb) returns text
language sql immutable as $$
  select left(split_part(trim(coalesce(meta ->> 'full_name', meta ->> 'name', '')), ' ', 1), 40)
$$;

create or replace function public.on_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name) values (new.id, public.first_name(new.raw_user_meta_data))
  on conflict (id) do update set name = excluded.name;
  return new;
end $$;
drop trigger if exists tropem_new_user on auth.users;
create trigger tropem_new_user after insert or update of raw_user_meta_data on auth.users
  for each row execute function public.on_new_user();
insert into public.profiles (id, name) select id, public.first_name(raw_user_meta_data) from auth.users
  on conflict (id) do update set name = excluded.name;

-- "Mam go!": someone says they have the animal, with a fresh photo --------------------------
create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  finder_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  photo_url text not null check (char_length(photo_url) <= 500),
  note text not null default '' check (char_length(note) <= 500),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','blocked'))
);
create index if not exists claims_report_idx on public.claims(report_id);
create index if not exists claims_finder_idx on public.claims(finder_id);
-- One open claim per person per animal.
create unique index if not exists claims_one_open on public.claims(report_id, finder_id) where status in ('pending','accepted');

-- Chat messages, one conversation per accepted claim --------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.claims(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  body text not null default '' check (char_length(body) <= 2000),
  photo_url text check (char_length(photo_url) <= 500),
  check (char_length(trim(body)) > 0 or photo_url is not null)
);
create index if not exists messages_claim_idx on public.messages(claim_id, created_at);

-- Blocks and abuse reports (reviewed on the admin page in stage 4) ------------------------
create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);
create table if not exists public.abuse_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_id uuid references auth.users(id) on delete set null,
  claim_id uuid references public.claims(id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 500)
);

-- Notifications shown under the bell ------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  kind text not null check (kind in ('claim','claim_accepted','claim_rejected','message','sighting')),
  report_id uuid references public.reports(id) on delete cascade,
  claim_id uuid references public.claims(id) on delete cascade,
  report_name text not null default '',
  actor_name text not null default ''
);
create index if not exists notifications_user_idx on public.notifications(user_id, created_at desc);

-- Who is in a claim's conversation ------------------------------------------------------
create or replace function public.claim_owner(c uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.owner_id from public.claims cl join public.reports r on r.id = cl.report_id where cl.id = c
$$;

create or replace function public.in_claim(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.claims cl join public.reports r on r.id = cl.report_id
    where cl.id = c and auth.uid() in (cl.finder_id, r.owner_id)
  )
$$;

-- Read model ------------------------------------------------------------------------------
create or replace view public.claims_view with (security_invoker = true) as
select c.*,
  r.owner_id, r.name as report_name, r.species, r.status as report_status, r.photo_urls[1] as report_photo,
  coalesce(fp.name, '') as finder_name, coalesce(op.name, '') as owner_name,
  (select max(m.created_at) from public.messages m where m.claim_id = c.id) as last_message_at
from public.claims c
join public.reports r on r.id = c.report_id
left join public.profiles fp on fp.id = c.finder_id
left join public.profiles op on op.id = r.owner_id;
grant select on public.claims_view to authenticated;

-- Row level security ----------------------------------------------------------------------
alter table public.claims enable row level security;
alter table public.messages enable row level security;
alter table public.blocks enable row level security;
alter table public.abuse_reports enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "claims visible to finder and owner" on public.claims;
create policy "claims visible to finder and owner" on public.claims for select to authenticated
  using (finder_id = auth.uid() or public.claim_owner(id) = auth.uid());

-- The finder cannot claim their own animal, a closed report, or one whose owner blocked them.
drop policy if exists "finder creates claim" on public.claims;
create policy "finder creates claim" on public.claims for insert to authenticated
  with check (
    finder_id = auth.uid() and public.is_real_user() and status = 'pending'
    and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost' and r.owner_id <> auth.uid()
      and not exists (select 1 from public.blocks b where b.blocker_id = r.owner_id and b.blocked_id = auth.uid()))
  );

drop policy if exists "messages visible in own chats" on public.messages;
create policy "messages visible in own chats" on public.messages for select to authenticated
  using (public.in_claim(claim_id));

-- Writing only in an accepted chat of a report still being searched. The owner's first message is
-- sent by accept_claim, so the finder can never write first.
drop policy if exists "participants write in open chat" on public.messages;
create policy "participants write in open chat" on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid() and public.is_real_user() and public.in_claim(claim_id)
    and exists (select 1 from public.claims c join public.reports r on r.id = c.report_id
      where c.id = claim_id and c.status = 'accepted' and r.status = 'lost')
  );

drop policy if exists "own notifications" on public.notifications;
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists "mark own notifications read" on public.notifications;
create policy "mark own notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- blocks and abuse_reports: no direct access; only through report_claim() below.

-- Owner's answer to a claim ---------------------------------------------------------------
create or replace function public.accept_claim(p_claim uuid, p_message text) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select cl.*, r.owner_id, r.status as report_status into c
    from public.claims cl join public.reports r on r.id = cl.report_id where cl.id = p_claim for update of cl;
  if not found or c.owner_id <> auth.uid() then raise exception 'not your report'; end if;
  if c.status <> 'pending' then raise exception 'already answered'; end if;
  if c.report_status <> 'lost' then raise exception 'report closed'; end if;
  if char_length(trim(coalesce(p_message, ''))) = 0 or char_length(p_message) > 2000 then raise exception 'empty message'; end if;
  -- Message first, while the claim is still pending, so the finder gets one "accepted" notification, not two.
  insert into public.messages (claim_id, sender_id, body) values (p_claim, auth.uid(), trim(p_message));
  update public.claims set status = 'accepted' where id = p_claim;
end $$;

create or replace function public.reject_claim(p_claim uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.claims set status = 'rejected'
   where id = p_claim and status = 'pending' and public.claim_owner(p_claim) = auth.uid();
  if not found then raise exception 'cannot reject'; end if;
end $$;

-- "Zgłoś / zablokuj" from either side of a claim.
create or replace function public.report_claim(p_claim uuid, p_reason text, p_block boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_finder uuid; v_other uuid;
begin
  select r.owner_id, cl.finder_id into v_owner, v_finder
    from public.claims cl join public.reports r on r.id = cl.report_id where cl.id = p_claim;
  if auth.uid() is null or auth.uid() not in (v_owner, v_finder) then raise exception 'not in this chat'; end if;
  v_other := case when auth.uid() = v_owner then v_finder else v_owner end;
  insert into public.abuse_reports (reporter_id, reported_id, claim_id, reason)
    values (auth.uid(), v_other, p_claim, left(coalesce(nullif(trim(p_reason), ''), 'bez powodu'), 500));
  if p_block then
    insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), v_other) on conflict do nothing;
    update public.claims set status = 'blocked' where id = p_claim;
  end if;
end $$;

revoke all on function public.accept_claim(uuid, text) from public, anon;
revoke all on function public.reject_claim(uuid) from public, anon;
revoke all on function public.report_claim(uuid, text, boolean) from public, anon;
grant execute on function public.accept_claim(uuid, text) to authenticated;
grant execute on function public.reject_claim(uuid) to authenticated;
grant execute on function public.report_claim(uuid, text, boolean) to authenticated;

-- Notifications, written by triggers ------------------------------------------------------
create or replace function public.notify(p_user uuid, p_kind text, p_report uuid, p_claim uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_report text; v_actor text;
begin
  if p_user is null or p_user = p_actor then return; end if;
  select name into v_report from public.reports where id = p_report;
  select name into v_actor from public.profiles where id = p_actor;
  -- One unread "new message" entry per chat, moved to the top, instead of one per message.
  if p_kind = 'message' then
    update public.notifications set created_at = now(), actor_name = coalesce(v_actor, '')
     where user_id = p_user and kind = 'message' and claim_id = p_claim and read_at is null;
    if found then return; end if;
  end if;
  insert into public.notifications (user_id, kind, report_id, claim_id, report_name, actor_name)
    values (p_user, p_kind, p_report, p_claim, coalesce(v_report, ''), coalesce(v_actor, ''));
end $$;
revoke all on function public.notify(uuid, text, uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.on_claim_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify(public.claim_owner(new.id), 'claim', new.report_id, new.id, new.finder_id);
  elsif new.status <> old.status and new.status in ('accepted', 'rejected') then
    perform public.notify(new.finder_id, 'claim_' || new.status, new.report_id, new.id, public.claim_owner(new.id));
  end if;
  return new;
end $$;
drop trigger if exists tropem_claim_change on public.claims;
create trigger tropem_claim_change after insert or update of status on public.claims
  for each row execute function public.on_claim_change();

create or replace function public.on_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select cl.finder_id, cl.report_id, cl.status, r.owner_id into c
    from public.claims cl join public.reports r on r.id = cl.report_id where cl.id = new.claim_id;
  if c.status = 'accepted' then
    perform public.notify(case when new.sender_id = c.owner_id then c.finder_id else c.owner_id end,
      'message', c.report_id, new.claim_id, new.sender_id);
  end if;
  return new;
end $$;
drop trigger if exists tropem_message on public.messages;
create trigger tropem_message after insert on public.messages
  for each row execute function public.on_message();

create or replace function public.on_sighting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify((select owner_id from public.reports where id = new.report_id), 'sighting', new.report_id, null, new.user_id);
  return new;
end $$;
drop trigger if exists tropem_sighting on public.sightings;
create trigger tropem_sighting after insert on public.sightings
  for each row execute function public.on_sighting();

-- Realtime --------------------------------------------------------------------------------
do $$ begin
  alter publication supabase_realtime add table public.claims, public.messages, public.notifications;
exception when duplicate_object then null; end $$;

-- Account deletion also removes claims (and with them chats) the user started ---------------
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from public.claims where finder_id = auth.uid();
  delete from public.sightings where user_id = auth.uid();
  delete from public.reports where owner_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ==========================================================================================
-- "Znalazłem" and "To mój!" (stage 3)
-- ==========================================================================================
-- Kind of post ------------------------------------------------------------------------------
alter table public.reports add column if not exists kind text not null default 'lost';
do $$ begin
  alter table public.reports add constraint reports_kind_check check (kind in ('lost','found'));
exception when duplicate_object then null; end $$;
-- A found animal carries no reward.
do $$ begin
  alter table public.reports add constraint reports_found_no_reward check (kind = 'lost' or reward = 0);
exception when duplicate_object then null; end $$;
create index if not exists reports_kind_idx on public.reports(kind, created_at desc);

-- Where a found animal was picked up is kept only to about 100 m (the list shows the street, not the spot),
-- and a post cannot change its kind later.
create or replace function public.on_report_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.kind <> old.kind then raise exception 'kind cannot change'; end if;
  if new.kind = 'found' then
    new.lat := round(new.lat::numeric, 3);
    new.lng := round(new.lng::numeric, 3);
  end if;
  return new;
end $$;
drop trigger if exists tropem_report_write on public.reports;
create trigger tropem_report_write before insert or update on public.reports
  for each row execute function public.on_report_write();
update public.reports set lat = round(lat::numeric, 3), lng = round(lng::numeric, 3) where kind = 'found';

-- The read model picks up the new column (a view keeps the columns it had when it was made).
drop view if exists public.reports_view;
create view public.reports_view with (security_invoker = true) as
select r.*,
  r.reward as reward_total,
  (select count(*) from public.sightings s where s.report_id = r.id) as sightings_count,
  (select max(s.seen_at) from public.sightings s where s.report_id = r.id) as last_sighting_at
from public.reports r;
grant select on public.reports_view to anon, authenticated;

-- Sightings only for lost animals ---------------------------------------------------------
drop policy if exists "anyone signed in reports sighting" on public.sightings;
create policy "anyone signed in reports sighting" on public.sightings for insert to authenticated
  with check (user_id = auth.uid() and public.is_real_user()
    and exists (select 1 from public.reports r where r.id = report_id and r.status = 'lost' and r.kind = 'lost'));

-- Claims and notifications know which kind of post they are about ---------------------------
create or replace view public.claims_view with (security_invoker = true) as
select c.*,
  r.owner_id, r.name as report_name, r.species, r.status as report_status, r.photo_urls[1] as report_photo,
  coalesce(fp.name, '') as finder_name, coalesce(op.name, '') as owner_name,
  (select max(m.created_at) from public.messages m where m.claim_id = c.id) as last_message_at,
  r.kind as report_kind
from public.claims c
join public.reports r on r.id = c.report_id
left join public.profiles fp on fp.id = c.finder_id
left join public.profiles op on op.id = r.owner_id;
grant select on public.claims_view to authenticated;

alter table public.notifications add column if not exists report_kind text not null default 'lost';

create or replace function public.notify(p_user uuid, p_kind text, p_report uuid, p_claim uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_report text; v_kind text; v_actor text;
begin
  if p_user is null or p_user = p_actor then return; end if;
  select name, kind into v_report, v_kind from public.reports where id = p_report;
  select name into v_actor from public.profiles where id = p_actor;
  -- One unread "new message" entry per chat, moved to the top, instead of one per message.
  if p_kind = 'message' then
    update public.notifications set created_at = now(), actor_name = coalesce(v_actor, '')
     where user_id = p_user and kind = 'message' and claim_id = p_claim and read_at is null;
    if found then return; end if;
  end if;
  insert into public.notifications (user_id, kind, report_id, claim_id, report_name, report_kind, actor_name)
    values (p_user, p_kind, p_report, p_claim, coalesce(v_report, ''), coalesce(v_kind, 'lost'), coalesce(v_actor, ''));
end $$;
revoke all on function public.notify(uuid, text, uuid, uuid, uuid) from public, anon, authenticated;


-- ==========================================================================================
-- Editing, weekly question, hiding sightings, limits, abuse reports and moderation (stage 4)
-- Make yourself a moderator afterwards: insert into public.admins (user_id) values ('<your-user-id>');
-- ==========================================================================================
-- Moderators ----------------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
-- No direct access: is_admin() below answers for the signed-in user only.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- Blocked accounts: they can still read and delete their data, but cannot add anything --------
create table if not exists public.banned_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  reason text not null default '',
  auto boolean not null default false
);
alter table public.banned_users enable row level security;

-- Every insert policy already calls is_real_user(); it now also refuses blocked accounts.
create or replace function public.is_real_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
    and not exists (select 1 from public.banned_users where user_id = auth.uid())
$$;

create or replace function public.am_i_banned() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.banned_users where user_id = auth.uid())
$$;
grant execute on function public.am_i_banned() to authenticated;

-- New columns ----------------------------------------------------------------------------------
-- confirmed_at: the author last said "Dalej szukam". After 7 days we ask again; after 3 more days
--               without an answer the post is hidden from the map and the list until restored.
-- status_at:    when the status last changed (a found animal stays on the map for 12 h after it).
-- mod_hidden:   hidden by moderation (automatically after 3 reports, or by a moderator).
alter table public.reports add column if not exists confirmed_at timestamptz not null default now();
alter table public.reports add column if not exists status_at timestamptz not null default now();
alter table public.reports add column if not exists checkin_sent_at timestamptz;
alter table public.reports add column if not exists checkin_emailed_at timestamptz;
alter table public.reports add column if not exists mod_hidden boolean not null default false;

-- hidden:     the animal's owner hid this sighting (e.g. a joke or a mistake).
alter table public.sightings add column if not exists hidden boolean not null default false;
alter table public.sightings add column if not exists mod_hidden boolean not null default false;

-- What the author may change, and what only the server sets ------------------------------------
-- Server functions below switch this on for their own transaction; nothing a visitor can call sets it.
create or replace function public.is_system() returns boolean
language sql stable as $$
  select coalesce(current_setting('tropem.system', true), '') = 'on' or coalesce(auth.role(), '') = 'service_role'
$$;

create or replace function public.on_report_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and public.is_system() then
    null; -- set by the server itself (weekly question, automatic hiding)
  elsif tg_op = 'UPDATE' then
    if new.kind <> old.kind then raise exception 'kind cannot change'; end if;
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
    new.checkin_sent_at := old.checkin_sent_at;
    new.checkin_emailed_at := old.checkin_emailed_at;
    if new.status <> old.status then new.status_at := now(); else new.status_at := old.status_at; end if;
    -- "Dalej szukam" (any change of confirmed_at) always means: now.
    if new.confirmed_at is distinct from old.confirmed_at then new.confirmed_at := now(); end if;
    if not public.is_admin() then new.mod_hidden := old.mod_hidden; end if;
  else
    new.confirmed_at := now();
    new.status_at := now();
    new.checkin_sent_at := null;
    new.checkin_emailed_at := null;
    new.mod_hidden := false;
  end if;
  if new.kind = 'found' then
    new.lat := round(new.lat::numeric, 3);
    new.lng := round(new.lng::numeric, 3);
  end if;
  return new;
end $$;
drop trigger if exists tropem_report_write on public.reports;
create trigger tropem_report_write before insert or update on public.reports
  for each row execute function public.on_report_write();

-- Posts hidden by moderation are seen only by their author and moderators.
drop policy if exists "reports readable by all" on public.reports;
create policy "reports readable by all" on public.reports for select
  using (not mod_hidden or owner_id = auth.uid() or public.is_admin());

-- Hidden sightings are seen only by the animal's owner, the person who sent them, and moderators.
create or replace function public.report_owner(p_report uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select owner_id from public.reports where id = p_report
$$;
drop policy if exists "sightings readable by all" on public.sightings;
create policy "sightings readable by all" on public.sightings for select
  using ((not hidden and not mod_hidden) or user_id = auth.uid() or public.report_owner(report_id) = auth.uid() or public.is_admin());

-- Read model: counts only visible sightings.
drop view if exists public.reports_view;
create view public.reports_view with (security_invoker = true) as
select r.*,
  r.reward as reward_total,
  (select count(*) from public.sightings s where s.report_id = r.id and not s.hidden and not s.mod_hidden) as sightings_count,
  (select max(s.seen_at) from public.sightings s where s.report_id = r.id and not s.hidden and not s.mod_hidden) as last_sighting_at
from public.reports r;
grant select on public.reports_view to anon, authenticated;

-- The owner hides or shows a sighting on their own animal.
create or replace function public.set_sighting_hidden(p_sighting uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.sightings s set hidden = p_hidden
   where s.id = p_sighting and public.report_owner(s.report_id) = auth.uid();
  if not found then raise exception 'not your report'; end if;
end $$;
revoke all on function public.set_sighting_hidden(uuid, boolean) from public, anon;
grant execute on function public.set_sighting_hidden(uuid, boolean) to authenticated;

-- At most 5 sightings per hour per account -----------------------------------------------------
create or replace function public.on_sighting_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.sightings where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'sighting limit';
  end if;
  return new;
end $$;
drop trigger if exists tropem_sighting_limit on public.sightings;
create trigger tropem_sighting_limit before insert on public.sightings
  for each row execute function public.on_sighting_limit();

-- Weekly question "Dalej szukasz?" ------------------------------------------------------------------
do $$ begin
  alter table public.notifications drop constraint if exists notifications_kind_check;
  alter table public.notifications add constraint notifications_kind_check
    check (kind in ('claim','claim_accepted','claim_rejected','message','sighting','checkin'));
end $$;

-- Asks every author whose open post was last confirmed over 7 days ago, once per week.
create or replace function public.create_checkins() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    select id, owner_id, name, kind from public.reports
     where status = 'lost' and not mod_hidden and confirmed_at < now() - interval '7 days'
       and (checkin_sent_at is null or checkin_sent_at < confirmed_at)
  loop
    perform set_config('tropem.system', 'on', true);
    insert into public.notifications (user_id, kind, report_id, report_name, report_kind)
      values (r.owner_id, 'checkin', r.id, r.name, r.kind);
    update public.reports set checkin_sent_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.create_checkins() from public, anon, authenticated;

-- Runs every day at 9:00 UTC (needs the pg_cron extension, which Supabase offers).
create extension if not exists pg_cron;
do $$ begin
  perform cron.unschedule('tropem-checkins') where exists (select 1 from cron.job where jobname = 'tropem-checkins');
  perform cron.schedule('tropem-checkins', '0 9 * * *', 'select public.create_checkins()');
end $$;

-- "Zgłoś nadużycie" on posts and sightings, with automatic hiding and blocking ---------------------
alter table public.abuse_reports add column if not exists report_id uuid references public.reports(id) on delete cascade;
alter table public.abuse_reports add column if not exists sighting_id uuid references public.sightings(id) on delete cascade;
alter table public.abuse_reports add column if not exists resolved_at timestamptz;
create unique index if not exists abuse_once_per_report on public.abuse_reports(reporter_id, report_id) where report_id is not null;
create unique index if not exists abuse_once_per_sighting on public.abuse_reports(reporter_id, sighting_id) where sighting_id is not null;

-- 3 people report the same post or sighting → it is hidden until a moderator looks at it.
-- 5 people report the same account (anything, chats included) → the account is blocked until a moderator decides.
create or replace function public.auto_moderate(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  if (select count(distinct reporter_id) from public.abuse_reports where reported_id = p_user and resolved_at is null) >= 5 then
    insert into public.banned_users (user_id, reason, auto) values (p_user, 'automatycznie: 5 zgłoszeń od różnych osób', true)
      on conflict do nothing;
  end if;
end $$;
revoke all on function public.auto_moderate(uuid) from public, anon, authenticated;

create or replace function public.report_content(p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_author uuid; v_report uuid;
begin
  if auth.uid() is null or not public.is_real_user() then raise exception 'not signed in'; end if;
  if p_kind = 'report' then
    select owner_id, id into v_author, v_report from public.reports where id = p_id;
  elsif p_kind = 'sighting' then
    select user_id, report_id into v_author, v_report from public.sightings where id = p_id;
  else
    raise exception 'unknown kind';
  end if;
  if v_author is null then raise exception 'not found'; end if;
  if v_author = auth.uid() then raise exception 'own content'; end if;
  insert into public.abuse_reports (reporter_id, reported_id, report_id, sighting_id, reason)
    values (auth.uid(), v_author, case when p_kind = 'report' then p_id end, case when p_kind = 'sighting' then p_id end,
            left(coalesce(nullif(trim(p_reason), ''), 'bez powodu'), 500))
    on conflict do nothing;
  perform set_config('tropem.system', 'on', true);
  if p_kind = 'report' and (select count(*) from public.abuse_reports where report_id = p_id and resolved_at is null) >= 3 then
    update public.reports set mod_hidden = true where id = p_id;
  elsif p_kind = 'sighting' and (select count(*) from public.abuse_reports where sighting_id = p_id and resolved_at is null) >= 3 then
    update public.sightings set mod_hidden = true where id = p_id;
  end if;
  perform public.auto_moderate(v_author);
end $$;
revoke all on function public.report_content(text, uuid, text) from public, anon;
grant execute on function public.report_content(text, uuid, text) to authenticated;

-- Chat reports count towards blocking the account as well.
create or replace function public.report_claim(p_claim uuid, p_reason text, p_block boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_finder uuid; v_other uuid;
begin
  select r.owner_id, cl.finder_id into v_owner, v_finder
    from public.claims cl join public.reports r on r.id = cl.report_id where cl.id = p_claim;
  if auth.uid() is null or auth.uid() not in (v_owner, v_finder) then raise exception 'not in this chat'; end if;
  v_other := case when auth.uid() = v_owner then v_finder else v_owner end;
  insert into public.abuse_reports (reporter_id, reported_id, claim_id, reason)
    values (auth.uid(), v_other, p_claim, left(coalesce(nullif(trim(p_reason), ''), 'bez powodu'), 500));
  if p_block then
    insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), v_other) on conflict do nothing;
    update public.claims set status = 'blocked' where id = p_claim;
  end if;
  perform public.auto_moderate(v_other);
end $$;

-- Moderation page -----------------------------------------------------------------------------------
-- One row per reported thing, with what a moderator needs to decide.
create or replace function public.moderation_queue()
returns table (
  target_kind text, target_id uuid, report_id uuid, created_at timestamptz, reasons text[], reporters int,
  author_id uuid, author_name text, author_reports int, author_banned boolean,
  title text, body text, photo_url text, hidden boolean
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not a moderator'; end if;
  return query
  with open as (
    select a.*,
      case when a.report_id is not null then 'report' when a.sighting_id is not null then 'sighting' else 'claim' end as tk,
      coalesce(a.report_id, a.sighting_id, a.claim_id) as tid
    from public.abuse_reports a where a.resolved_at is null
  ), grouped as (
    select tk, tid, max(o.created_at) as last_at, array_agg(o.reason order by o.created_at desc) as reasons,
      count(distinct o.reporter_id)::int as reporters, (array_agg(o.reported_id))[1] as author
    from open o group by tk, tid
  )
  select g.tk, g.tid,
    case g.tk when 'report' then g.tid when 'sighting' then s.report_id else c.report_id end,
    g.last_at, g.reasons, g.reporters, g.author, coalesce(p.name, ''),
    (select count(distinct a2.reporter_id)::int from public.abuse_reports a2 where a2.reported_id = g.author and a2.resolved_at is null),
    exists (select 1 from public.banned_users b where b.user_id = g.author),
    case g.tk when 'report' then r.name when 'sighting' then 'Widzenie: ' || coalesce(sr.name, '') else 'Rozmowa: ' || coalesce(cr.name, '') end,
    case g.tk when 'report' then r.description when 'sighting' then s.place_label || ' — ' || s.note
      else (select string_agg(m.body, ' / ' order by m.created_at desc) from (select body, created_at from public.messages where claim_id = g.tid order by created_at desc limit 5) m) end,
    case g.tk when 'report' then r.photo_urls[1] when 'sighting' then s.photo_url else c.photo_url end,
    case g.tk when 'report' then r.mod_hidden when 'sighting' then s.mod_hidden else c.status = 'blocked' end
  from grouped g
  left join public.reports r on g.tk = 'report' and r.id = g.tid
  left join public.sightings s on g.tk = 'sighting' and s.id = g.tid
  left join public.reports sr on sr.id = s.report_id
  left join public.claims c on g.tk = 'claim' and c.id = g.tid
  left join public.reports cr on cr.id = c.report_id
  left join public.profiles p on p.id = g.author
  order by g.last_at desc;
end $$;

-- "Zostaw" (keep and show again) or "Usuń" (delete the post or sighting, close the chat).
create or replace function public.moderate(p_kind text, p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not a moderator'; end if;
  if p_action not in ('keep', 'remove') then raise exception 'unknown action'; end if;
  update public.abuse_reports set resolved_at = now()
   where resolved_at is null and case p_kind when 'report' then report_id when 'sighting' then sighting_id else claim_id end = p_id;
  if p_kind = 'report' then
    if p_action = 'keep' then update public.reports set mod_hidden = false where id = p_id;
    else delete from public.reports where id = p_id; end if;
  elsif p_kind = 'sighting' then
    if p_action = 'keep' then update public.sightings set mod_hidden = false where id = p_id;
    else delete from public.sightings where id = p_id; end if;
  elsif p_action = 'remove' then
    update public.claims set status = 'blocked' where id = p_id;
  end if;
end $$;

create or replace function public.set_banned(p_user uuid, p_banned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not a moderator'; end if;
  if p_banned then
    insert into public.banned_users (user_id, reason, auto) values (p_user, 'przez moderatora', false)
      on conflict (user_id) do update set auto = false, reason = 'przez moderatora';
  else
    delete from public.banned_users where user_id = p_user;
    -- Unblocking clears the reports that led to the automatic block.
    update public.abuse_reports set resolved_at = now() where reported_id = p_user and resolved_at is null;
  end if;
end $$;

create or replace function public.banned_list()
returns table (user_id uuid, name text, created_at timestamptz, reason text, auto boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not a moderator'; end if;
  return query select b.user_id, coalesce(p.name, ''), b.created_at, b.reason, b.auto
    from public.banned_users b left join public.profiles p on p.id = b.user_id order by b.created_at desc;
end $$;

revoke all on function public.moderation_queue() from public, anon;
revoke all on function public.moderate(text, uuid, text) from public, anon;
revoke all on function public.set_banned(uuid, boolean) from public, anon;
revoke all on function public.banned_list() from public, anon;
grant execute on function public.moderation_queue() to authenticated;
grant execute on function public.moderate(text, uuid, text) to authenticated;
grant execute on function public.set_banned(uuid, boolean) to authenticated;
grant execute on function public.banned_list() to authenticated;

