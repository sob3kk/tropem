# Tropem

Sąsiedzka sieć do szukania zaginionych zwierząt. Strona działa w przeglądarce na komputerze i na telefonie.

- mapa zaginionych zwierząt w okolicy,
- zgłoszenie zaginięcia ze zdjęciami, miejscem, czasem i nagrodą,
- zgłaszanie widzeń — na karcie zwierzaka powstaje ślad na mapie,
- opcjonalna nagroda od właściciela (strona nie pośredniczy w płatnościach),
- „Mam go!” — ktoś, kto ma zwierzę przy sobie, wysyła świeże zdjęcie; właściciel porównuje je i otwiera prywatny czat (tekst i zdjęcia) albo odpowiada „To nie mój zwierzak”,
- „Znalezione” — lista zwierząt, które ktoś znalazł (bez mapy, tylko ulica i dzielnica), z filtrami Psy/Koty i „Blisko mnie”; właściciel klika „To mój!”, a znalazca decyduje i pisze pierwszy,
- edycja ogłoszeń, cotygodniowe pytanie „Dalej szukam / Znalazł się” (dzwonek + jeden e-mail), ukrywanie po 3 dniach bez odpowiedzi,
- odnalezione zwierzaki zostają na mapie 12 h z plakietką „Wrócił do domu!”,
- właściciel może ukryć widzenie; limit 5 widzeń na godzinę na konto,
- „Zgłoś nadużycie” przy ogłoszeniach i widzeniach (3 zgłoszenia ukrywają treść, 5 osób blokuje konto) i strona moderacji `#/moderacja`,
- „Zgłoś / zablokuj” w rozmowie i powiadomienia pod dzwonkiem (bez e-maili),
- przeglądanie bez konta, dodawanie po zalogowaniu przez Google lub Facebooka,
- dane na żywo dla wszystkich użytkowników (Supabase) albo tryb demo w jednej przeglądarce.

## Uruchomienie lokalnie

```bash
npm install
npm run dev
```

Bez konfiguracji aplikacja działa w **trybie demo** (dane w przeglądarce, przykładowe ogłoszenia z Warszawy, logowanie „Google/Facebook” działa na niby).

## Podłączenie Supabase (wspólne dane)

1. Załóż darmowy projekt na <https://supabase.com>.
2. **SQL Editor → New query** — wklej zawartość [`supabase/schema.sql`](supabase/schema.sql) i uruchom.
3. **Authentication → Sign In / Providers** — włącz **Google** i **Facebook** (szczegóły niżej). Przeglądanie działa bez konta, dodawanie wymaga logowania.
4. **Project Settings → API** — skopiuj *Project URL* i klucz *anon public*.
5. Lokalnie: skopiuj `.env.example` do `.env.local` i wpisz te wartości.
6. Na GitHubie: **Settings → Secrets and variables → Actions → Variables** — dodaj `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY`, potem uruchom ponownie workflow *Deploy to GitHub Pages*.

Klucz *anon* jest publiczny z założenia — dostęp do danych chronią reguły Row Level Security ze `schema.sql`.

Bazę założoną starszą wersją `schema.sql` zaktualizuj plikami z [`supabase/migrations`](supabase/migrations) (po kolei, każdy raz).

Tryb testowy bez konta: włącz w Supabase „Allow anonymous sign-ins” i uruchom część A pliku [`supabase/tryb-testowy.sql`](supabase/tryb-testowy.sql). Przed prawdziwym startem wyłącz przełącznik i uruchom część B.

Moderator: po uruchomieniu `005` dodaj swoje konto w SQL Editor: `insert into public.admins (user_id) values ('<id z Authentication → Users>');`. Wtedy w zakładce „Moje” pojawi się „Moderacja zgłoszeń”.

Cotygodniowy e-mail wysyła funkcja [`supabase/functions/checkin-email`](supabase/functions/checkin-email/index.ts) przez Resend. Potrzebuje własnej domeny — instrukcja jest na początku pliku. Bez niej pytanie pojawia się tylko pod dzwonkiem.

### Logowanie przez Google i Facebooka

Adres zwrotny dla obu dostawców (*callback URL*): `https://<twój-projekt>.supabase.co/auth/v1/callback`.

**Google**
1. <https://console.cloud.google.com> → nowy projekt → **APIs & Services → OAuth consent screen**: typ *External*, nazwa „Tropem”, e-mail kontaktowy, link do polityki prywatności `https://sob3kk.github.io/tropem/#/prywatnosc`. Opublikuj aplikację (*Publish app*).
2. **Credentials → Create credentials → OAuth client ID** → *Web application*. W *Authorized redirect URIs* wpisz adres zwrotny z góry.
3. Skopiuj *Client ID* i *Client secret* do Supabase: **Authentication → Sign In / Providers → Google** → włącz → zapisz.

**Facebook**
1. <https://developers.facebook.com> → **My Apps → Create app** → przypadek użycia *Authenticate and request data from users with Facebook Login*.
2. **Facebook Login → Settings** → *Valid OAuth Redirect URIs*: adres zwrotny z góry.
3. **App settings → Basic**: link do polityki prywatności i do instrukcji usuwania danych — oba `https://sob3kk.github.io/tropem/#/prywatnosc`. Skopiuj *App ID* i *App secret* do Supabase: **Sign In / Providers → Facebook**.
4. Przełącz aplikację w tryb **Live** — w trybie deweloperskim zalogować się mogą tylko osoby dodane jako testerzy.

**Supabase → Authentication → URL Configuration**: *Site URL* `https://sob3kk.github.io/tropem/`, a w *Redirect URLs* dodaj też `http://localhost:5173/**` do testów lokalnych. Logowanie anonimowe można wyłączyć.

Strona sama pokazuje tylko te przyciski logowania, które są włączone w Supabase.

## Wdrożenie

Każdy push na `main` buduje aplikację i publikuje ją na GitHub Pages (`.github/workflows/deploy.yml`). W ustawieniach repozytorium **Pages → Source** musi być ustawione na **GitHub Actions**.

## Technologia

Vite, React, TypeScript, Leaflet + OpenStreetMap, Supabase, vite-plugin-pwa.

## Dalsze kroki

- powiadomienia push o zaginięciach w promieniu (Web Push działa na iOS 16.4+ dla aplikacji dodanych do ekranu początkowego),
- generator plakatu PDF z kodem QR,
- prawdziwy depozyt nagrody przez operatora płatności (wymaga umowy i działalności),
