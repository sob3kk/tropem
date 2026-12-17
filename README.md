# Tropem

Sąsiedzka sieć do szukania zaginionych zwierząt. Aplikacja webowa (PWA), którą instaluje się na iPhonie z Safari: **Udostępnij → Do ekranu początkowego**.

- mapa zaginionych zwierząt w okolicy,
- zgłoszenie zaginięcia ze zdjęciami, miejscem, czasem i nagrodą,
- zgłaszanie widzeń — na karcie zwierzaka powstaje ślad na mapie,
- nagroda jako publiczna deklaracja, do której inni mogą dorzucić (aplikacja nie pobiera pieniędzy),
- dane na żywo dla wszystkich użytkowników (Supabase) albo tryb demo na jednym urządzeniu.

## Uruchomienie lokalnie

```bash
npm install
npm run dev
```

Bez konfiguracji aplikacja działa w **trybie demo** (dane w przeglądarce, przykładowe ogłoszenia z Warszawy).

## Podłączenie Supabase (wspólne dane)

1. Załóż darmowy projekt na <https://supabase.com>.
2. **SQL Editor → New query** — wklej zawartość [`supabase/schema.sql`](supabase/schema.sql) i uruchom.
3. **Authentication → Sign In / Providers** — włącz **Allow anonymous sign-ins** (użytkownicy nie muszą zakładać kont).
4. **Project Settings → API** — skopiuj *Project URL* i klucz *anon public*.
5. Lokalnie: skopiuj `.env.example` do `.env.local` i wpisz te wartości.
6. Na GitHubie: **Settings → Secrets and variables → Actions → Variables** — dodaj `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY`, potem uruchom ponownie workflow *Deploy to GitHub Pages*.

Klucz *anon* jest publiczny z założenia — dostęp do danych chronią reguły Row Level Security ze `schema.sql`.

### Logowanie kodem z e-maila

Ekran powitalny pozwala wejść bez konta albo zalogować się jednorazowym kodem. Konto bez logowania, któremu ktoś doda e-mail, zachowuje swoje ogłoszenia.

1. **Authentication → Emails → Templates** — w szablonach *Confirm signup*, *Magic Link* i *Change Email Address* wstaw kod, np. `<p>Twój kod do Tropem: <strong>{{ .Token }}</strong></p>`. Bez tego e-mail zawiera tylko link, a aplikacja czeka na kod.
2. **Authentication → URL Configuration** — *Site URL* ustaw na adres aplikacji (np. `https://sob3kk.github.io/tropem/`).
3. **Authentication → Emails → SMTP Settings** — wbudowana poczta Supabase wysyła tylko do członków zespołu projektu i kilka wiadomości na godzinę. Dla prawdziwych użytkowników podłącz własny serwer SMTP (np. Resend, Brevo).
4. Logowanie numerem telefonu pojawi się samo, gdy w **Sign In / Providers → Phone** włączysz dostawcę SMS (np. Twilio).

## Wdrożenie

Każdy push na `main` buduje aplikację i publikuje ją na GitHub Pages (`.github/workflows/deploy.yml`). W ustawieniach repozytorium **Pages → Source** musi być ustawione na **GitHub Actions**.

## Technologia

Vite, React, TypeScript, Leaflet + OpenStreetMap, Supabase, vite-plugin-pwa.

## Dalsze kroki

- powiadomienia push o zaginięciach w promieniu (Web Push działa na iOS 16.4+ dla aplikacji dodanych do ekranu początkowego),
- czat właściciel–znalazca bez ujawniania numeru telefonu,
- generator plakatu PDF z kodem QR,
- dopasowanie „znalazłem zwierzaka” do zgłoszeń,
- prawdziwy depozyt nagrody przez operatora płatności (wymaga umowy i działalności),
- moderacja i zgłaszanie nadużyć.
