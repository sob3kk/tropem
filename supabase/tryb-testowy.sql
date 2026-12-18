-- Tropem: TRYB TESTOWY — wejście bez konta (konta gości Supabase).
--
-- WŁĄCZENIE (dwa kroki):
--   1. Supabase → Authentication → Sign In / Providers → "Allow anonymous sign-ins" = ON.
--      Wtedy na stronie pojawia się przycisk „Wejdź bez konta (testy)”.
--   2. Uruchom w SQL Editor CZĘŚĆ A poniżej — bez niej goście mogą tylko przeglądać.
--
-- WYŁĄCZENIE przed prawdziwym startem:
--   1. "Allow anonymous sign-ins" = OFF (przycisk znika sam, bez zmian w kodzie).
--   2. Uruchom CZĘŚĆ B.
--   3. (Opcjonalnie) usuń konta gości z danymi: CZĘŚĆ C.

-- ============================================================================
-- CZĘŚĆ A — goście mogą dodawać ogłoszenia, widzenia, pisać na czacie
-- ============================================================================
create or replace function public.is_real_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (select 1 from public.banned_users where user_id = auth.uid())
$$;


-- ============================================================================
-- CZĘŚĆ B — powrót do normalnych zasad (tylko Google / Facebook)
-- ============================================================================
-- create or replace function public.is_real_user() returns boolean
-- language sql stable security definer set search_path = '' as $$
--   select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
--     and not exists (select 1 from public.banned_users where user_id = auth.uid())
-- $$;


-- ============================================================================
-- CZĘŚĆ C — usunięcie kont gości i wszystkiego, co dodali
-- (zdjęcia w Storage zostają; usuń folder gościa ręcznie, jeśli trzeba)
-- ============================================================================
-- delete from auth.users where is_anonymous;
