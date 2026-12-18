-- Tropem, stage 3: "Znalazłem" (found animals looking for their owner) and "To mój!".
-- Run after 003. Safe to run again. (schema.sql already contains all of this.)
-- Supabase dashboard → SQL Editor → New query → paste → Run.
--
-- A found animal is a report of kind 'found': its author is the finder. It is not shown on the map, and
-- "To mój!" is an ordinary claim on it, sent by the owner, so the chat, blocking and notifications from
-- stage 2 work unchanged: the post's author always decides and writes first.

begin;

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

commit;
