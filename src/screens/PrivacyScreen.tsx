import type { ReactNode } from 'react';
import { TopBar } from '../components/ui';
import { back } from '../lib/router';
import './PrivacyScreen.css';

/** Who runs the site and how to reach them. Change here when the site gets its own domain or contact e-mail. */
const OPERATOR = 'właściciel serwisu Tropem (konto GitHub „sob3kk”)';
const CONTACT_URL = 'https://github.com/sob3kk/tropem/issues';
const UPDATED = '17 grudnia 2026';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="pv-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

/** Terms of use and privacy policy (#/prywatnosc). Linked from the sign-in panel and required by Google and Facebook sign-in. */
export function PrivacyScreen() {
  const contact = (
    <a href={CONTACT_URL} target="_blank" rel="noreferrer">
      zgłoszenie na stronie projektu w GitHubie
    </a>
  );
  return (
    <div className="screen">
      <TopBar title="Regulamin i prywatność" onBack={() => back()} />
      <article className="pv">
        <h1 className="large-title">Regulamin i polityka prywatności</h1>
        <p className="muted small">Ostatnia zmiana: {UPDATED}</p>

        <Section title="1. Czym jest Tropem">
          <p>
            Tropem to bezpłatna strona, która pomaga odnaleźć zaginione zwierzęta: właściciele dodają ogłoszenia, a inni zgłaszają,
            gdzie widzieli zwierzę. Serwis prowadzi {OPERATOR}. Kontakt: {contact}.
          </p>
        </Section>

        <Section title="2. Zasady korzystania">
          <ul>
            <li>Przeglądanie jest dostępne dla każdego. Dodawanie ogłoszeń i zgłoszeń widzeń wymaga zalogowania przez Google lub Facebooka i ukończonych 16 lat.</li>
            <li>Dodawaj tylko prawdziwe informacje i własne zdjęcia (albo takie, do których masz prawa).</li>
            <li>„Mam go!” wysyłaj tylko wtedy, gdy naprawdę masz zwierzę przy sobie, ze świeżym zdjęciem. Rozmowę rozpoczyna zawsze właściciel.</li>
            <li>„To mój!” wysyłaj tylko o własnym zwierzaku. Rozmowę rozpoczyna zawsze znalazca. Za oddanie zwierzaka nie wolno żądać pieniędzy.</li>
            <li>Zakazane są: fałszywe ogłoszenia i widzenia, sprzedaż zwierząt, żądanie pieniędzy z góry, obraźliwe treści i podawanie cudzych danych osobowych.</li>
            <li>Nagroda w ogłoszeniu to prywatna deklaracja właściciela. Tropem nie pośredniczy w płatnościach i nie odpowiada za ich wykonanie. Nigdy nie płać nikomu przed odzyskaniem zwierzęcia.</li>
            <li>Raz w tygodniu pytamy autora (pod dzwonkiem i jednym e-mailem), czy ogłoszenie jest aktualne. Bez odpowiedzi w ciągu 3 dni ukrywamy je z mapy i listy — autor może je przywrócić.</li>
            <li>Jedno konto może zgłosić najwyżej 5 widzeń na godzinę. Właściciel zwierzaka może ukryć widzenie, które uważa za fałszywe.</li>
            <li>Każdy może zgłosić nadużycie. Ogłoszenie lub widzenie zgłoszone przez 3 różne osoby ukrywamy do decyzji moderatora, a konto zgłoszone przez 5 różnych osób blokujemy do jego decyzji.</li>
            <li>Możemy ukryć lub usunąć treści łamiące te zasady i zablokować konto, które je łamie.</li>
            <li>Serwis działa w miarę możliwości, bez gwarancji ciągłości działania i bez gwarancji odnalezienia zwierzęcia.</li>
          </ul>
        </Section>

        <Section title="3. Jakie dane przetwarzamy">
          <ul>
            <li><strong>Z konta Google lub Facebook:</strong> imię i nazwisko, adres e-mail, zdjęcie profilowe i identyfikator konta. Nie dostajemy Twojego hasła.</li>
            <li><strong>„Znalazłem”:</strong> zdjęcia i opis znalezionego zwierzaka są publiczne, ale miejsce znalezienia zapisujemy tylko z dokładnością do około 100 m i pokazujemy jako ulicę i dzielnicę, bez mapy.</li>
            <li><strong>„Mam go!”, „To mój!” i czat:</strong> zdjęcie zwierzęcia, opis oraz wiadomości i zdjęcia z rozmowy. Widzą je tylko obie strony rozmowy. Rozmówca widzi Twoje imię (bez nazwiska i e-maila).</li>
            <li><strong>Zgłoszenia nadużyć i blokady</strong> — żeby moderator mógł sprawdzić zgłoszenie i chronić użytkowników. Moderator widzi zgłoszoną treść, a przy zgłoszonej rozmowie jej ostatnie wiadomości.</li>
            <li><strong>Adres e-mail</strong> służy tylko do cotygodniowego pytania, czy Twoje ogłoszenie jest aktualne. Nie wysyłamy innych e-maili.</li>
            <li><strong>To, co dodajesz:</strong> ogłoszenia, opisy, zdjęcia zwierząt oraz miejsca i godziny widzeń. Te treści są <strong>publiczne</strong> — widzi je każdy odwiedzający.</li>
            <li><strong>Lokalizacja urządzenia:</strong> tylko gdy na to pozwolisz, i tylko w Twojej przeglądarce — żeby pokazać mapę wokół Ciebie. Nie zapisujemy jej na serwerze.</li>
            <li><strong>Dane techniczne:</strong> adres IP i informacje o przeglądarce, które trafiają do dostawców usług niżej przy wczytywaniu strony i map.</li>
          </ul>
          <p>Twój e-mail nie jest pokazywany innym użytkownikom.</p>
        </Section>

        <Section title="4. Po co i na jakiej podstawie">
          <ul>
            <li>Żeby serwis działał zgodnie z regulaminem — wykonanie umowy (art. 6 ust. 1 lit. b RODO).</li>
            <li>Żeby chronić serwis i użytkowników przed nadużyciami — prawnie uzasadniony interes (art. 6 ust. 1 lit. f RODO).</li>
          </ul>
          <p>Nie wyświetlamy reklam, nie sprzedajemy danych i nie używamy ciasteczek śledzących. Przeglądarka przechowuje jedynie dane logowania potrzebne do działania strony.</p>
        </Section>

        <Section title="5. Komu powierzamy dane">
          <ul>
            <li><strong>Supabase</strong> — baza danych, logowanie i przechowywanie zdjęć.</li>
            <li><strong>GitHub (Microsoft)</strong> — hosting strony.</li>
            <li><strong>OpenStreetMap</strong> — mapy i wyszukiwanie adresów.</li>
            <li><strong>Google lub Facebook (Meta)</strong> — tylko logowanie, które wybierzesz.</li>
          </ul>
          <p>Część z tych firm może przetwarzać dane poza Europejskim Obszarem Gospodarczym, na podstawie standardowych klauzul umownych.</p>
        </Section>

        <Section title="6. Jak długo">
          <p>Dane konta i dodane treści przechowujemy, dopóki masz konto. Ogłoszenia możesz zamknąć w każdej chwili.</p>
        </Section>

        <Section title="7. Usuwanie danych i Twoje prawa">
          <p>
            <strong>Usunięcie konta:</strong> zaloguj się, otwórz zakładkę <a href="#/me">Moje</a> i wybierz <strong>Usuń konto i dane</strong>.
            Usuniemy Twoje konto, ogłoszenia, zgłoszenia widzeń, rozmowy i zdjęcia. Możesz też poprosić o to przez {contact}.
          </p>
          <p>
            Masz prawo dostępu do swoich danych, ich sprostowania, usunięcia, ograniczenia przetwarzania, przeniesienia oraz sprzeciwu.
            Możesz też złożyć skargę do Prezesa Urzędu Ochrony Danych Osobowych.
          </p>
        </Section>
      </article>
    </div>
  );
}
