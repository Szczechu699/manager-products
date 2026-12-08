# Manager Products – OneRiver

Aplikacja (PWA) do rejestracji produktów przy rozpakowywaniu dostaw: zdjęcia + głosówka z telefonu,
automatyczne nadanie Symbolu (SKU) i kodu EAN, AI uzupełnia dane i pisze opisy, a gotowe produkty
eksportujesz do WooCommerce. Aplikacja niczego sama nie publikuje.

Budowa jak w OneRiver Finanse:

| Warstwa | Gdzie |
|---|---|
| Aplikacja (React + Vite, PWA) | GitHub Pages, ten katalog |
| API | Google Apps Script – `apps-script/Kod.gs` |
| Baza | Arkusz Google „Manager Products” (karty DOSTAWY, PRODUKTY, KODY_GS1, ZGLOSZENIA, USTAWIENIA, LOG) |
| Pliki | Dysk Google: `Manager Products – pliki/Katalog produktów/<Kategoria główna>/<Kategoria>/<Podkategoria>/<Symbol> <nazwa>/` (zmiana kategorii lub nazwy przenosi folder) |
| AI | Whisper (transkrypcja), Claude (dane i opisy), Photoroom (packshot) – klucze tylko we Właściwościach skryptu |

## Kody

- **Symbol (SKU)** = numer 1–10999, ten sam w Subiekcie, WooCommerce i generatorze etykiet OFI.
  Nowy produkt dostaje największy zajęty numer + 1 (sprawdza też ST_OFI i ST_INCO w arkuszu magazynu).
- **EAN wewnętrzny** = `1234567` + (89000 + Symbol) + cyfra kontrolna – wzór z `_GENERATOR_ETYKIET_OFI.html`.
- **Kod GS1** nadawany ręcznie z puli (zakładka *Kody*), z monitoringiem, który produkt ma który kod.

## Uruchomienie – krok po kroku

### 1. API (Apps Script)
1. Wejdź na <https://script.google.com> → *Nowy projekt*, nazwij go „Manager Products API”.
2. Wklej zawartość `apps-script/Kod.gs` do pliku `Kod.gs`.
3. *Ustawienia projektu* → zaznacz „Pokaż plik manifestu appsscript.json” i wklej `apps-script/appsscript.json`.
4. W edytorze wybierz funkcję **`instaluj`** → *Uruchom* → zezwól na dostęp.
   Powstanie arkusz, folder na Dysku, wyzwalacz AI co minutę, a w *Dzienniku wykonania* pojawi się **token**.
5. *Wdróż* → *Nowe wdrożenie* → typ *Aplikacja internetowa*, wykonuj jako **Ja**, dostęp **Każdy**.
   Skopiuj adres kończący się na `/exec`.
6. *Ustawienia projektu* → *Właściwości skryptu* – dodaj klucze:
   `OPENAI_KEY`, `ANTHROPIC_KEY`, opcjonalnie `PHOTOROOM_KEY` i `MAGAZYN_ARKUSZ_ID`
   (id arkusza Magazyn_OneRiver_Nowa_Struktura – z adresu arkusza).
7. Kolejne osoby: w funkcji `dodajUzytkownika` zmień imię i uruchom – token jest w dzienniku.

### 2. Aplikacja (GitHub Pages)
1. W repozytorium: *Settings → Pages → Source: GitHub Actions*.
2. Każdy push do `main` publikuje aplikację pod `https://szczechu699.github.io/manager-products/`.
   (Pages dla prywatnego repo wymaga płatnego planu GitHub; inaczej repo musi być publiczne – w kodzie nie ma kluczy.)
3. Na iPhonie otwórz adres w Safari → *Udostępnij* → *Do ekranu początkowego*.
4. W aplikacji: *Ustawienia* → wklej adres `/exec` i swój token.

### Praca lokalna
```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # sprawdzenie typów + build do dist/
```

## Co dalej (plan)
- Kolejka druku etykiet do karty DRUK_KOLEJKA (generator OFI już ją obsługuje).
- Import produktów z WooCommerce OFI i ze starego arkusza „Menedżer produktów” (INCO).
- Eksport kartotek i PW do Subiekta (.epp), dostawa do Finansów.
- Karta produktu i opisy jako dokumenty Google, zbiorczy arkusz dostawy, kampanie.
