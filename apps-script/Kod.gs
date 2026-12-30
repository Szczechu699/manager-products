/**
 * Manager Products – API (Google Apps Script)
 *
 * Wzorzec jak w OneRiver Finanse: aplikacja PWA wysyła POST (JSON jako text/plain)
 * z tokenem, skrypt czyta i zapisuje arkusz Google, pliki trafiają na Dysk.
 *
 * Pierwsze uruchomienie: w edytorze uruchom funkcję `instaluj` (patrz README).
 *
 * Właściwości skryptu (Ustawienia projektu → Właściwości skryptu):
 *   UZYTKOWNICY        JSON {"<token>": {"nazwa": "Darius", "rola": "admin"}, ...}
 *   ARKUSZ_ID          id arkusza „Manager Products” (ustawia `instaluj`)
 *   FOLDER_ID          id folderu na Dysku na pliki (ustawia `instaluj`)
 *   MAGAZYN_ARKUSZ_ID  id arkusza „Magazyn_OneRiver_Nowa_Struktura” (opcjonalnie,
 *                      do sprawdzania zajętych Symboli w ST_OFI – numeracja tylko z magazynu OFI)
 *   OPENAI_KEY         klucz OpenAI (transkrypcja Whisper)
 *   ANTHROPIC_KEY      klucz Anthropic (ekstrakcja danych i opisy)
 *   PHOTOROOM_KEY      klucz Photoroom (packshot, Image Editing API v2) – opcjonalnie
 *   MODEL_TEKST        model do opisów WordPress/FB/IG, domyślnie claude-sonnet-5-5
 *   MODEL_EKSTRAKCJA   model do rozkładania głosówki/tekstu na pola, domyślnie claude-haiku-5-5
 *   MODEL_TRANSKRYPCJA domyślnie gpt-transcribe (whisper-1 jest wycofywany w lutym 2027)
 *   PHOTOROOM_STYL     styl packshotu: lewitacja (domyślnie), auto (według kategorii) albo inny ze STYLE_PHOTOROOM
 *   PHOTOROOM_AUTO     tak = packshot automatycznie po dodaniu produktu; domyślnie nie (tylko przyciskiem)
 *   PHOTOROOM_STYLE_KATEGORII  linie „początek ścieżki kategorii = styl” (najdłuższy pasujący wygrywa)
 *   PHOTOROOM_TLO      kolor tła packshotu, domyślnie FFFFFF
 *   PHOTOROOM_MARGINES margines wokół produktu (0–0.4), puste = wartość ze stylu
 *   PHOTOROOM_ROZMIAR  rozmiar wyniku, domyślnie 2000x2000 (kwadrat do sklepu)
 *   PHOTOROOM_FORMAT   jpeg (domyślnie, mniejsze pliki) albo png
 *   PHOTOROOM_SWIATLO  brak (domyślnie) albo zachowaj_kolory (AI Relight bez zmiany barw)
 *   PHOTOROOM_ANALIZA  tak (domyślnie): Claude ogląda zdjęcie przed Photoroom (dłoń do usunięcia, wskazówka) albo nie
 *   PHOTOROOM_PROMPT   polecenie dla stylu ai (Edit with AI – przerysowuje zdjęcie, 1024 px)
 *
 * Klucze i modele admin może też ustawić w aplikacji: Ustawienia → Integracje.
 */

var WERSJA_API = 2;
var WERSJA_SKRYPTU = "0.31.0"; // ta sama co wersja aplikacji – aplikacja ostrzega, gdy skrypt jest starszy

// Właściwości, które admin może zmieniać z aplikacji (klucze nigdy nie wracają do aplikacji w całości)
var WLASCIWOSCI_Z_APLIKACJI = {
  OPENAI_KEY: { tajny: true }, ANTHROPIC_KEY: { tajny: true }, PHOTOROOM_KEY: { tajny: true },
  MAGAZYN_ARKUSZ_ID: {}, MODEL_TEKST: {}, MODEL_EKSTRAKCJA: {}, MODEL_TRANSKRYPCJA: {}, SYMBOL_OD: {},
  PHOTOROOM_TLO: {}, PHOTOROOM_MARGINES: {}, PHOTOROOM_CIEN: {}, PHOTOROOM_TRYB: {}, PHOTOROOM_PROMPT: {},
  PHOTOROOM_STYL: {}, PHOTOROOM_AUTO: {}, PHOTOROOM_STYLE_KATEGORII: {}, PHOTOROOM_ROZMIAR: {}, PHOTOROOM_FORMAT: {}, PHOTOROOM_SWIATLO: {},
  PHOTOROOM_ANALIZA: {}, WOO_URL: {}, WOO_KEY: { tajny: true }, WOO_SECRET: { tajny: true }, WOO_ZAPIS: {}, WOO_STANY_KEY: { tajny: true }, WOO_STANY_SECRET: { tajny: true }, WOO_STANY_CO: {},
};

// Słowniki i atrybuty (jak „Nazwa atrybutu / Wartości atrybutu” w eksporcie WooCommerce).
// Definicje w karcie ATRYBUTY, wartości w karcie SLOWNIKI. Edytujesz je w aplikacji: Ustawienia → Słowniki.
// [nazwa, rodzaj (atrybut = eksport do Woo | wewnetrzny = pole produktu bez eksportu | slownik = tylko podpowiedzi), typ (lista | wiele | liczba | tekst),
//  kategorie (początki ścieżek po przecinku, puste = wszystkie), pole produktu (origin/material/tags/supplier), opis, wartości]
var DOMYSLNE_ATRYBUTY = [
  ["Kraj pochodzenia", "atrybut", "lista", "", "origin", "", ["Meksyk", "Kolumbia", "Brazylia", "Peru", "Ekwador", "Boliwia", "Gwatemala", "Wenezuela"]],
  ["Plemię", "atrybut", "lista", "", "", "Lud / społeczność", ["Huichol", "Fulni-o", "Zenú", "Kaxinawa - Huni Kuin", "Kamëntsá", "Yawanawa", "Shanenawa", "Inga", "Piaroa", "Wayuu", "Arhuaco", "Kuna"]],
  ["Materiał", "atrybut", "wiele", "Biżuteria, Odzież, Wystrój wnętrz i inne, Instrumenty etniczne", "material", "", ["Koraliki", "Woskowana nić bawełniana", "Bawełna", "Złota Trawa", "Kamień", "Nasiona", "Pióro", "Trawa", "Metal", "Akryl", "Drewno", "Poliester", "Muszla", "Skóra", "Rafa", "Płótno", "Jeans", "Ząb", "Filc"]],
  ["Kolor", "atrybut", "wiele", "Biżuteria, Odzież, Wystrój wnętrz i inne", "", "", ["Wielokolorowy", "Czarny", "Niebieski", "Zielony", "Biały", "Czerwony", "Brązowy", "Żółty", "Pomarańczowy", "Złoty", "Fioletowy", "Beżowy", "Różowy", "Szary", "Bordowy", "Granatowy", "Półprzezroczysty", "Oliwkowy"]],
  ["Kamień", "atrybut", "wiele", "Biżuteria", "", "", ["Lapis lazuli", "Labradoryt", "Lawa wulkaniczna", "Ametyst", "Kwarc mleczny", "Agat", "Karneol", "Opalit", "Jadeit", "Obsydian", "Awenturyn", "Kwarc różowy", "Malachit", "Jaspis", "Hematyt", "Amazonit", "Kwarc cytryn", "Howlit", "Rubin w zoizycie", "Onyks", "Kwarc kryształ górski", "Bursztyn", "Turkus", "Tygrysie oko", "Lepidolit", "Chalcedon biały"]],
  ["Płeć", "atrybut", "lista", "Biżuteria, Odzież", "", "", ["Unisex", "Damskie", "Męskie"]],
  ["Styl", "atrybut", "wiele", "Biżuteria, Odzież", "", "", ["Boho", "Etniczny"]],
  ["Rękodzieło", "atrybut", "lista", "", "", "", ["Tak", "Nie"]],
  ["Symbol", "atrybut", "wiele", "Biżuteria, Odzież", "", "Motyw na produkcie (atrybut WooCommerce, nie SKU)", ["Kwiat", "Gwiazda", "Pióro", "Jeleń", "Motyl", "Serce", "Koło \"chropowate\"", "Liść \"gładki\"", "Pejotl", "Romb", "Liść \"struktura\"", "Oko Boga", "Koliber", "Orzeł", "Torebka", "Papuga", "Kojot"]],
  ["Regulacja", "atrybut", "lista", "Biżuteria, Odzież", "", "", ["Nie", "Tak"]],
  ["Zapięcie kolczyków", "atrybut", "lista", "Biżuteria > Kolczyki", "", "", ["Bigiel", "Sztyft"]],
  ["Długość kolczyków [mm]", "atrybut", "liczba", "Biżuteria > Kolczyki", "", "", []],
  ["Zapiecie bransoletki naszyjnika", "atrybut", "lista", "Biżuteria > Bransoletki, Biżuteria > Naszyjniki, Biżuteria > Kolie", "", "", ["Kulka-oczko", "Wiązane", "Zakładany przez głowę", "Przesuwne", "Zakładana przez dłoń", "Łańcuszek z karabińczykiem"]],
  ["Długość naszyjnika [cm]", "atrybut", "liczba", "Biżuteria > Naszyjniki, Biżuteria > Kolie", "", "", []],
  ["Długość bransoletki [cm]", "atrybut", "liczba", "Biżuteria > Bransoletki", "", "", []],
  ["Obwód nadgarstka [cm]", "atrybut", "liczba", "Biżuteria > Bransoletki", "", "", []],
  ["Szerokość [mm]", "atrybut", "liczba", "Biżuteria, Odzież", "", "", []],
  ["Rozmiar", "atrybut", "wiele", "Odzież", "", "", ["M", "L", "S", "XL", "XXL"]],
  ["Rękaw", "atrybut", "lista", "Odzież", "", "", ["Krótki", "Długi"]],
  ["Kaptur", "atrybut", "lista", "Odzież", "", "", ["Tak", "Nie"]],
  ["Emblemat", "atrybut", "lista", "Odzież", "", "", ["Synesthesia", "Parica", "Yawanawa", "Veia Depaje", "Apurina", "Sete Ervas", "Jurema Preta", "Nukini", "One River", "Bunatura", "Paramoyuyo", "Piaroa", "Tikuna", "Samauma", "Katsarau"]],
  ["Obwód głowy [cm]", "atrybut", "liczba", "Odzież > Dodatki odzieżowe", "", "", []],
  ["Zapiecie czapki i inne", "atrybut", "lista", "Odzież > Dodatki odzieżowe", "", "", ["Igła - drewniana", "Zatrzask", "Metalowy mechanizm", "Rzep"]],
  ["Długość [mm]", "atrybut", "liczba", "Odzież", "", "", []],
  ["Długość paska torby [cm]", "atrybut", "liczba", "Odzież > Dodatki odzieżowe > TORBY", "", "", []],
  ["Pojemność [l]", "atrybut", "liczba", "Odzież > Dodatki odzieżowe > TORBY", "", "", []],
  ["Waga netto Rape [g]", "atrybut", "lista", "Rapé", "", "", ["12g", "24g", "6g"]],
  ["Intensywność Rape", "atrybut", "lista", "Rapé", "", "", ["Mocna", "Średnia"]],
  ["Kolor dominujący 1", "wewnetrzny", "lista", "", "", "Najbardziej widoczny kolor (filtry i wycena, nie idzie do sklepu)", ["Wielokolorowy", "Czarny", "Niebieski", "Zielony", "Biały", "Czerwony", "Brązowy", "Żółty", "Pomarańczowy", "Złoty", "Fioletowy", "Beżowy", "Różowy", "Szary", "Bordowy", "Granatowy", "Półprzezroczysty", "Oliwkowy"]],
  ["Kolor dominujący 2", "wewnetrzny", "lista", "", "", "Drugi najbardziej widoczny kolor", ["Wielokolorowy", "Czarny", "Niebieski", "Zielony", "Biały", "Czerwony", "Brązowy", "Żółty", "Pomarańczowy", "Złoty", "Fioletowy", "Beżowy", "Różowy", "Szary", "Bordowy", "Granatowy", "Półprzezroczysty", "Oliwkowy"]],
  ["Rodzaj koralików", "wewnetrzny", "lista", "Biżuteria > Bransoletki > Koralikowe", "", "Wpływa na wycenę (Ustawienia → Wycena)", ["Miyuki", "Toho", "Czeskie", "Szklane"]],
  ["Wielkość koralików", "wewnetrzny", "lista", "Biżuteria > Bransoletki > Koralikowe", "", "Wpływa na wycenę", ["Małe", "Duże"]],
  ["Liczba rzędów", "wewnetrzny", "liczba", "Biżuteria > Bransoletki > Koralikowe", "", "Wpływa na wycenę", []],
  ["Dostawcy", "slownik", "lista", "", "supplier", "Podpowiedzi przy nowej dostawie", []],
  ["Lokalizacja", "slownik", "lista", "", "location", "Gdzie leży produkt (magazyn)", ["WETERANÓW", "ELSTERSKA"]],
  ["Nr opakowania", "slownik", "lista", "", "packageNo", "Opakowanie zbiorcze, np. TOR1", ["TOR1", "TOR2", "TOR3", "TOR4", "TOR5", "TOR6"]],
  ["Znaczniki", "slownik", "wiele", "", "tags", "Tagi WooCommerce", []]
];

// ─── Karty arkusza: nazwa → kolumny ─────────────────────────────────────────
var KARTY = {
  DOSTAWY: ["id", "name", "supplier", "entity", "currency", "shippingCost", "customsCost",
    "notes", "status", "receivedAt", "driveFolderId", "createdBy"],
  PRODUKTY: ["id", "shipmentId", "productId", "ean", "gtin", "entity", "name", "category",
    "origin", "dimensions", "weight", "material", "purchaseCost", "purchaseCurrency",
    "suggestedPrice", "marginPercent", "quantity", "descriptionRaw", "descriptionShop",
    "descriptionFb", "descriptionIg", "usp", "rawPhotos", "packshotId", "driveFolderId",
    "voiceNoteId", "transcription", "status", "needsReview", "reviewFields", "aiError",
    "createdAt", "updatedAt", "createdBy", "wooId", "source", "imageUrls", "tags", "printedAt", "attributes", "location", "packageNo", "descriptionShort", "photoPrompt", "detailPhotos", "variants", "productDimensions", "productData", "exportedAt"],
  KODY_GS1: ["gtin", "status", "productId", "productRowId", "assignedAt", "assignedBy", "notes"],
  ZGLOSZENIA: ["id", "type", "title", "description", "screen", "appVersion", "device",
    "screenshotId", "status", "priority", "response", "createdAt", "createdBy", "updatedAt"],
  USTAWIENIA: ["klucz", "wartosc", "opis"],
  KATEGORIE: ["sciezka", "aktywna"],
  ATRYBUTY: ["nazwa", "rodzaj", "typ", "kategorie", "pole", "aktywna", "kolejnosc", "opis"],
  SLOWNIKI: ["slownik", "wartosc", "aktywna"],
  LOG: ["czas", "kto", "akcja", "karta", "id", "szczegoly"],
  // Zgłoszenie 28: link dla innej osoby do uzupełnienia danych + odpowiedzi czekające na zatwierdzenie
  UZUPELNIENIA: ["id", "kod", "tytul", "produkty", "pola", "notatka", "status", "wazneDo", "createdAt", "createdBy"],
  UZUPELNIENIA_ODP: ["id", "uzupelnienieId", "produktId", "pole", "wartosc", "poprzednia", "autor", "status", "createdAt", "decyzjaKto", "decyzjaCzas"],
};

// Kolumny przechowywane jako JSON
var KOLUMNY_JSON = { rawPhotos: true, reviewFields: true, imageUrls: true, attributes: true, detailPhotos: true, variants: true, productData: true, produkty: true, pola: true };
var KOLUMNY_LICZBOWE = { id: true, shipmentId: true, quantity: true, productRowId: true };
// Kody i daty RRRR-MM-DD zapisywane jako tekst (arkusz robiłby z nich liczby albo daty z przesunięciem strefy)
var KOLUMNY_TEKSTOWE = { gtin: true, ean: true, productId: true, boughtAt: true, sentAt: true, unpackedAt: true, plannedDelivery: true };

var DOMYSLNE_USTAWIENIA = [
  ["tonGlosu", "ciepły, autentyczny, z szacunkiem do kultur i rzemieślników", "Tone of voice marki"],
  ["grupaDocelowa", "osoby ceniące rękodzieło, unikalność i kultury Ameryki Południowej", "Do kogo piszemy"],
  ["zakazaneSlowa", "", "Słowa, których AI ma nie używać (po przecinku)"],
];

// Drzewo kategorii sklepu oneriver.pl (z eksportu WooCommerce 8.12.2026). Edytujesz je w karcie KATEGORIE.
var DOMYSLNE_KATEGORIE = ["Biżuteria", "Biżuteria > Bransoletki", "Biżuteria > Bransoletki > Bransoletki makramowe", "Biżuteria > Bransoletki > Inne", "Biżuteria > Bransoletki > Koralikowe", "Biżuteria > Bransoletki > Skórzane", "Biżuteria > Bransoletki > Z Trawy", "Biżuteria > Bransoletki > Złota Trawa", "Biżuteria > Kolczyki", "Biżuteria > Kolczyki > Inne", "Biżuteria > Kolczyki > Kolczyki koralikowe", "Biżuteria > Kolczyki > Kolczyki makramowe", "Biżuteria > Kolczyki > Kolczyki z piór", "Biżuteria > Kolczyki > Złota Trawa", "Biżuteria > Kolie", "Biżuteria > Naszyjniki", "Biżuteria > Naszyjniki > Inne", "Biżuteria > Naszyjniki > Koralikowe", "Biżuteria > Naszyjniki > Makramowe", "Biżuteria > Naszyjniki > Skórzane", "Biżuteria > Naszyjniki > Z kamieni", "Biżuteria > Naszyjniki > Z nasion", "Biżuteria > Naszyjniki > Z piór", "Biżuteria > Naszyjniki > Złota Trawa", "Chilcuague", "Instrumenty etniczne", "Instrumenty etniczne > Grzechotki", "Kakao ceremonialne", "Odzież", "Odzież > Bluzy", "Odzież > Dodatki odzieżowe", "Odzież > Dodatki odzieżowe > Czapki", "Odzież > Dodatki odzieżowe > Kapelusze", "Odzież > Dodatki odzieżowe > Opaski", "Odzież > Dodatki odzieżowe > Paski i taśmy", "Odzież > Dodatki odzieżowe > Spinki do włosów", "Odzież > Dodatki odzieżowe > TORBY", "Odzież > Poncza", "Odzież > T-shirty", "Odzież > Ubrania damskie", "Odzież > Ubrania męskie", "Odzież > Ubrania unisex", "Rapé", "Rapé > Akcesoria do rapé", "Rapé > Akcesoria do rapé > Kuripe", "Rapé > Akcesoria do rapé > Pojemniki do rapé", "Rapé > Akcesoria do rapé > Tepi", "Rapé > Inne", "Rapé > Plemię Apurina", "Rapé > Plemię Fulni-ô", "Rapé > Plemię Huni Kuin", "Rapé > Plemię Katukina", "Rapé > Plemię Nukini", "Rapé > Plemię Shanenawa", "Rapé > Plemię Tikuna", "Rapé > Plemię Yawanawa", "Rapé > Rapé", "Rdzenna Zielarnia", "Rdzenna Zielarnia > Kadzidła naturalne", "Wystrój wnętrz i inne", "Wystrój wnętrz i inne > Inne", "Wystrój wnętrz i inne > Koliberki koralikowe", "Zapachy i olejki"];

// Kolejka druku generatora etykiet OFI (karta w arkuszu magazynu, format KOD_GEN_API v2)
var DRUK_KARTA = "DRUK_KOLEJKA";
var DRUK_KOLUMNY = ["ID", "Data", "Kto", "Symbol", "Nazwa", "Kod", "Ilosc", "Zrodlo", "Status", "Wydrukowano", "Etykieta"];
// Szablony etykiet znane generatorowi OFI (prompt: etykiety/prompt-generator-etykiet.md). „produkt” = dotychczasowa EAN-13 32×20.
var ETYKIETY_SZABLONY = ["produkt", "mini-poziom", "mini-pion-5", "srednia-49x30", "mini-pion-pola"]; // rolki: 32×20, 49×30 (99×149 – kartony, bez szablonu)
var ETYKIETY_TYPY = ["sku", "kod", "cena", "lokalizacja", "nazwa", "wariant", "tekst", "pusty"];
// Widok „5 pól” (mini-pion-pola): w każdym polu SKU + jedna rzecz; Ilosc = liczba pól
var ETYKIETY_RZECZY = ["cena", "lokalizacja", "nazwa", "wariant", "tekst", "kod", "brak"];

// ─── Kody (wzór zgodny z _GENERATOR_ETYKIET_OFI.html) ───────────────────────
var EAN_PREFIKS = "1234567";
var EAN_PRZESUNIECIE = 89000;
var SYMBOL_MAX = 99999 - EAN_PRZESUNIECIE; // 10999

// ═══════════════════════════════════════════════════════════════════════════
// Wejście HTTP
// ═══════════════════════════════════════════════════════════════════════════
function doGet(e) {
  var token = e && e.parameter && e.parameter.token;
  var u = uzytkownik_(token);
  return json_({ ok: !!u, wersja: WERSJA_API, uzytkownik: u ? u.nazwa : null, blad: u ? undefined : "zły token" });
}

function doPost(e) {
  var zad;
  try {
    zad = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, blad: "Niepoprawny JSON" });
  }
  var u = uzytkownik_(zad.token);
  // Link „do uzupełnienia” (zgłoszenie 28): bez tokenu użytkownika, dostęp tylko przez kod linku
  if (!u && AKCJE_PUBLICZNE[zad.akcja]) u = { nazwa: "gość", rola: "gosc" };
  if (!u) return json_({ ok: false, blad: "Brak dostępu – sprawdź token w Ustawieniach aplikacji" });
  var akcja = AKCJE[zad.akcja];
  if (!akcja) return json_({ ok: false, blad: "Nieznana akcja: " + zad.akcja });
  try {
    var dane = akcja(zad.dane || {}, u);
    if (!AKCJE_TYLKO_ODCZYT[zad.akcja]) CacheService.getScriptCache().remove("ustawieniaApp"); // coś mogło się zmienić
    return json_({ ok: true, wersja: WERSJA_API, uzytkownik: u.nazwa, dane: dane });
  } catch (err) {
    loguj_(u, "BLAD " + zad.akcja, "", "", String(err && err.message || err));
    return json_({ ok: false, blad: String(err && err.message || err) });
  }
}

var AKCJE_PUBLICZNE = { "fill.get": 1, "fill.submit": 1, "fill.rate": 1, "supplier.get": 1, "supplier.submit": 1, "supplier.extract": 1 };

// Akcje, które niczego nie zmieniają – po pozostałych kasujemy pamięć podręczną ustawień
var AKCJE_TYLKO_ODCZYT = {
  ping: 1, "shipments.list": 1, "shipments.get": 1, "products.list": 1, "products.get": 1, "products.syncPhotos": 1,
  "products.stats": 1, "settings.get": 1, "fill.get": 1, "fill.list": 1, "dict.get": 1, "reports.list": 1, "codes.state": 1, "codes.check": 1,
  "symbols.free": 1, "labels.pending": 1, "woo.stockState": 1, "inco.read": 1, "inco.unifyPreview": 1, "inco.map": 1, "integrations.state": 1, "photos.source": 1, "photos.names": 1,
};

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function uzytkownik_(token) {
  if (!token) return null;
  var mapa = JSON.parse(wlasciwosc_("UZYTKOWNICY") || "{}");
  var u = mapa[token];
  return u ? { nazwa: u.nazwa, rola: u.rola || "uzytkownik" } : null;
}

// Wartości domyślne, gdy nie ma ich we Właściwościach skryptu
var DOMYSLNE_WLASCIWOSCI = {
  MAGAZYN_ARKUSZ_ID: "1L-clqS5X_XRaPDE-1DwayUtK77i09v5Vp7lpaRSxhms", // Magazyn_OneRiver_Nowa_Struktura
  PHOTOROOM_TLO: "FFFFFF",
  PHOTOROOM_STYL: "lewitacja", // decyzja Dariusza 8.12.2026
  PHOTOROOM_AUTO: "nie", // automatyczny packshot po dodaniu produktu (11.12.2026: wyłączony)
  PHOTOROOM_ANALIZA: "tak",
  PHOTOROOM_ROZMIAR: "2000x2000",
  PHOTOROOM_FORMAT: "jpeg",
  PHOTOROOM_SWIATLO: "brak",
  // Który styl dla której kategorii (początek ścieżki = styl). Najdłuższy pasujący początek wygrywa.
  PHOTOROOM_STYLE_KATEGORII: [
    "Biżuteria = lezacy",
    "Odzież = lezacy",
    "Odzież > Dodatki odzieżowe > TORBY = stojacy",
    "Odzież > Dodatki odzieżowe > Kapelusze = stojacy",
    "Odzież > Dodatki odzieżowe > Czapki = stojacy",
    "Instrumenty etniczne = stojacy",
    "Rapé = stojacy",
    "Kakao ceremonialne = stojacy",
    "Chilcuague = stojacy",
    "Rdzenna Zielarnia = stojacy",
    "Zapachy i olejki = stojacy",
    "Wystrój wnętrz i inne = stojacy",
    "* = bialy",
  ].join("\n"),
  // Prompt Mateusza dopracowany pod Edit with AI: najważniejsze, żeby AI nie zmieniało samego produktu (rękodzieło)
  PHOTOROOM_PROMPT: "Turn this photo into a professional e-commerce studio packshot. Keep the product exactly as it is: " +
    "same shape, proportions, colors, materials, textures, patterns and small details; do not add, remove or redraw anything on the product. " +
    "Remove the original background and place the product centered, floating slightly mid-air above a seamless pure white (#FFFFFF) background, " +
    "with a soft natural drop shadow on the ground directly underneath to show levitation. Clean, even softbox studio lighting, crisp details, " +
    "true-to-life colors, no props, no text, no reflections, minimalist look.",
};

function wlasciwosc_(k) {
  var v = PropertiesService.getScriptProperties().getProperty(k) || DOMYSLNE_WLASCIWOSCI[k] || null;
  if (v && /_ARKUSZ_ID$/.test(k)) v = idArkusza_(v);
  return v;
}

/** Z adresu arkusza (…/d/<id>/edit?gid=…) albo id z doklejonym „/edit…” wyciąga samo id. */
function idArkusza_(v) {
  v = String(v || "").trim();
  var m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/) || v.match(/^([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : v;
}

function wymagajAdmina_(u) {
  if (u.rola !== "admin") throw new Error("Ta akcja wymaga roli admin");
}

// ═══════════════════════════════════════════════════════════════════════════
// Akcje API
// ═══════════════════════════════════════════════════════════════════════════
var AKCJE = {
  ping: function (d, u) {
    return { pong: true, czas: new Date().toISOString(), rola: u.rola };
  },

  // ─── Dostawy ───
  "shipments.list": function (d) {
    var dostawy = czytaj_("DOSTAWY");
    var produkty = czytaj_("PRODUKTY");
    // d.lite: lista dostaw potrzebuje tylko liczby produktów i „do uzupełnienia” – bez opisów i zdjęć (mniej danych do przesłania)
    if (d && d.lite) produkty = produkty.map(function (p) { return { id: p.id, shipmentId: p.shipmentId, status: p.status, needsReview: p.needsReview }; });
    return dostawy
      .map(function (s) {
        s.products = produkty.filter(function (p) { return p.shipmentId === s.id; });
        return s;
      })
      .sort(function (a, b) { return String(b.receivedAt).localeCompare(String(a.receivedAt)); });
  },

  "shipments.get": function (d) {
    var s = znajdz_("DOSTAWY", d.id);
    if (!s) throw new Error("Dostawa nie istnieje");
    s.products = czytaj_("PRODUKTY")
      .filter(function (p) { return p.shipmentId === s.id; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
    return s;
  },

  "shipments.create": function (d, u) {
    if (!d.name) throw new Error("Podaj nazwę dostawy");
    if (d.entity !== "OFI" && d.entity !== "INCO") throw new Error("Wybierz podmiot: OFI albo INCO");
    return zablokuj_(function () {
      var s = {
        id: nastepneId_("DOSTAWY"), name: d.name, supplier: d.supplier || "", entity: d.entity,
        currency: d.currency || "PLN", shippingCost: d.shippingCost || "", customsCost: d.customsCost || "",
        notes: d.notes || "", status: "active", receivedAt: new Date().toISOString(), driveFolderId: "",
        createdBy: u.nazwa,
      };
      dopisz_("DOSTAWY", s);
      loguj_(u, "dodano dostawę", "DOSTAWY", s.id, s.name + " · " + s.entity);
      return { id: s.id };
    });
  },

  // ─── Produkty ───
  "products.list": function (d) {
    var st = stanyWoo_(), si = stanyInco_(), so = symboleOfi_(), zl = zleceniaMagazynu_();
    var dostawy = {};
    czytaj_("DOSTAWY").forEach(function (s) { dostawy[s.id] = s; });
    return czytaj_("PRODUKTY")
      .filter(function (p) {
        if (d.status && p.status !== d.status) return false;
        if (d.needsReview !== undefined && d.needsReview !== null && p.needsReview !== d.needsReview) return false;
        if (d.shipmentId && p.shipmentId !== d.shipmentId) return false;
        if (d.missingField && (p.reviewFields || []).indexOf(d.missingField) < 0) return false;
        return true;
      })
      .map(function (p) { p.shipment = dostawy[p.shipmentId] || null; p.woo = stanWooDla_(st, p); p.inco = si[String(p.productId)] || si[symbolInco_(p)] || null; p.ofi = !!so[String(p.productId)]; dolaczZlecenia_(p, zl); return p; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  },

  /** Stany ze sklepu: ręczne pobranie teraz (to samo robi wyzwalacz w tle). d.schedule: "1" | "6" | "24" | "nie" – co ile godzin. */
  "woo.syncStock": function (d, u) {
    wymagajAdmina_(u);
    if (d.schedule) {
      PropertiesService.getScriptProperties().setProperty("WOO_STANY_CO", String(d.schedule));
      ustawWyzwalaczStanow_();
      if (!d.now) return { ok: true, schedule: String(d.schedule) };
    }
    return pobierzStany();
  },

  "woo.stockState": function () {
    return { last: PropertiesService.getScriptProperties().getProperty("WOO_STANY_OSTATNIO") || "",
      schedule: wlasciwosc_("WOO_STANY_CO") || "nie",
      key: !!(wlasciwosc_("WOO_STANY_KEY") && wlasciwosc_("WOO_STANY_SECRET")),
      inco: PropertiesService.getScriptProperties().getProperty("INCO_STANY_OSTATNIO") || "",
      trigger: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "pobierzStany"; }) };
  },

  "products.get": function (d) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    p.woo = stanWooDla_(stanyWoo_(), p);
    var si1 = stanyInco_();
    p.inco = si1[String(p.productId)] || si1[symbolInco_(p)] || null;
    p.ofi = !!symboleOfi_()[String(p.productId)];
    dolaczZlecenia_(p, zleceniaMagazynu_());
    // Sprawdzanie folderu na Dysku trwa kilka sekund – aplikacja 0.14+ robi to osobno (products.syncPhotos) w tle.
    if (!d.skipSync) { try { p = synchronizujZdjecia_(p) || p; } catch (e) { /* Dysk niedostępny – pokazujemy to, co w arkuszu */ } }
    p.shipment = znajdz_("DOSTAWY", p.shipmentId);
    return p;
  },

  /** Zdjęcia dodane/usunięte ręcznie na Dysku → arkusz. Wołane w tle po otwarciu produktu; najwyżej raz na 2 min na produkt. */
  "products.syncPhotos": function (d) {
    var c = CacheService.getScriptCache(), k = "syncZdjec_" + Number(d.id);
    if (c.get(k)) return { changed: false, skipped: true };
    c.put(k, "1", 120);
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) return { changed: false };
    var przed = JSON.stringify([p.rawPhotos, p.packshotId, p.detailPhotos]);
    try { p = synchronizujZdjecia_(p) || p; } catch (e) { return { changed: false, error: String(e.message || e) }; }
    return { changed: JSON.stringify([p.rawPhotos, p.packshotId, p.detailPhotos]) !== przed };
  },

  /**
   * Rejestracja: nadaje Symbol i EAN, zapisuje pliki na Dysku, ustawia status
   * „w_trakcie_obrobki”. AI uruchamia wyzwalacz co minutę (przetworzKolejke).
   */
  "products.register": function (d, u) {
    var s = znajdz_("DOSTAWY", d.shipmentId);
    if (!s) throw new Error("Wybierz dostawę");
    var m = d.manualData || {};
    // Ta sama wysyłka ponowiona przez kolejkę (np. odpowiedź nie dotarła do telefonu) nie tworzy drugiego produktu.
    var cacheRej = CacheService.getScriptCache(), kluczRej = d.requestId ? "rej_" + String(d.requestId).slice(0, 80) : "";
    var ponowienie = false;
    var p = zablokuj_(function () {
      if (kluczRej) {
        var bylo = cacheRej.get(kluczRej) || PropertiesService.getScriptProperties().getProperty(kluczRej);
        var istn = bylo ? znajdz_("PRODUKTY", bylo) : null;
        if (istn) { ponowienie = true; return istn; }
      }
      // Symbol i EAN: automatycznie albo ręcznie wpisane w „Dane produktu → Magazyn” (sprawdzane, czy wolne)
      // zgł. 30 (decyzja 14.12): rodzic z wariantami nie dostaje Symbolu z puli ani EAN – jak stare produkty w WP
      // 21.12: można wybrać „kody na produkcie nadrzędnym” (productData.codes = "parent") – wtedy rodzic ma Symbol i EAN, warianty nie
      var jestRodzicem = !!(m.productData && m.productData.type === "variable" && m.productData.codes !== "parent" && oczyscWarianty_(m.variants).length);
      var nr;
      if (jestRodzicem) nr = null;
      else if (String(m.productId || "").trim()) {
        CacheService.getScriptCache().remove("zajeteMagazyn");
        var bS = bladSymbolu_(m.productId, null);
        if (bS) throw new Error(bS);
        nr = parseInt(m.productId, 10);
      } else nr = nadajSymbol_();
      var ean = nr ? eanZNumeru_(nr) : "";
      if (!jestRodzicem && String(m.ean || "").trim()) {
        var bE = bladEan_(m.ean, null);
        if (bE) throw new Error(bE);
        ean = String(m.ean).trim();
      }
      var teraz = new Date().toISOString();
      var rekord = {
        id: nastepneId_("PRODUKTY"), shipmentId: s.id, productId: String(nr), ean: ean,
        gtin: "", entity: s.entity, name: m.name || "", category: m.category || "", origin: m.origin || "",
        dimensions: m.dimensions || "", productDimensions: m.productDimensions || "", weight: m.weight || "", material: m.material || "", purchaseCost: num_(m.purchaseCost),
        purchaseCurrency: s.currency || "PLN", suggestedPrice: num_(m.suggestedPrice),
        marginPercent: marza_(m.purchaseCost, m.suggestedPrice), quantity: m.quantity || 1,
        descriptionRaw: m.descriptionRaw || "", descriptionShop: "", descriptionFb: "", descriptionIg: "", usp: "",
        attributes: m.attributes || {}, tags: m.tags || "", location: m.location || "", packageNo: m.packageNo || "",
        photoPrompt: m.photoPrompt || "", detailPhotos: [],
        rawPhotos: [], packshotId: "", driveFolderId: "", voiceNoteId: "", transcription: String(m.transcription || "").trim(),
        status: "zarejestrowany", needsReview: false, reviewFields: [], aiError: "",
        createdAt: teraz, updatedAt: teraz, createdBy: u.nazwa,
      };
      var war = kodyWariantow_(oczyscWarianty_(m.variants), [], m.productData);
      if (war.length) { rekord.variants = war; rekord.quantity = war.reduce(function (a, v) { return a + v.qty; }, 0) || 1; upewnijKolumne_("PRODUKTY", "variants"); }
      if (m.productData) { rekord.productData = oczyscDaneProduktu_(m.productData); upewnijKolumne_("PRODUKTY", "productData"); }
      // Przeniesienie INCO→OFI (16.12): stary Symbol N… z Subiekta INCO zostaje w productData.inco – RW w INCO idzie na niego
      var symInco = symbolPrzeniesienia_(m.incoSymbol);
      if (symInco) {
        var dup = produktZSymbolemInco_(symInco, null);
        if (dup) throw new Error("Stary nr " + symInco + " jest już w katalogu: " + (dup.name || "bez nazwy") + " (Symbol " + dup.productId + "). Otwórz ten produkt zamiast dodawać nowy.");
        rekord.productData = Object.assign({}, rekord.productData || {}, { inco: { symbol: symInco, transfer: true, at: teraz } });
        upewnijKolumne_("PRODUKTY", "productData");
      }
      if (rodzicBezKodow_(rekord)) { rekord.ean = ""; rekord.productId = znacznikRodzica_(rekord.id); } // zgł. 30: bez SKU i EAN
      else if (!rekord.productId || rekord.productId === "null") { rekord.productId = String(nadajSymbol_()); rekord.ean = eanZNumeru_(parseInt(rekord.productId, 10)); }
      synchronizujPola_(rekord, rekord);
      if (rekord.productDimensions) upewnijKolumne_("PRODUKTY", "productDimensions");
      dopisz_("PRODUKTY", rekord);
      if (kluczRej) { cacheRej.put(kluczRej, String(rekord.id), 21600); PropertiesService.getScriptProperties().setProperty(kluczRej, String(rekord.id)); }
      return rekord;
    });
    // Ponowienie: produkt już jest. Jeśli pliki zapisały się za pierwszym razem – nic nie robimy;
    // jeśli przerwało przed zapisem zdjęć – dokańczamy na tym samym produkcie.
    if (ponowienie && (p.driveFolderId || (p.rawPhotos || []).length)) {
      return { id: p.id, productId: p.productId, ean: p.ean, repeated: true };
    }

    // Pliki poza blokadą (to trwa najdłużej)
    var folder = folderDlaProduktu_(p);
    var zdjecia = (d.photos || []).map(function (f, i) {
      var nazwa = p.productId + "_RAW_" + ("0" + (i + 1)).slice(-2) + rozszerzenie_(f.contentType, "jpg");
      return zapiszPlik_(folder, nazwa, f).getId();
    });
    var glos = d.voiceNote
      ? zapiszPlik_(folder, p.productId + "_VOICE" + rozszerzenie_(d.voiceNote.contentType, "m4a"), d.voiceNote).getId()
      : "";

    // Zdjęcia wariantów wybrane przy dodawaniu: "#n" = n-te przesłane zdjęcie
    if ((p.variants || []).some(function (v) { return /^#\d+$/.test(v.photo || ""); })) {
      var zWar = p.variants.map(function (v) {
        var m2 = /^#(\d+)$/.exec(v.photo || "");
        return m2 ? Object.assign({}, v, { photo: zdjecia[+m2[1]] || "" }) : v;
      });
      zmien_("PRODUKTY", p.id, { variants: zWar });
      p.variants = zWar;
    }
    // Zdjęcia wariantów od razu z nazwą R<id>_<SKU wariantu>_<nr wariantu>
    if ((p.variants || []).some(function (v) { return v.photo && v.sku; })) {
      try { nazwijZdjeciaWariantow_(p); } catch (e) { loguj_(u, "BLAD nazwy zdjęć wariantów", "PRODUKTY", p.id, String(e.message || e)); }
    }
    var doAI = !!(glos || zdjecia.length || p.name || p.descriptionRaw || p.transcription);
    var braki = brakujacePola_(p);
    zmien_("PRODUKTY", p.id, {
      rawPhotos: zdjecia, voiceNoteId: glos, driveFolderId: folder.getId(),
      status: doAI ? "w_trakcie_obrobki" : (braki.length ? "do_uzupelnienia" : "gotowy"),
      reviewFields: braki, needsReview: braki.length > 0,
      updatedAt: new Date().toISOString(),
    });
    loguj_(u, "zarejestrowano produkt", "PRODUKTY", p.id, "Symbol " + p.productId + " · " + s.entity);
    // Produkt dodany z zakupu w podróży (22.12): zakup pamięta, który to produkt
    if (m.purchaseUid) {
      try { kartyZakupow_(); zmienPo_("ZAKUPY", "uid", String(m.purchaseUid), { productRowId: p.id, productId: p.productId, updatedAt: new Date().toISOString() }); }
      catch (e) { loguj_(u, "BLAD powiązania zakupu", "ZAKUPY", "", String(e.message || e)); }
    }
    return { id: p.id, productId: p.productId, ean: p.ean };
  },

  "products.processAI": function (d, u) {
    return przetworzProdukt_(d.productId, u.nazwa);
  },


  // ─── Uzupełnianie danych przez inną osobę (zgłoszenie 28) ───
  /** d = { title, ids: [id produktu], fields: ["origin", "attr:Materiał", ...], note, days } → { id, code } */
  "fill.create": function (d, u) {
    wymagajAdmina_(u);
    var ids = (d.ids || []).map(Number).filter(Boolean);
    var pola = (d.fields || []).filter(function (f) { return POLA_UZUPELNIEN[f] || /^attr:/.test(f); });
    if (!ids.length) throw new Error("Wybierz produkty");
    if (!pola.length) throw new Error("Wybierz pola do uzupełnienia");
    kartaUzupelnien_();
    var o = {
      id: nastepneId_("UZUPELNIENIA"), kod: "u" + Utilities.getUuid().replace(/-/g, ""), // litera na początku – arkusz nie zrobi z kodu liczby tytul: String(d.title || "Uzupełnij dane produktów"),
      produkty: ids, pola: pola, notatka: String(d.note || ""), status: "otwarte",
      wazneDo: new Date(Date.now() + (parseInt(d.days, 10) || 30) * 864e5).toISOString(), createdAt: new Date().toISOString(), createdBy: u.nazwa,
    };
    dopisz_("UZUPELNIENIA", o);
    loguj_(u, "link do uzupełnienia", "UZUPELNIENIA", o.id, ids.length + " produktów, pola: " + pola.join(", "));
    return { id: o.id, code: o.kod };
  },

  /** Lista linków z odpowiedziami (dla zatwierdzania). */
  "fill.list": function (d, u) {
    kartaUzupelnien_();
    var odp = czytaj_("UZUPELNIENIA_ODP");
    var prod = {};
    czytaj_("PRODUKTY").forEach(function (p) { prod[p.id] = p; });
    return czytaj_("UZUPELNIENIA").reverse().map(function (z) {
      return Object.assign({}, z, {
        answers: odp.filter(function (a) { return a.uzupelnienieId === z.id; }).map(function (a) {
          var p = prod[a.produktId] || {};
          return Object.assign({}, a, { produktSymbol: p.productId || "", produktNazwa: p.name || "", obecna: wartoscPola_(p, a.pole) });
        }),
      });
    });
  },

  /** Zatwierdzenie albo odrzucenie odpowiedzi: d = { ids: [id odpowiedzi], approve: true|false } */
  "fill.decide": function (d, u) {
    wymagajAdmina_(u);
    var ids = (d.ids || []).map(Number);
    var teraz = new Date().toISOString(), n = 0;
    czytaj_("UZUPELNIENIA_ODP").forEach(function (a) {
      if (ids.indexOf(a.id) < 0 || a.status !== "czeka") return;
      if (d.approve) {
        var p = znajdz_("PRODUKTY", a.produktId);
        if (!p) return;
        var zm = {};
        if (/^newattr:/.test(a.pole)) {
          // Atrybut spoza pól linku (zgł. 36): nowy atrybut globalny trafia do słowników, wartość do słownika i do produktu
          var nazwaA = zapewnijAtrybutGlobalny_(String(a.pole).slice(8));
          try { dopiszWartosciSlownika_(nazwaA, String(a.wartosc)); } catch (e) { /* słownik bez zmian */ }
          var atN = Object.assign({}, p.attributes || {});
          atN[nazwaA] = String(a.wartosc);
          zm.attributes = atN;
          synchronizujPola_({ attributes: atN }, zm);
        } else if (/^attr:/.test(a.pole)) {
          var at = Object.assign({}, p.attributes || {});
          at[a.pole.slice(5)] = String(a.wartosc);
          zm.attributes = at;
          synchronizujPola_({ attributes: at }, zm);
          // Nowa wartość atrybutu globalnego wpisana w linku – dopisywana do słownika (do sklepu: Słowniki → „Wyślij do sklepu”)
          try { dopiszWartosciSlownika_(a.pole.slice(5), String(a.wartosc)); } catch (e) { /* słownik bez zmian */ }
        } else if (a.pole === "uwagi" || a.pole === "purchaseEur") {
          upewnijKolumne_("PRODUKTY", "productData");
          var pdU = Object.assign({}, p.productData || {});
          if (a.pole === "purchaseEur") pdU.purchaseEur = String(a.wartosc);
          else pdU.notes = [pdU.notes, a.autor + " (" + String(a.createdAt).slice(0, 10) + "): " + a.wartosc].filter(Boolean).join("\n");
          zm.productData = pdU;
        } else if (POLA_UZUPELNIEN[a.pole]) {
          zm[a.pole] = POLA_UZUPELNIEN[a.pole].liczba ? num_(a.wartosc) : String(a.wartosc);
          if (a.pole === "productDimensions") upewnijKolumne_("PRODUKTY", "productDimensions");
        }
        zm.updatedAt = teraz;
        zmien_("PRODUKTY", p.id, zm);
      }
      zmien_("UZUPELNIENIA_ODP", a.id, { status: d.approve ? "zatwierdzone" : "odrzucone", decyzjaKto: u.nazwa, decyzjaCzas: teraz });
      n++;
    });
    loguj_(u, d.approve ? "zatwierdzono uzupełnienia" : "odrzucono uzupełnienia", "UZUPELNIENIA_ODP", "", n + " odpowiedzi");
    return { updated: n };
  },

  /** Zamknięcie linku (nikt już nic nie wyśle). */
  "fill.close": function (d, u) {
    wymagajAdmina_(u);
    zmien_("UZUPELNIENIA", d.id, { status: "zamkniete" });
    return { ok: true };
  },

  /** Publiczne: formularz dla osoby z linkiem – tylko wybrane produkty i pola. */
  "fill.get": function (d) {
    var z = uzupelnienieZKodu_(d.code);
    var sl = {};
    slowniki_().forEach(function (s) { sl[s.name] = s; });
    var prod = {};
    czytaj_("PRODUKTY").forEach(function (p) { prod[p.id] = p; });
    return {
      title: z.tytul, note: z.notatka, until: z.wazneDo,
      fields: z.pola.map(function (f) {
        var a = /^attr:/.test(f) ? sl[f.slice(5)] : null;
        return { key: f, label: a ? a.name : POLA_UZUPELNIEN[f].nazwa, type: a ? a.type : POLA_UZUPELNIEN[f].liczba ? "liczba" : (POLA_UZUPELNIEN[f].dlugie ? "dlugi" : "tekst"),
          values: a ? a.items.filter(function (i) { return i.aktywna; }).map(function (i) { return i.wartosc; }) : [] };
      }),
      // Koszt zakupu w EUR (zgł. 36): umowy z Magazynu z kursem NBP z dnia przed zakupem
      contracts: z.pola.indexOf("purchaseCost") >= 0 ? umowyZKursem_() : [],
      // Atrybuty globalne sklepu – w linku można dopisać produktowi atrybut spoza listy pól, także zupełnie nowy
      attributes: slowniki_().filter(function (x) { return x.kind === "atrybut" && x.active; }).map(function (x) {
        return { name: x.name, values: x.items.filter(function (i) { return i.aktywna; }).map(function (i) { return i.wartosc; }) };
      }),
      products: z.produkty.map(function (id) { return prod[id]; }).filter(Boolean).map(function (p) {
        var v = {};
        z.pola.forEach(function (f) { v[f] = wartoscPola_(p, f); });
        return { id: p.id, symbol: p.productId, name: p.name || "", category: p.category || "",
          photo: p.packshotId || (p.rawPhotos || [])[0] || "", imageUrl: (p.imageUrls || [])[0] || "", values: v };
      }),
    };
  },

  /** Publiczne: kurs średni NBP (tabela A) z ostatniego dnia roboczego PRZED d.date. d = { code, date: "RRRR-MM-DD", currency? } */
  "fill.rate": function (d) {
    uzupelnienieZKodu_(d.code); // tylko z ważnym linkiem
    return kursNbp_(d.currency || "EUR", d.date);
  },

  /** Publiczne: odpowiedzi czekają na zatwierdzenie (nic nie zmienia się w produktach od razu). d = { code, author, answers: [{ productId, field, value }] } */
  "fill.submit": function (d) {
    var z = uzupelnienieZKodu_(d.code);
    var autor = String(d.author || "").trim().slice(0, 60);
    if (!autor) throw new Error("Wpisz swoje imię");
    var prod = {};
    czytaj_("PRODUKTY").forEach(function (p) { prod[p.id] = p; });
    var teraz = new Date().toISOString(), id = nastepneId_("UZUPELNIENIA_ODP");
    var nowe = (d.answers || []).slice(0, 2000).filter(function (a) {
      var poleOk = z.pola.indexOf(a.field) >= 0 || a.field === "uwagi" || (a.field === "purchaseEur" && z.pola.indexOf("purchaseCost") >= 0) ||
        /^newattr:[^,]{1,60}$/.test(String(a.field || ""));
      return z.produkty.indexOf(Number(a.productId)) >= 0 && poleOk && String(a.value || "").trim() !== "";
    }).map(function (a) {
      var p = prod[Number(a.productId)] || {};
      return { id: id++, uzupelnienieId: z.id, produktId: Number(a.productId), pole: a.field, wartosc: String(a.value).trim().slice(0, 5000),
        poprzednia: wartoscPola_(p, a.field), autor: autor, status: "czeka", createdAt: teraz };
    }).filter(function (a) { return String(a.wartosc) !== String(a.poprzednia); });
    if (nowe.length) dopiszWiele_("UZUPELNIENIA_ODP", nowe);
    loguj_({ nazwa: autor + " (link)" }, "uzupełnienie z linku", "UZUPELNIENIA", z.id, nowe.length + " odpowiedzi");
    return { saved: nowe.length };
  },

  /** Po pobraniu CSV do WooCommerce: znacznik eksportu i podmiot OFI (eksport do WP = produkt OFI – zasada Dariusza). */
  "products.markExported": function (d, u) {
    var ids = (d.ids || []).map(String);
    if (!ids.length) return { updated: 0 };
    upewnijKolumne_("PRODUKTY", "exportedAt");
    var teraz = new Date().toISOString();
    // Jedno czytanie i jeden zapis dwóch kolumn – szybko także przy setkach produktów
    var sh = karta_("PRODUKTY");
    var w = sh.getDataRange().getValues();
    var nag = w[0], kId = nag.indexOf("id"), kE = nag.indexOf("exportedAt"), kP = nag.indexOf("entity");
    var n = 0, kolE = [], kolP = [];
    for (var i = 1; i < w.length; i++) {
      var trafiony = ids.indexOf(String(w[i][kId])) >= 0;
      if (trafiony) n++;
      kolE.push([trafiony ? teraz : w[i][kE]]);
      kolP.push([trafiony ? "OFI" : w[i][kP]]);
    }
    if (n) {
      sh.getRange(2, kE + 1, kolE.length, 1).setNumberFormat("@").setValues(kolE);
      sh.getRange(2, kP + 1, kolP.length, 1).setValues(kolP);
    }
    loguj_(u, "eksport CSV do WooCommerce", "PRODUKTY", "", n + " produktów → OFI");
    var wp = 0;
    try { wp = paczkiOznaczWp_(czytaj_("PRODUKTY").filter(function (p) { return ids.indexOf(String(p.id)) >= 0; })); } catch (e) { /* Magazyn niedostępny – CSV już pobrany */ }
    return { updated: n, at: teraz, wpMarked: wp };
  },

  "products.update": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var pola = ["name", "category", "origin", "dimensions", "material", "descriptionRaw", "usp",
      "descriptionShop", "descriptionFb", "descriptionIg", "weight", "tags", "location", "packageNo", "descriptionShort", "photoPrompt", "productDimensions"];
    if (d.photoPrompt !== undefined) upewnijKolumne_("PRODUKTY", "photoPrompt");
    if (d.productDimensions !== undefined) upewnijKolumne_("PRODUKTY", "productDimensions");
    var zm = {};
    if (d.clearAiError) zm.aiError = "";
    if (d.entity !== undefined && d.entity !== null && d.entity !== "") {
      if (d.entity !== "OFI" && d.entity !== "INCO") throw new Error("Podmiot to OFI albo INCO");
      if (d.entity !== p.entity) zm.entity = d.entity;
    }
    // EAN wpisany ręcznie (Dane produktu → Magazyn); pusty = EAN wewnętrzny z Symbolu
    if (d.ean !== undefined && d.ean !== null && String(d.ean).trim() !== String(p.ean || "")) {
      var nowyEan = String(d.ean).trim() || eanZNumeru_(parseInt(p.productId, 10));
      var bE = bladEan_(nowyEan, p);
      if (bE) throw new Error(bE);
      zm.ean = nowyEan;
    }
    pola.forEach(function (k) { if (d[k] !== undefined && d[k] !== null) zm[k] = d[k]; });
    if (d.attributes && typeof d.attributes === "object") {
      var at = {};
      Object.keys(d.attributes).forEach(function (k) { var v = String(d.attributes[k] || "").trim(); if (v) at[k] = v; });
      zm.attributes = at;
      synchronizujPola_(at && { attributes: at }, zm);
    }
    if (d.purchaseCost !== undefined) zm.purchaseCost = num_(d.purchaseCost);
    if (d.suggestedPrice !== undefined) zm.suggestedPrice = num_(d.suggestedPrice);
    if (d.quantity !== undefined) zm.quantity = parseInt(d.quantity, 10) || 1;
    // Warianty (produkt zmienny w WooCommerce): każdy wariant ma własny Symbol (SKU) i EAN wewnętrzny – nadawane tutaj.
    // [{ values: { "Wzór": "...", "Odcień bambusa": "...", ... }, photo: "<id pliku>", qty: 1, price: "" }]
    if (Array.isArray(d.variants)) {
      upewnijKolumne_("PRODUKTY", "variants");
      var war = zablokuj_(function () { return kodyWariantow_(oczyscWarianty_(d.variants), p.variants || [], d.productData || p.productData); });
      dopiszWooIdWariantom_(war, p.variants || []); // formularz nie odsyła ID z WP – zostają z poprzedniej wersji
      zm.variants = war;
      if (war.length) zm.quantity = war.reduce(function (a, v) { return a + v.qty; }, 0) || 1;
    }
    // „Dane produktu” jak w WooCommerce (typ, promocja, magazyn, wysyłka, dane celne, powiązane produkty)
    if (d.productData && typeof d.productData === "object") {
      upewnijKolumne_("PRODUKTY", "productData");
      zm.productData = oczyscDaneProduktu_(d.productData);
      // Zdjęcia WebP do sklepu ustawia tylko photos.saveWeb – formularz ich nie zmienia
      if (p.productData && p.productData.webImages) zm.productData.webImages = p.productData.webImages;
      // Stary Symbol z Subiekta INCO (import INCO / przeniesienie) też nie pochodzi z formularza
      if (p.productData && p.productData.inco) zm.productData.inco = p.productData.inco;
      if (zm.productData.type !== "variable" && !Array.isArray(d.variants)) zm.variants = [];
    }
    if (d.incoSymbol !== undefined) {
      var sI = symbolPrzeniesienia_(d.incoSymbol);
      var pdI = Object.assign({}, zm.productData || p.productData || {});
      if (sI) {
        var dupI = produktZSymbolemInco_(sI, p.id);
        if (dupI) throw new Error("Stary nr " + sI + " ma już produkt " + (dupI.name || "bez nazwy") + " (Symbol " + dupI.productId + ")");
        pdI.inco = Object.assign({}, pdI.inco || {}, { symbol: sI, transfer: true });
      } else if (pdI.inco && pdI.inco.transfer) delete pdI.inco;
      upewnijKolumne_("PRODUKTY", "productData");
      zm.productData = pdI;
    }
    var nowy = Object.assign({}, p, zm);
    // zgł. 30 (decyzja 14.12): rodzic z wariantami nie ma SKU (Symbolu) ani EAN – tylko znacznik R<id> w aplikacji.
    // Symbol rodzica wraca do puli. Po powrocie do produktu prostego dostaje nowy Symbol i EAN.
    if (rodzicBezKodow_(nowy)) {
      if (p.ean || zm.ean) zm.ean = "";
      if (String(p.productId) !== znacznikRodzica_(p.id)) zm.productId = znacznikRodzica_(p.id);
    } else if (czyZnacznikRodzica_(p.productId)) {
      zablokuj_(function () { zm.productId = String(nadajSymbol_()); });
      zm.ean = eanZNumeru_(parseInt(zm.productId, 10));
    }
    nowy = Object.assign({}, p, zm);
    zm.marginPercent = marza_(nowy.purchaseCost, nowy.suggestedPrice);
    var braki = brakujacePola_(nowy);
    zm.reviewFields = braki;
    zm.needsReview = braki.length > 0;
    if (["zarejestrowany", "do_uzupelnienia", "gotowy"].indexOf(p.status) >= 0) {
      zm.status = braki.length ? "do_uzupelnienia" : "gotowy";
    }
    zm.updatedAt = new Date().toISOString();
    zmien_("PRODUKTY", p.id, zm);
    if (zm.variants && zm.variants.length) {
      try { nazwijZdjeciaWariantow_(Object.assign({}, p, zm)); } catch (e) { loguj_(u, "BLAD nazwy zdjęć wariantów", "PRODUKTY", p.id, String(e.message || e)); }
    }
    if (p.driveFolderId && (nowy.category !== p.category || nowy.name !== p.name || String(nowy.productId) !== String(p.productId))) {
      try { folderDlaProduktu_(Object.assign({}, p, zm)); } catch (e) { loguj_(u, "BLAD folder", "PRODUKTY", p.id, String(e.message || e)); }
    }
    loguj_(u, "zmieniono produkt", "PRODUKTY", p.id, Object.keys(zm).join(", "));
    return { ok: true, stillMissing: braki };
  },

  /**
   * Edycja masowa (zgł. 36, jak „Edycja zbiorcza” w WordPressie). d = { ids: [...], set: { pole: wartość, ... },
   * attributes: { nazwa: wartość }, pricePercent: liczba (zmiana ceny o %) }. Puste pola nie są ruszane;
   * atrybuty są dopisywane do istniejących (nie kasują pozostałych). Każdy produkt idzie przez products.update.
   */
  "products.bulkUpdate": function (d, u) {
    var ids = (d.ids || []).map(Number).filter(Boolean);
    if (!ids.length) throw new Error("Zaznacz produkty");
    if (ids.length > 300) throw new Error("Naraz najwyżej 300 produktów");
    var DOZWOLONE = ["category", "origin", "material", "location", "packageNo", "tags", "weight", "dimensions", "productDimensions",
      "purchaseCost", "suggestedPrice", "entity"];
    var set = {};
    DOZWOLONE.forEach(function (k) { var v = (d.set || {})[k]; if (v !== undefined && v !== null && String(v).trim() !== "") set[k] = String(v).trim(); });
    var atr = {};
    Object.keys(d.attributes || {}).forEach(function (k) { var v = String(d.attributes[k] || "").trim(); if (k && v) atr[k] = v; });
    var proc = d.pricePercent === undefined || d.pricePercent === null || d.pricePercent === "" ? null : num_(d.pricePercent);
    if (!Object.keys(set).length && !Object.keys(atr).length && !proc) throw new Error("Nic do zmiany");
    var ok = 0, bledy = [];
    ids.forEach(function (id) {
      var p = znajdz_("PRODUKTY", id);
      if (!p) { bledy.push(id + ": nie ma produktu"); return; }
      var dd = Object.assign({ id: id }, set);
      if (Object.keys(atr).length) dd.attributes = Object.assign({}, p.attributes || {}, atr);
      if (proc && !set.suggestedPrice && num_(p.suggestedPrice)) dd.suggestedPrice = Math.round(num_(p.suggestedPrice) * (1 + proc / 100) * 100) / 100;
      try { AKCJE["products.update"](dd, u); ok++; } catch (e) { bledy.push((p.productId || id) + ": " + e.message); }
    });
    loguj_(u, "edycja masowa", "PRODUKTY", "", ok + " produktów: " + Object.keys(set).concat(Object.keys(atr).map(function (k) { return "attr:" + k; })).join(", ") + (proc ? ", cena " + proc + "%" : ""));
    return { updated: ok, errors: bledy };
  },

  /**
   * Usunięcie produktu: wiersz z PRODUKTY, folder na Dysku do kosza (30 dni na przywrócenie), anulowane oczekujące
   * etykiety, kod GS1 wraca do puli. Symbol jest wolny, o ile nie ma go już w Subiekcie (ST_OFI) ani wydrukowanej etykiety.
   */
  "products.delete": function (d, u) {
    wymagajAdmina_(u);
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    try { AKCJE["products.cancelPrint"]({ id: p.id }, u); } catch (e) { /* magazyn niedostępny – nie blokuje */ }
    var kosz = false;
    try { if (p.driveFolderId) { DriveApp.getFolderById(p.driveFolderId).setTrashed(true); kosz = true; } } catch (e) { /* folder już usunięty */ }
    zablokuj_(function () {
      var sh = karta_("PRODUKTY");
      var w = sh.getDataRange().getValues();
      var k = w[0].indexOf("id");
      for (var i = w.length - 1; i >= 1; i--) if (String(w[i][k]) === String(p.id)) { sh.deleteRow(i + 1); break; }
      if (p.gtin) {
        var g = karta_("KODY_GS1"), wg = g.getDataRange().getValues(), ng = wg[0];
        for (var j = 1; j < wg.length; j++) {
          if (String(wg[j][ng.indexOf("gtin")]) === String(p.gtin)) {
            ["status", "productId", "productRowId", "assignedAt", "assignedBy"].forEach(function (c) {
              g.getRange(j + 1, ng.indexOf(c) + 1).setValue(c === "status" ? "wolny" : "");
            });
          }
        }
      }
    });
    CacheService.getScriptCache().remove("zajeteMagazyn");
    var blad = bladSymbolu_(p.productId);
    loguj_(u, "usunięto produkt", "PRODUKTY", p.id, "Symbol " + p.productId + " · " + (p.name || "") + (blad ? " · Symbol nadal zajęty" : " · Symbol wolny"));
    return { ok: true, symbol: p.productId, symbolFree: !blad, symbolNote: blad, folderTrashed: kosz };
  },

  /**
   * Duplikat z importu WP → produkt, który już jest w aplikacji (np. wyeksportowany wcześniej z aplikacji).
   * d = { from: id duplikatu (źródło „woo”), into: id albo Symbol/znacznik R… produktu docelowego }.
   * Docelowy dostaje ID z WooCommerce rodzica i wariantów (po SKU albo wartościach atrybutów); duplikat znika.
   * Nic nie idzie do sklepu ani Subiekta.
   */
  "products.mergeWoo": function (d, u) {
    wymagajAdmina_(u);
    return zablokuj_(function () {
      var wszystkie = czytaj_("PRODUKTY");
      var z = wszystkie.filter(function (p) { return String(p.id) === String(d.from); })[0];
      if (!z) throw new Error("Produkt do połączenia nie istnieje");
      var cel = String(d.into || "").trim().toUpperCase();
      var c = wszystkie.filter(function (p) { return String(p.id) !== String(z.id) && (String(p.productId).toUpperCase() === cel || String(p.id) === cel); })[0];
      if (!c) throw new Error("Nie ma produktu " + d.into + " (wpisz znacznik R…, Symbol albo numer produktu)");
      if (!z.wooId) throw new Error("Ten produkt nie ma ID z WooCommerce – nie ma czego przenosić");
      if (c.wooId && String(c.wooId) !== String(z.wooId)) throw new Error(c.productId + " ma już inne ID w WooCommerce (" + c.wooId + ")");
      var war = JSON.parse(JSON.stringify(c.variants || []));
      var ile = dopiszWooIdWariantom_(war, z.variants || []);
      var zm = { wooId: String(z.wooId), variants: war, updatedAt: new Date().toISOString() };
      if (!(c.imageUrls || []).length && (z.imageUrls || []).length) zm.imageUrls = z.imageUrls;
      zmien_("PRODUKTY", c.id, zm);
      var sh = karta_("PRODUKTY"), w = sh.getDataRange().getValues(), k = w[0].indexOf("id");
      for (var i = w.length - 1; i >= 1; i--) if (String(w[i][k]) === String(z.id)) { sh.deleteRow(i + 1); break; }
      var brak = (c.variants || []).length - war.filter(function (v) { return v.wooId; }).length;
      loguj_(u, "połączono z produktem z WP", "PRODUKTY", c.id, z.productId + " → " + c.productId + " (ID WP " + z.wooId + ", warianty: " + ile + (brak ? ", bez ID: " + brak : "") + ")");
      return { into: c.id, productId: c.productId, wooId: z.wooId, variantIds: ile, missing: brak };
    });
  },

  "products.setStatus": function (d, u) {
    zmien_("PRODUKTY", d.id, { status: d.status, updatedAt: new Date().toISOString() });
    loguj_(u, "status " + d.status, "PRODUKTY", d.id, "");
    return { ok: true };
  },

  /** Dopisanie zdjęć do istniejącego produktu (z karty produktu). */
  /**
   * Edycja zdjęć produktu. d = { id, fileId, action: delete | main | left | right }
   * delete: plik idzie do kosza na Dysku (30 dni) i znika z produktu; main: zdjęcie na pierwsze miejsce
   * (pierwsze = główne w eksporcie i źródło packshotu); left/right: przesunięcie w kolejności.
   */
  "products.photos": function (d, u) {
    return zablokuj_(function () {
      var p = znajdz_("PRODUKTY", d.id);
      if (!p) throw new Error("Produkt nie istnieje");
      var f = d.fileId, zm = { updatedAt: new Date().toISOString() };
      var raw = (p.rawPhotos || []).slice();
      var i = raw.indexOf(f);
      if (d.action === "delete") {
        try { DriveApp.getFileById(f).setTrashed(true); } catch (e) { /* już usunięty */ }
        if (i >= 0) { raw.splice(i, 1); zm.rawPhotos = raw; }
        if (p.packshotId === f) zm.packshotId = "";
        if (p.detailPhotos) zm.detailPhotos = p.detailPhotos.filter(function (x) { return x !== f; });
      } else if (i >= 0) {
        var j = d.action === "main" ? 0 : d.action === "left" ? Math.max(0, i - 1) : Math.min(raw.length - 1, i + 1);
        raw.splice(i, 1); raw.splice(j, 0, f); zm.rawPhotos = raw;
      } else if (d.action === "main" && p.packshotId === f) {
        throw new Error("Packshot jest zawsze pokazywany jako pierwszy");
      } else throw new Error("Nie znam tego zdjęcia");
      zmien_("PRODUKTY", p.id, zm);
      loguj_(u, d.action === "delete" ? "usunięto zdjęcie" : "zmieniono kolejność zdjęć", "PRODUKTY", p.id, f);
      return Object.assign(p, zm);
    });
  },

  /** Ręczna zmiana Symbolu (SKU). d = { id, symbol } – numer musi być wolny; EAN wewnętrzny liczy się od nowa. */
  "products.changeSymbol": function (d, u) {
    return zablokuj_(function () {
      var p = znajdz_("PRODUKTY", d.id);
      if (!p) throw new Error("Produkt nie istnieje");
      if (rodzicBezKodow_(p)) {
        // Stary rodzic z numerem (np. 1489) → znacznik R<id> bez SKU i EAN, jak nowe produkty z wariantami (decyzja 14.12)
        if (czyZnacznikRodzica_(p.productId)) return p;
        if (!/^R/i.test(String(d.symbol || "").trim())) throw new Error("Produkt z wariantami nie ma Symbolu – Symbole mają warianty. Możesz tylko zamienić numer na znacznik " + znacznikRodzica_(p.id) + ".");
        var stR = String(p.productId), zmR = { productId: znacznikRodzica_(p.id), ean: "", updatedAt: new Date().toISOString() };
        // warianty bez SKU dostają Symbol z puli i EAN wewnętrzny
        if ((p.variants || []).some(function (v) { return !v.sku; })) zmR.variants = nadajWariantom_(oczyscWarianty_(p.variants), p.variants);
        zmien_("PRODUKTY", p.id, zmR);
        Object.assign(p, zmR);
        try {
          var itR = folderDlaProduktu_(p).getFiles();
          while (itR.hasNext()) { var plR = itR.next(); if (plR.getName().indexOf(stR + "_") === 0) plR.setName(zmR.productId + plR.getName().slice(stR.length)); }
        } catch (e) { /* folder dopasuje „Uporządkuj foldery” */ }
        CacheService.getScriptCache().remove("zajeteMagazyn");
        loguj_(u, "rodzic bez Symbolu", "PRODUKTY", p.id, stR + " → " + zmR.productId + " (Symbol " + stR + " zwolniony w aplikacji; w WordPressie i Subiekcie usuń go ręcznie)");
        return p;
      }
      var nr = parseInt(d.symbol, 10);
      if (String(nr) === String(p.productId)) return p;
      CacheService.getScriptCache().remove("zajeteMagazyn");
      var stary = parseInt(p.productId, 10);
      var bS = bladSymbolu_(d.symbol, p);
      if (bS) throw new Error(bS);
      var zm = { productId: String(nr), updatedAt: new Date().toISOString() };
      if (!p.ean || numerZEan_(p.ean) === stary) zm.ean = eanZNumeru_(nr);
      zmien_("PRODUKTY", p.id, zm);
      Object.assign(p, zm);
      try {
        var folder = folderDlaProduktu_(p);
        // pliki <stary Symbol>_RAW_01.jpg itd. dostają nowy Symbol w nazwie
        var it = folder.getFiles();
        while (it.hasNext()) {
          var plik = it.next();
          if (plik.getName().indexOf(stary + "_") === 0) plik.setName(nr + plik.getName().slice(String(stary).length));
        }
      } catch (e) { /* folder dopasuje „Uporządkuj foldery” */ }
      loguj_(u, "zmieniono Symbol", "PRODUKTY", p.id, stary + " → " + nr + (p.printedAt ? " (etykieta była już drukowana)" : ""));
      return p;
    });
  },

  /**
   * Sprawdzenie ręcznie wpisanego Symbolu i EAN (Dane produktu → Magazyn), zanim produkt zostanie zapisany.
   * d = { symbol?, ean?, id? } – id = produkt, który już ma te kody (edycja). Zwraca też następny wolny Symbol.
   */
  "codes.check": function (d) {
    var p = d.id ? znajdz_("PRODUKTY", d.id) : null;
    var out = { next: podgladSymbolu_() };
    if (String(d.symbol || "").trim()) { CacheService.getScriptCache().remove("zajeteMagazyn"); out.symbolError = bladSymbolu_(d.symbol, p) || ""; }
    if (String(d.ean || "").trim()) out.eanError = bladEan_(d.ean, p) || "";
    return out;
  },

  /** Wolne Symbole jak w generatorze: następny wolny i luki poniżej najwyższego zajętego. d = { limit? } */
  "symbols.free": function (d) {
    var z = zajeteSymbole_();
    var max = 0;
    Object.keys(z.zajete).forEach(function (k) { if (+k > max) max = +k; });
    var nastepny = nastepnyWolny_(z), luki = [], limit = Math.min(500, parseInt(d && d.limit, 10) || 200);
    for (var n = Math.max(1, parseInt(wlasciwosc_("SYMBOL_OD") || "1", 10)); n < max && luki.length < limit; n++) if (!z.zajete[n]) luki.push(n);
    var kolejne = [];
    for (var k = nastepny; kolejne.length < 10 && k <= SYMBOL_MAX; k++) if (!z.zajete[k]) kolejne.push(k);
    return { next: nastepny, max: max, gaps: luki, following: kolejne, taken: Object.keys(z.zajete).length };
  },

  "products.addPhotos": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (!(d.photos || []).length) throw new Error("Brak zdjęć");
    var folder = folderDlaProduktu_(p);
    var start = (p.rawPhotos || []).length;
    var nowe = d.photos.map(function (f, i) {
      var nazwa = p.productId + "_RAW_" + ("0" + (start + i + 1)).slice(-2) + rozszerzenie_(f.contentType, "jpg");
      return zapiszPlik_(folder, nazwa, f).getId();
    });
    zmien_("PRODUKTY", p.id, { rawPhotos: (p.rawPhotos || []).concat(nowe), driveFolderId: folder.getId(), updatedAt: new Date().toISOString() });
    loguj_(u, "dodano zdjęcia", "PRODUKTY", p.id, nowe.length + " szt.");
    return { added: nowe.length };
  },

  /**
   * Rozkłada głosówkę albo dyktowany tekst na pola produktu. Niczego nie zapisuje w produkcie –
   * zwraca propozycję do przejrzenia w formularzu. Głosówka trafia do folderu produktu (gdy podano id).
   * d = { id?, text?, voiceNote?: {contentBase64, contentType}, category? }
   */
  "ai.extract": function (d, u) {
    var ust = AKCJE["settings.get"]({}, null);
    var tekst = String(d.text || "").trim();
    var transkrypcja = "";
    if (d.voiceNote && d.voiceNote.contentBase64) {
      var blob = Utilities.newBlob(Utilities.base64Decode(d.voiceNote.contentBase64), d.voiceNote.contentType || "audio/mp4", "glosowka" + rozszerzenie_(d.voiceNote.contentType, "m4a"));
      var slowa = [];
      ust.dictionaries.forEach(function (s) { if (s.type === "lista" || s.type === "wiele") slowa = slowa.concat(s.values); });
      if (wlasciwosc_("OPENAI_KEY")) transkrypcja = transkrybuj_(blob, slowa);
      if (d.id) {
        try {
          var p = znajdz_("PRODUKTY", d.id);
          var folder = folderDlaProduktu_(p);
          var nr = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyMMdd-HHmm");
          zapiszPlik_(folder, p.productId + "_VOICE_" + nr + rozszerzenie_(d.voiceNote.contentType, "m4a"), d.voiceNote);
          zmien_("PRODUKTY", p.id, { transcription: [p.transcription, transkrypcja].filter(String).join("\n---\n"), driveFolderId: folder.getId() });
        } catch (e) { /* zapis pliku nie blokuje podpowiedzi */ }
      }
      tekst = [tekst, transkrypcja].filter(String).join("\n");
    }
    if (!tekst && d.voiceNote && !wlasciwosc_("OPENAI_KEY")) throw new Error("Głosówki nie są przepisywane (brak OpenAI) – podyktuj opis Wisprem w polu tekstowym");
    if (!tekst) throw new Error("Nagraj głosówkę albo wpisz tekst");
    var dane = wyciagnijDane_(tekst + (d.category ? "\n(Kategoria produktu: " + d.category + ")" : ""), ust.categories, ust.dictionaries);
    if (dane.category && ust.categories.indexOf(dane.category) < 0) delete dane.category;
    loguj_(u, "AI rozłożyło opis na pola", "PRODUKTY", d.id || "", Object.keys(dane).join(", "));
    return { transcription: transkrypcja, text: tekst, data: dane };
  },

  /** Opisy AI (sklep, krótki, FB, IG) z aktualnych danych produktu – nadpisuje poprzednie. */
  "products.generateDescriptions": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (d.draft) p = Object.assign(p, d.draft); // niezapisane zmiany z formularza
    var op = generujOpisy_(p, AKCJE["settings.get"]({}, null));
    var zm = { descriptionShop: op.shop || "", descriptionShort: op.short || "", descriptionFb: op.fb || "", descriptionIg: op.ig || "", updatedAt: new Date().toISOString() };
    // Dane celne z AI (kod HS, kraj, opis) – formularz wpisuje je do Dane produktu → Wysyłka
    var c = op.customs || {};
    var celne = { hsCode: String(c.hsCode || "").replace(/\D/g, "").slice(0, 10), customsCountry: /^[A-Za-z]{2}$/.test(String(c.country || "")) ? String(c.country).toUpperCase() : "",
      customsDescription: opisCelny_(c.description) };
    if (!d.preview) {
      upewnijKolumne_("PRODUKTY", "productData");
      var pd = Object.assign({}, p.productData || {});
      Object.keys(celne).forEach(function (k) { if (celne[k]) pd[k] = celne[k]; });
      zmien_("PRODUKTY", p.id, Object.assign({ aiError: "", productData: pd }, zm));
    }
    zm.customs = celne;
    loguj_(u, "AI napisało opisy", "PRODUKTY", p.id, "");
    return zm;
  },

  /**
   * Packshot z wybranego zdjęcia (domyślnie pierwszego) – Photoroom, zapis w folderze produktu.
   * Gdy wskazówka do zdjęcia (photoPrompt) wskazuje cechę, robi też zbliżenie na nią.
   */
  "products.packshot": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (!wlasciwosc_("PHOTOROOM_KEY")) throw new Error("Brak klucza Photoroom – Ustawienia → Integracje");
    var zrodlo = d.photoId || (p.rawPhotos || [])[0];
    if (!zrodlo) throw new Error("Produkt nie ma zdjęć");
    var wynik = zrobZdjeciaProduktu_(p, zrodlo, d.style, true);
    loguj_(u, "packshot " + wynik.styl, "PRODUKTY", p.id, zrodlo + (wynik.analiza ? " · " + JSON.stringify(wynik.analiza) : ""));
    return { packshotId: wynik.packshotId, detailId: wynik.detailId, style: wynik.styl, analysis: wynik.analiza, warning: wynik.ostrzezenie };
  },

  /**
   * Packshot zdjęcia wariantu (ten sam styl co główny), zapis jako <Symbol>_WARIANT_<czas>.jpg w folderze produktu.
   * Nie zmienia głównego packshotu – zwraca id pliku, który formularz ustawia jako zdjęcie wariantu. d = { id, photoId, style? }
   */
  "products.variantPackshot": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (!d.photoId) throw new Error("Wybierz zdjęcie wariantu");
    var blob = DriveApp.getFileById(d.photoId).getBlob();
    var analiza = analizaZdjecia_(blob, p, "");
    var wynik = packshot_(blob, p.category, d.style, analiza);
    var folder = p.driveFolderId ? DriveApp.getFolderById(p.driveFolderId) : folderDlaProduktu_(p);
    var wv = (p.variants || []).filter(function (v) { return v && v.photo === d.photoId; })[0];
    var plik = folder.createFile(wynik.blob.setName(wv && wv.sku ? nazwaZdjeciaWariantu_(p, wv, wynik.rozszerzenie)
      : p.productId + "_WARIANT_" + Utilities.formatDate(new Date(), "Europe/Warsaw", "yyMMdd-HHmmss") + wynik.rozszerzenie));
    try { plik.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* */ }
    loguj_(u, "packshot wariantu " + wynik.styl, "PRODUKTY", p.id, d.photoId);
    return { fileId: plik.getId(), style: wynik.styl };
  },

  // ─── Zdjęcia do sklepu w WebP ───
  // Przeglądarka pobiera oryginał (photos.source), koduje go do WebP i odsyła (photos.saveWeb).
  // Pliki WebP leżą w podfolderze „Sklep WebP” folderu produktu (synchronizacja zdjęć ich nie widzi),
  // a mapa oryginał → WebP jest w productData.webImages. Eksport CSV podaje WordPressowi pliki WebP.
  "photos.source": function (d) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (zdjeciaProduktu_(p).indexOf(String(d.fileId)) < 0) throw new Error("To zdjęcie nie należy do produktu");
    var blob = DriveApp.getFileById(d.fileId).getBlob();
    return { contentBase64: Utilities.base64Encode(blob.getBytes()), contentType: blob.getContentType() };
  },

  /** Nazwy plików zdjęć z folderu produktu: { id: { n: nazwa na Dysku, z: nazwa pliku źródłowego } }. Cache 5 min. d = { id } */
  "photos.names": function (d) {
    var c = CacheService.getScriptCache(), k = "nazwyZdjec_" + Number(d.id);
    var z = c.get(k);
    if (z) return JSON.parse(z);
    var p = znajdz_("PRODUKTY", d.id);
    if (!p || !p.driveFolderId) return {};
    var out = {};
    try {
      var it = DriveApp.getFolderById(p.driveFolderId).getFiles();
      while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) out[f.getId()] = { n: f.getName(), z: zrodloPliku_(f) }; }
    } catch (e) { return {}; }
    (p.variants || []).forEach(function (v) {
      if (v && v.photo && !out[v.photo] && !/^#/.test(v.photo)) { try { var g = DriveApp.getFileById(v.photo); out[v.photo] = { n: g.getName(), z: zrodloPliku_(g) }; } catch (e) { /* */ } }
    });
    try { c.put(k, JSON.stringify(out), 300); } catch (e) { /* za duże */ }
    return out;
  },

  "photos.saveWeb": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (zdjeciaProduktu_(p).indexOf(String(d.sourceId)) < 0) throw new Error("To zdjęcie nie należy do produktu");
    var folder = p.driveFolderId ? DriveApp.getFolderById(p.driveFolderId) : folderDlaProduktu_(p);
    var it = folder.getFoldersByName("Sklep WebP");
    var sklep = it.hasNext() ? it.next() : folder.createFolder("Sklep WebP");
    var typ = d.contentType === "image/jpeg" ? "image/jpeg" : "image/webp";
    var nazwa = String(d.name || p.productId).replace(/[^a-z0-9-]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() + (typ === "image/webp" ? ".webp" : ".jpg");
    var plik = zapiszPlik_(sklep, nazwa, { contentBase64: d.contentBase64, contentType: typ });
    return zablokuj_(function () {
      var swiezy = znajdz_("PRODUKTY", d.id);
      var pd = Object.assign({}, swiezy.productData && !Array.isArray(swiezy.productData) ? swiezy.productData : {});
      var mapa = Object.assign({}, pd.webImages || {});
      if (mapa[d.sourceId]) { try { DriveApp.getFileById(mapa[d.sourceId]).setTrashed(true); } catch (e) { /* */ } }
      mapa[d.sourceId] = plik.getId();
      pd.webImages = mapa;
      upewnijKolumne_("PRODUKTY", "productData");
      zmien_("PRODUKTY", swiezy.id, { productData: pd });
      loguj_(u, "zdjęcie do sklepu " + typ, "PRODUKTY", swiezy.id, nazwa);
      return { fileId: plik.getId(), webImages: mapa };
    });
  },

  /** Zbliżenie na cechę z wybranego zdjęcia: kadr z oryginału, nic nie jest generowane. d.focus = co pokazać (po polsku). */
  "products.detail": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (!wlasciwosc_("PHOTOROOM_KEY")) throw new Error("Brak klucza Photoroom – Ustawienia → Integracje");
    var zrodlo = d.photoId || (p.rawPhotos || [])[0];
    if (!zrodlo) throw new Error("Produkt nie ma zdjęć");
    var blob = DriveApp.getFileById(zrodlo).getBlob();
    var focus = "";
    var wskazowka = d.focus || p.photoPrompt;
    if (wskazowka) {
      var an = analizaZdjecia_(blob, p, wskazowka);
      focus = an && an.focus;
    }
    if (!focus) throw new Error("Napisz, na czym ma się skupić zbliżenie (np. „koliber z koralików”)");
    var plik = zapiszDetal_(p, zblizenie_(blob, focus));
    loguj_(u, "zbliżenie", "PRODUKTY", p.id, focus);
    return { fileId: plik.getId(), focus: focus };
  },

  /** Usuwa zbliżenie z produktu (plik idzie do kosza). */
  "products.removeDetail": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var lista = (p.detailPhotos || []).filter(function (f) { return f !== d.fileId; });
    try { DriveApp.getFileById(d.fileId).setTrashed(true); } catch (e) { /* */ }
    zmien_("PRODUKTY", p.id, { detailPhotos: lista, updatedAt: new Date().toISOString() });
    loguj_(u, "usunięto zbliżenie", "PRODUKTY", p.id, d.fileId);
    return { ok: true };
  },

  /** Porządkuje foldery wszystkich produktów według kategorii (np. po zmianie struktury). Można uruchamiać kilka razy. */
  "drive.reorganize": function (d, u) {
    wymagajAdmina_(u);
    var start = Date.now(), ok = 0, reszta = 0, bledy = 0;
    var kategorie = utworzFolderyKategorii_();
    czytaj_("PRODUKTY").forEach(function (p) {
      if (!p.driveFolderId) return;
      if (Date.now() - start > 4.5 * 60 * 1000) { reszta++; return; }
      try { p.driveFolderId = folderDlaProduktu_(p).getId(); synchronizujZdjecia_(p); ok++; } catch (e) { bledy++; }
    });
    loguj_(u, "porządek folderów", "PRODUKTY", "", ok + " ok, " + bledy + " błędów, zostało " + reszta);
    return { moved: ok, errors: bledy, remaining: reszta, categories: kategorie };
  },

  "products.stats": function () {
    var all = czytaj_("PRODUKTY");
    var byStatus = {};
    var zakup = 0, sprzedaz = 0;
    all.forEach(function (p) {
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
      zakup += parseFloat(p.purchaseCost) || 0;
      sprzedaz += parseFloat(p.suggestedPrice) || 0;
    });
    return {
      total: all.length, byStatus: byStatus,
      totalPurchase: Math.round(zakup * 100) / 100, totalSuggested: Math.round(sprzedaz * 100) / 100,
      needsReview: all.filter(function (p) { return p.needsReview; }).length,
    };
  },

  // ─── Kody GS1 ───
  "codes.state": function () {
    var pula = czytaj_("KODY_GS1");
    var wolne = pula.filter(function (k) { return k.status === "wolny"; }).length;
    var produkty = czytaj_("PRODUKTY");
    return {
      total: pula.length, free: wolne, assigned: pula.length - wolne,
      pool: pula,
      productsWithoutGtin: produkty.filter(function (p) { return !p.gtin; }).length,
      productsWithGtin: produkty.filter(function (p) { return !!p.gtin; }).length,
      lastSymbol: parseInt(wlasciwosc_("OSTATNI_SYMBOL") || "0", 10),
    };
  },

  /** Dodanie puli: albo lista gotowych kodów (codes), albo prefiks firmy + zakres numerów. */
  "codes.addPool": function (d, u) {
    wymagajAdmina_(u);
    var kody = [];
    if (d.codes && d.codes.length) {
      d.codes.forEach(function (k) {
        k = String(k).replace(/\D/g, "");
        if (k.length === 12) k = k + cyfraKontrolna_(k);
        if (k.length !== 13 || cyfraKontrolna_(k.slice(0, 12)) !== k[12]) throw new Error("Zły kod: " + k);
        kody.push(k);
      });
    } else {
      var pref = String(d.prefix || "").replace(/\D/g, "");
      if (pref.length < 6 || pref.length > 11) throw new Error("Prefiks GS1 ma mieć 6–11 cyfr");
      var dl = 12 - pref.length, od = parseInt(d.from, 10), doN = parseInt(d.to, 10);
      if (!(od >= 0) || !(doN >= od) || String(doN).length > dl) throw new Error("Zły zakres numerów");
      for (var n = od; n <= doN; n++) {
        var b = pref + ("000000000000" + n).slice(-dl);
        kody.push(b + cyfraKontrolna_(b));
      }
    }
    return zablokuj_(function () {
      var juz = {};
      czytaj_("KODY_GS1").forEach(function (k) { juz[k.gtin] = true; });
      var nowe = kody.filter(function (k) { return !juz[k]; }).map(function (k) {
        return { gtin: k, status: "wolny", productId: "", productRowId: "", assignedAt: "", assignedBy: "", notes: d.notes || "" };
      });
      if (nowe.length) dopiszWiele_("KODY_GS1", nowe);
      loguj_(u, "dodano pulę GS1", "KODY_GS1", "", nowe.length + " kodów");
      return { added: nowe.length, skipped: kody.length - nowe.length };
    });
  },

  "codes.assignGtin": function (d, u) {
    return zablokuj_(function () {
      var p = znajdz_("PRODUKTY", d.id);
      if (!p) throw new Error("Produkt nie istnieje");
      if (p.gtin) return { gtin: p.gtin, already: true };
      var pula = czytaj_("KODY_GS1");
      var wolny = null;
      for (var i = 0; i < pula.length; i++) if (pula[i].status === "wolny") { wolny = pula[i]; break; }
      if (!wolny) throw new Error("Brak wolnych kodów GS1 – dokup pulę i dodaj ją w zakładce Kody");
      zmienPo_("KODY_GS1", "gtin", wolny.gtin, {
        status: "przydzielony", productId: p.productId, productRowId: p.id,
        assignedAt: new Date().toISOString(), assignedBy: u.nazwa,
      });
      zmien_("PRODUKTY", p.id, { gtin: wolny.gtin, updatedAt: new Date().toISOString() });
      loguj_(u, "przydzielono GS1", "PRODUKTY", p.id, wolny.gtin);
      return { gtin: wolny.gtin };
    });
  },

  // ─── Zgłoszenia ───
  "reports.list": function () {
    return czytaj_("ZGLOSZENIA").sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  },

  "reports.create": function (d, u) {
    if (!d.title && !d.description) throw new Error("Opisz problem albo pomysł");
    var zrzut = "";
    if (d.screenshot) {
      var folder = podfolder_(folderGlowny_(), "Zgłoszenia");
      zrzut = zapiszPlik_(folder, "zgloszenie_" + Date.now() + (String(d.screenshot.contentType || "").indexOf("jpeg") >= 0 ? ".jpg" : ".png"), d.screenshot).getId();
    }
    return zablokuj_(function () {
      var teraz = new Date().toISOString();
      var z = {
        id: nastepneId_("ZGLOSZENIA"), type: d.type === "pomysl" ? "pomysl" : "problem",
        title: d.title || "", description: d.description || "", screen: d.screen || "",
        appVersion: d.appVersion || "", device: d.device || "", screenshotId: zrzut, status: "nowe",
        priority: d.priority || "normalny", response: "", createdAt: teraz, createdBy: u.nazwa, updatedAt: teraz,
      };
      dopisz_("ZGLOSZENIA", z);
      loguj_(u, "zgłoszenie " + z.type, "ZGLOSZENIA", z.id, z.title);
      return { id: z.id };
    });
  },

  "reports.update": function (d, u) {
    var zm = { updatedAt: new Date().toISOString() };
    ["status", "priority", "response"].forEach(function (k) { if (d[k] !== undefined) zm[k] = d[k]; });
    zmien_("ZGLOSZENIA", d.id, zm);
    loguj_(u, "zmiana zgłoszenia", "ZGLOSZENIA", d.id, JSON.stringify(zm));
    return { ok: true };
  },

  // ─── Druk etykiet: zlecenie do kolejki generatora OFI ───
  /**
   * d: {id, qty, useGtin, variant: ""|sku wariantu|"*" (wszystkie warianty), label: {szablon, kod, rzedy:[{typ, t}]}}
   * Etykieta trafia do kolumny „Etykieta” (JSON) – wartości (cena, lokalizacja, nazwa, wariant) liczy aplikacja,
   * generator tylko je rysuje. Pusta kolumna = dotychczasowa etykieta EAN-13.
   */
  "products.printLabel": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
    if (!id) throw new Error("Brak MAGAZYN_ARKUSZ_ID we Właściwościach skryptu");
    var war = wariantyDoDruku_(p);
    var cele = [];
    if (d.variant === "*") {
      war.forEach(function (v) { if (v.sku) cele.push({ v: v, q: Math.max(1, parseInt(v.qty, 10) || 1) }); });
      if (!cele.length) throw new Error("Warianty nie mają jeszcze SKU – zapisz produkt, żeby je nadać");
    } else if (d.variant) {
      var v = war.filter(function (x) { return String(x.sku) === String(d.variant); })[0];
      if (!v) throw new Error("Nie ma wariantu o SKU " + d.variant);
      cele.push({ v: v, q: 0 });
    } else cele.push({ v: null, q: 0 });
    var iloscDomyslna = Math.max(1, Math.min(99, parseInt(d.qty, 10) || parseInt(p.quantity, 10) || 1));
    var wiersze = cele.map(function (c) {
      var v = c.v, kod = v ? (d.useGtin && v.gtin ? v.gtin : v.ean) : (d.useGtin && p.gtin ? p.gtin : p.ean);
      if (!kod) throw new Error((v ? "Wariant " + v.sku : "Produkt") + " nie ma kodu");
      var opisW = v ? Object.keys(v.values || {}).map(function (k) { return v.values[k]; }).join(" / ") : "";
      return { sym: v ? v.sku : p.productId, nazwa: czystyTekstEtykiety_((p.name || "") + (opisW ? " – " + opisW : "")), kod: kod,
        q: c.q && d.variant === "*" ? Math.min(99, c.q) : iloscDomyslna, et: etykietaJson_(d.label, p, v, opisW) };
    });
    var ids = zablokuj_(function () {
      var ss = SpreadsheetApp.openById(id);
      var sh = ss.getSheetByName(DRUK_KARTA);
      if (!sh) {
        sh = ss.insertSheet(DRUK_KARTA);
        sh.getRange(1, 1, 1, DRUK_KOLUMNY.length).setValues([DRUK_KOLUMNY]).setFontWeight("bold");
        sh.setFrozenRows(1);
      }
      var nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
      if (nag.indexOf("Etykieta") < 0) { sh.getRange(1, nag.length + 1).setValue("Etykieta").setFontWeight("bold"); nag.push("Etykieta"); }
      var dzien = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyyMMdd");
      var ist = {}, kId = nag.indexOf("ID");
      if (sh.getLastRow() > 1 && kId >= 0) sh.getRange(2, kId + 1, sh.getLastRow() - 1, 1).getValues().forEach(function (x) { ist[String(x[0])] = 1; });
      var nr = 0;
      return wiersze.map(function (r) {
        var zid;
        do { nr++; zid = "MP-" + dzien + "-" + ("000" + nr).slice(-4); } while (ist[zid]);
        ist[zid] = 1;
        var w = { ID: zid, Data: new Date(), Kto: u.nazwa, Symbol: r.sym, Nazwa: r.nazwa, Kod: "'" + r.kod,
          Ilosc: r.q, Zrodlo: "Manager Products", Status: "Oczekuje", Wydrukowano: "", Etykieta: r.et };
        sh.appendRow(nag.map(function (k) { return w[k] !== undefined ? w[k] : ""; }));
        return zid;
      });
    });
    zmien_("PRODUKTY", p.id, { printedAt: new Date().toISOString() });
    var suma = wiersze.reduce(function (a, r) { return a + r.q; }, 0);
    loguj_(u, "zlecono druk etykiety", "PRODUKTY", p.id, wiersze.map(function (r) { return r.sym + "×" + r.q; }).join(", ") +
      (d.label && d.label.szablon ? " · " + d.label.szablon : ""));
    return { id: ids[0], ids: ids, code: wiersze[0].kod, qty: suma, count: wiersze.length };
  },

  /** Anuluje oczekujące zlecenia druku produktu (status „Anulowane” w DRUK_KOLEJKA) – generator ich nie pokaże. */
  "products.cancelPrint": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var skuWar = {};
    wariantyDoDruku_(p).forEach(function (v) { if (v.sku) skuWar[String(v.sku)] = true; });
    var ile = zablokuj_(function () {
      var sh = SpreadsheetApp.openById(wlasciwosc_("MAGAZYN_ARKUSZ_ID")).getSheetByName(DRUK_KARTA);
      if (!sh || sh.getLastRow() < 2) return 0;
      var w = sh.getDataRange().getValues();
      var nag = w[0].map(function (v) { return String(v).trim(); });
      var kId = nag.indexOf("ID"), kSt = nag.indexOf("Status"), kKod = nag.indexOf("Kod"), kSym = nag.indexOf("Symbol");
      var n = 0;
      for (var i = 1; i < w.length; i++) {
        var nasz = String(w[i][kId]).indexOf("MP-") === 0 &&
          (String(w[i][kSym]).trim() === String(p.productId) || skuWar[String(w[i][kSym]).trim()] || String(w[i][kKod]).replace(/^'/, "").trim() === String(p.ean) || (d.code && String(w[i][kKod]).replace(/^'/, "").trim() === String(d.code)));
        if (nasz && String(w[i][kSt]).trim() === "Oczekuje") { sh.getRange(i + 1, kSt + 1).setValue("Anulowane"); n++; }
      }
      return n;
    });
    CacheService.getScriptCache().remove("zajeteMagazyn");
    loguj_(u, "anulowano druk", "PRODUKTY", p.id, ile + " zleceń");
    return { cancelled: ile };
  },

  /** Oczekujące zlecenia etykiet produktu i jego wariantów (lista w oknie „Do kolejki etykiet”). */
  "labels.pending": function (d) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    if (!wlasciwosc_("MAGAZYN_ARKUSZ_ID")) return { items: [] };
    return { items: zleceniaProduktu_(p).wiersze.map(function (r) { delete r.row; return r; }) };
  },

  /** Usuwa (status „Anulowane”) jedno niewydrukowane zlecenie z MP; generator go nie pokaże. */
  "labels.cancel": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var ok = zablokuj_(function () {
      var z = zleceniaProduktu_(p), r = z.wiersze.filter(function (x) { return x.id === String(d.orderId); })[0];
      if (!r) return false;
      z.sh.getRange(r.row, z.nag.indexOf("Status") + 1).setValue("Anulowane");
      return true;
    });
    if (!ok) throw new Error("Tego zlecenia nie ma już w kolejce (wydrukowane albo usunięte)");
    CacheService.getScriptCache().remove("zajeteMagazyn");
    loguj_(u, "usunięto zlecenie etykiety", "PRODUKTY", p.id, d.orderId);
    return { ok: true };
  },

  // ─── Import i dopasowanie produktów z WooCommerce ───
  /**
   * rows: [{wooId, sku, gtin, name, category, price, status, stock, images: [url], parentId, type}]
   * Dopasowanie po SKU (= Symbol): istniejący produkt dostaje wooId i brakujące pola,
   * nowy trafia do PRODUKTY ze źródłem „woo”. Nic nie jest wysyłane do sklepu.
   */
  "products.importWoo": function (d, u) {
    wymagajAdmina_(u);
    var rows = d.rows || [];
    return zablokuj_(function () {
      var po = {}, poWoo = {}, poSkuWariantu = {};
      czytaj_("PRODUKTY").forEach(function (p) {
        if (p.productId) po[String(p.productId)] = p;
        if (p.wooId) poWoo[String(p.wooId)] = p;
        (Array.isArray(p.variants) ? p.variants : []).forEach(function (v) { if (v && v.sku) poSkuWariantu[String(v.sku)] = p; });
      });
      var uzupWar = 0;
      var nowe = [], zmiany = 0, pominiete = 0, nastId = nastepneId_("PRODUKTY"), paczka = {};
      var teraz = new Date().toISOString();
      rows.forEach(function (r) {
        var sku = String(r.sku || "").trim();
        // Rodzic z wariantami bez SKU (zgł. 30) – dopasowanie po ID w WooCommerce, w aplikacji znacznik R<id>
        var rodzicBezSku = !sku && r.type === "variable" && r.wooId;
        if (!sku && !rodzicBezSku) { pominiete++; return; }
        if (rodzicBezSku) {
          // Ten sam produkt już w aplikacji: po ID z WP, a gdy go nie zna (eksport z aplikacji) – po SKU któregoś wariantu
          var zn = poWoo[String(r.wooId)];
          (r.variants || []).forEach(function (v) { if (!zn && v.sku && poSkuWariantu[String(v.sku)]) zn = poSkuWariantu[String(v.sku)]; });
          sku = zn ? String(zn.productId) : znacznikRodzica_(nastId);
        }
        // Rodzic z SKU w WP i warianty bez SKU = kody na rodzicu (jak stare kuripe)
        var pdWar = { type: "variable", variantAttrs: r.variantAttrs || [] };
        if (!rodzicBezSku && (r.variants || []).length && !r.variants.some(function (v) { return v.sku; })) pdWar.codes = "parent";
        var ean = /^1234567\d{6}$/.test(r.gtin || "") ? r.gtin : "";
        var gtin = r.gtin && !ean ? r.gtin : "";
        // Najpierw po ID z WooCommerce: produkt mógł w aplikacji dostać inny Symbol albo znacznik R… (stare SKU zostało w WP)
        var ist = (r.wooId && poWoo[String(r.wooId)]) || po[sku];
        if (ist) {
          var zm = { wooId: String(r.wooId || "") };
          if (!ist.ean && ean) zm.ean = ean;
          if (!ist.gtin && gtin) zm.gtin = gtin;
          if (!ist.name && r.name) zm.name = r.name;
          if (!ist.category && r.category) zm.category = r.category;
          if (!(ist.imageUrls || []).length && (r.images || []).length) zm.imageUrls = r.images;
          if (!ist.tags && r.tags) zm.tags = r.tags;
          if (r.attributes && Object.keys(r.attributes).length) zm.attributes = Object.assign({}, r.attributes, ist.attributes || {});
          if ((r.variants || []).length && !(ist.variants || []).length) {
            zm.variants = r.variants;
            zm.productData = Object.assign({}, ist.productData || {}, pdWar);
          } else if ((r.variants || []).length) {
            // Warianty zostają z aplikacji (SKU, stany, zdjęcia) – dochodzi tylko ID wariantu w WP, potrzebne do aktualizacji
            var wIst = JSON.parse(JSON.stringify(ist.variants || []));
            var ile = dopiszWooIdWariantom_(wIst, r.variants);
            if (ile) { zm.variants = wIst; uzupWar += ile; }
          }
          paczka[ist.id] = zm;
          zmiany++;
          return;
        }
        var p = {
          id: nastId++, shipmentId: "", productId: sku, ean: ean, gtin: gtin, entity: d.entity || "OFI",
          name: r.name || "", category: r.category || "", suggestedPrice: num_(r.price),
          // Produkt z wariantami: liczba sztuk = suma wariantów (warianty bez SKU, SKU i EAN na rodzicu)
          quantity: (r.variants || []).length ? r.variants.reduce(function (a, v) { return a + (parseInt(v.qty, 10) || 0); }, 0) : parseInt(r.stock, 10) || 1,
          variants: r.variants || [], productData: (r.variants || []).length ? pdWar : {},
          status: r.status === "1" ? "opublikowany" : "gotowy", needsReview: false, reviewFields: [],
          rawPhotos: [], imageUrls: r.images || [], wooId: String(r.wooId || ""), source: "woo",
          tags: r.tags || "", weight: r.weight || "", attributes: r.attributes || {}, origin: r.origin || "",
          createdAt: teraz, updatedAt: teraz, createdBy: u.nazwa,
        };
        synchronizujPola_(p, p);
        po[sku] = p;
        nowe.push(p);
      });
      zmienWiele_("PRODUKTY", paczka);
      if (nowe.length) dopiszWiele_("PRODUKTY", nowe);
      loguj_(u, "import WooCommerce", "PRODUKTY", "", nowe.length + " nowych, " + zmiany + " dopasowanych" + (uzupWar ? ", ID wariantów z WP: " + uzupWar : ""));
      return { added: nowe.length, matched: zmiany, skipped: pominiete, variantIds: uzupWar };
    });
  },

  // ─── Import z Subiekta GT INCO (karta ST_INCO w arkuszu Magazyn) ───
  /** Wszystkie pozycje z ST_INCO (eksport z Subiekta INCO) – aplikacja robi z nich raport przed importem. */
  "inco.read": function () {
    return { rows: wierszeStInco_(), last: PropertiesService.getScriptProperties().getProperty("INCO_STANY_OSTATNIO") || "" };
  },

  /**
   * rows: [{symbol, ean, name, group, unit, type, price, priceNet, description, location, stock, category}]
   * Dopasowanie: ten sam Symbol, ten sam stary Symbol INCO (po ujednoliceniu) albo ten sam EAN.
   * Dopasowany produkt dostaje tylko brakujące pola i odnośnik do INCO; nowy trafia do PRODUKTY z kodami z Subiekta
   * (np. N123) – nowe Symbole/EAN nadaje osobno „Ujednolić kody”. Nic nie jest zmieniane w Subiekcie ani w sklepie.
   */
  "products.importInco": function (d, u) {
    wymagajAdmina_(u);
    var rows = d.rows || [];
    return zablokuj_(function () {
      var wszystkie = czytaj_("PRODUKTY");
      var poSym = {}, poEan = {};
      wszystkie.forEach(function (p) {
        if (p.productId) poSym[String(p.productId)] = p;
        var st = symbolInco_(p); if (st) poSym[st] = poSym[st] || p;
        if (p.ean) poEan[String(p.ean)] = p;
        if (p.gtin) poEan[String(p.gtin)] = p;
      });
      var nowe = [], zmiany = 0, pominiete = 0, nastId = nastepneId_("PRODUKTY"), paczka = {};
      var teraz = new Date().toISOString();
      rows.forEach(function (r) {
        var sym = String(r.symbol || "").trim();
        if (!sym) { pominiete++; return; }
        var kod = String(r.ean || "").trim();
        var dobry = /^\d{13}$/.test(kod) && cyfraKontrolna_(kod.slice(0, 12)) === kod.slice(-1);
        var ean = dobry && kod.indexOf(EAN_PREFIKS) === 0 ? kod : "";
        var gtin = dobry && !ean ? kod : "";
        var inco = { symbol: sym, ean: kod, group: r.group || "", unit: r.unit || "", type: r.type || "", importedAt: teraz };
        var ist = poSym[sym] || (dobry && poEan[kod]);
        if (ist) {
          var pd = Object.assign({}, ist.productData || {});
          pd.inco = Object.assign({}, pd.inco || {}, inco, { symbol: (pd.inco && pd.inco.symbol) || sym });
          var zm = { productData: pd };
          if (!ist.ean && ean && !poEan[ean]) zm.ean = ean;
          if (!ist.gtin && gtin && !poEan[gtin]) zm.gtin = gtin;
          if (!ist.name && r.name) zm.name = r.name;
          if (!ist.category && r.category) zm.category = r.category;
          if (!ist.suggestedPrice && num_(r.price)) zm.suggestedPrice = num_(r.price);
          if (!ist.packageNo && r.location) zm.packageNo = r.location;
          if (!ist.descriptionRaw && r.description) zm.descriptionRaw = r.description;
          if (!ist.entity) zm.entity = "INCO";
          paczka[ist.id] = zm;
          zmiany++;
          return;
        }
        var p = {
          id: nastId++, shipmentId: "", productId: sym, ean: ean, gtin: gtin, entity: "INCO",
          name: r.name || "", category: r.category || "", suggestedPrice: num_(r.price),
          quantity: Math.max(0, parseInt(String(r.stock).replace(/\s/g, ""), 10) || 0),
          descriptionRaw: r.description || "", packageNo: r.location || "",
          variants: [], productData: { inco: inco },
          status: "do_uzupelnienia", needsReview: false, reviewFields: [],
          rawPhotos: [], imageUrls: [], source: "inco", attributes: {},
          createdAt: teraz, updatedAt: teraz, createdBy: u.nazwa,
        };
        poSym[sym] = p;
        if (ean) poEan[ean] = p;
        if (gtin) poEan[gtin] = p;
        nowe.push(p);
      });
      zmienWiele_("PRODUKTY", paczka);
      if (nowe.length) dopiszWiele_("PRODUKTY", nowe);
      CacheService.getScriptCache().remove("stanyInco");
      loguj_(u, "import Subiekt INCO", "PRODUKTY", "", nowe.length + " nowych, " + zmiany + " dopasowanych");
      return { added: nowe.length, matched: zmiany, skipped: pominiete };
    });
  },

  /** Produkty z kodami spoza schematu (np. N123, inne EAN) i propozycja nowych Symboli/EAN. d = { ids? } */
  "inco.unifyPreview": function (d) {
    return { items: propozycjaKodow_(d.ids) };
  },

  /**
   * Zapisuje nowe Symbole/EAN w aplikacji (stare zostają w productData.inco – mapa do zmiany w Subiekcie).
   * d = { ids } – tylko wybrane produkty. Subiekt i sklep bez zmian.
   */
  "inco.unify": function (d, u) {
    wymagajAdmina_(u);
    if (!(d.ids || []).length) throw new Error("Nie wybrano produktów");
    return zablokuj_(function () {
      CacheService.getScriptCache().remove("zajeteMagazyn");
      var lista = propozycjaKodow_(d.ids);
      var teraz = new Date().toISOString(), paczka = {}, max = parseInt(wlasciwosc_("OSTATNI_SYMBOL") || "0", 10);
      var wg = {};
      czytaj_("PRODUKTY").forEach(function (p) { wg[p.id] = p; });
      lista.forEach(function (x) {
        var p = wg[x.id];
        if (!p || x.error) return;
        var pd = Object.assign({}, p.productData || {});
        pd.inco = Object.assign({}, pd.inco || {});
        if (!pd.inco.symbol) pd.inco.symbol = String(p.productId);
        if (pd.inco.ean === undefined) pd.inco.ean = String(p.ean || p.gtin || "");
        pd.inco.oldSymbol = String(p.productId);
        pd.inco.oldEan = String(p.ean || "");
        pd.inco.unifiedAt = teraz;
        paczka[p.id] = { productId: String(x.newSymbol), ean: x.newEan, productData: pd, updatedAt: teraz };
        if (x.newSymbol > max) max = x.newSymbol;
      });
      zmienWiele_("PRODUKTY", paczka);
      PropertiesService.getScriptProperties().setProperty("OSTATNI_SYMBOL", String(max));
      CacheService.getScriptCache().remove("zajeteMagazyn");
      loguj_(u, "ujednolicono kody INCO", "PRODUKTY", "", Object.keys(paczka).length + " produktów");
      return { changed: Object.keys(paczka).length, items: lista };
    });
  },

  /** Mapa stary → nowy dla wszystkich ujednoliconych produktów (do zmiany kodów w Subiekcie INCO). */
  "inco.map": function () {
    return czytaj_("PRODUKTY").filter(function (p) { return p.productData && p.productData.inco && p.productData.inco.unifiedAt; })
      .map(function (p) {
        var i = p.productData.inco;
        return { id: p.id, name: p.name, oldSymbol: i.symbol, oldEan: i.ean || "", newSymbol: String(p.productId), newEan: String(p.ean || ""), at: i.unifiedAt };
      });
  },

  // ─── Ustawienia ───
  "settings.get": function (d, u) {
    // Ustawienia, kategorie i słowniki zmieniają się rzadko: pamięć podręczna 5 min, kasowana po każdej zmianie z aplikacji
    var c = CacheService.getScriptCache(), z = c.get("ustawieniaApp");
    if (z) { try { var zc = JSON.parse(z); zc.role = u ? u.rola : ""; return zc; } catch (e) { /* liczymy od nowa */ } }
    var o = {};
    czytaj_("USTAWIENIA").forEach(function (r) { o[r.klucz] = r.wartosc; });
    o.categories = kategorie_();
    // Aktywne słowniki z aktywnymi wartościami – do formularzy i podpowiedzi
    o.dictionaries = slowniki_().filter(function (s) { return s.active; }).map(function (s) {
      return { name: s.name, kind: s.kind, type: s.type, categories: s.categories, field: s.field, description: s.description,
        values: s.items.filter(function (i) { return i.aktywna; }).map(function (i) { return i.wartosc; }) };
    });
    o.ai = {
      transkrypcja: !!wlasciwosc_("OPENAI_KEY"),
      tekst: !!(wlasciwosc_("ANTHROPIC_KEY") || wlasciwosc_("OPENAI_KEY")),
      packshot: !!wlasciwosc_("PHOTOROOM_KEY"),
      magazyn: !!wlasciwosc_("MAGAZYN_ARKUSZ_ID"),
    };
    o.apiVersion = WERSJA_API;
    o.scriptVersion = WERSJA_SKRYPTU;
    try { var js = JSON.stringify(o); if (js.length < 95000) c.put("ustawieniaApp", js, 300); } catch (e) { /* bez pamięci */ }
    o.role = u ? u.rola : "";
    return o;
  },

  /**
   * Konfigurator numeru opakowania (jak spis z telefonu w aplikacji Magazyn): człony, np. SC + 9 + /2 = „SC9/2”.
   * Każdy użytkownik może dopisać wartość albo nowy człon – zapis w USTAWIENIA, klucz KONFIGURATOR_OPAKOWAN (JSON).
   * d.segments = [{ name, sep, values: [..] }]
   */
  "packageConfig.save": function (d, u) {
    var seg = (d.segments || []).map(function (x) {
      var vals = [];
      (x.values || []).forEach(function (v) { v = String(v || "").trim().toUpperCase(); if (v && vals.indexOf(v) < 0) vals.push(v); });
      return { name: String(x.name || "").trim() || "Człon", sep: String(x.sep || "").slice(0, 3), values: vals };
    }).filter(function (x) { return x.values.length || x.name; });
    if (!seg.length) throw new Error("Konfigurator musi mieć co najmniej jeden człon");
    return zablokuj_(function () {
      var sh = karta_("USTAWIENIA");
      var w = sh.getDataRange().getValues();
      var json = JSON.stringify(seg);
      for (var i = 1; i < w.length; i++) {
        if (w[i][0] === "KONFIGURATOR_OPAKOWAN") { sh.getRange(i + 1, 2).setValue(json); loguj_(u, "zmieniono konfigurator opakowań", "USTAWIENIA", "", ""); return { ok: true, segments: seg }; }
      }
      sh.appendRow(["KONFIGURATOR_OPAKOWAN", json, "Człony numeru opakowania (aplikacja)"]);
      loguj_(u, "zmieniono konfigurator opakowań", "USTAWIENIA", "", "");
      return { ok: true, segments: seg };
    });
  },

  /** Teksty marki i inne ustawienia z karty USTAWIENIA. */
  "settings.save": function (d, u) {
    wymagajAdmina_(u);
    var wartosci = d.values || {};
    return zablokuj_(function () {
      var sh = karta_("USTAWIENIA");
      var w = sh.getDataRange().getValues();
      Object.keys(wartosci).forEach(function (k) {
        if (!/^[A-Za-z0-9_]+$/.test(k)) return;
        var znaleziony = false;
        for (var i = 1; i < w.length; i++) {
          if (w[i][0] === k) { sh.getRange(i + 1, 2).setValue(String(wartosci[k])); znaleziony = true; break; }
        }
        if (!znaleziony) sh.appendRow([k, String(wartosci[k]), ""]);
      });
      loguj_(u, "zmieniono ustawienia", "USTAWIENIA", "", Object.keys(wartosci).join(", "));
      return { ok: true };
    });
  },

  // ─── Słowniki i kategorie ───
  "dict.get": function () {
    var kat = czytaj_("KATEGORIE").filter(function (r) { return r.sciezka; }).map(function (r) {
      return { sciezka: String(r.sciezka).trim(), aktywna: String(r.aktywna).toUpperCase() !== "NIE" };
    });
    if (!kat.length) kat = DOMYSLNE_KATEGORIE.map(function (k) { return { sciezka: k, aktywna: true }; });
    var produkty = czytaj_("PRODUKTY");
    var uzycie = {};
    produkty.forEach(function (p) { if (p.category) uzycie[p.category] = (uzycie[p.category] || 0) + 1; });
    var sl = slowniki_().map(function (s) {
      var licz = {};
      produkty.forEach(function (p) {
        wartosciAtrybutu_(p, s).forEach(function (v) { licz[v] = (licz[v] || 0) + 1; });
      });
      s.items.forEach(function (i) { i.uses = licz[i.wartosc] || 0; });
      return s;
    });
    return { categories: kat, categoryUses: uzycie, dictionaries: sl };
  },

  /**
   * Zapis drzewa kategorii. items: [{sciezka, aktywna}], renames: [{from, to}].
   * Zmiana nazwy przenosi też produkty (ich kategorię i podkategorie) na nową ścieżkę.
   */
  "dict.saveCategories": function (d, u) {
    wymagajAdmina_(u);
    var items = (d.items || []).map(function (r) {
      return { sciezka: String(r.sciezka || "").split(">").map(function (x) { return x.trim(); }).filter(String).join(" > "), aktywna: r.aktywna !== false };
    }).filter(function (r) { return r.sciezka; });
    if (!items.length) throw new Error("Lista kategorii jest pusta");
    var widziane = {};
    items = items.filter(function (r) { if (widziane[r.sciezka]) return false; widziane[r.sciezka] = true; return true; });
    // Brakujący rodzice (np. „A > B > C” bez „A > B”) są dodawani automatycznie
    items.slice().forEach(function (r) {
      var cz = r.sciezka.split(" > ");
      for (var n = 1; n < cz.length; n++) {
        var rodzic = cz.slice(0, n).join(" > ");
        if (!widziane[rodzic]) { widziane[rodzic] = true; items.push({ sciezka: rodzic, aktywna: true }); }
      }
    });
    items.sort(function (a, b) { return a.sciezka.localeCompare(b.sciezka, "pl"); });
    return zablokuj_(function () {
      var stare = czytaj_("KATEGORIE").map(function (k) { return String(k.sciezka || "").trim(); }).filter(String);
      var sh = karta_("KATEGORIE");
      if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(2, sh.getLastColumn())).clearContent();
      sh.getRange(2, 1, items.length, 2).setValues(items.map(function (r) { return [r.sciezka, r.aktywna ? "TAK" : "NIE"]; }));
      var renames = (d.renames || []).filter(function (r) { return r && r.from && r.to && r.from !== r.to; });
      var zmiany = {}, n = 0;
      if (renames.length) {
        czytaj_("PRODUKTY").forEach(function (p) {
          var v = String(p.category || ""), nowa = v;
          renames.forEach(function (r) {
            if (nowa === r.from) nowa = r.to;
            else if (nowa.indexOf(r.from + " > ") === 0) nowa = r.to + nowa.slice(r.from.length);
          });
          if (nowa !== v) { zmiany[p.id] = { category: nowa, updatedAt: new Date().toISOString() }; n++; }
        });
        zmienWiele_("PRODUKTY", zmiany);
        // Atrybuty przypięte do przemianowanych kategorii też dostają nową ścieżkę
        var defs = czytaj_("ATRYBUTY");
        defs.forEach(function (r) {
          var k = String(r.kategorie || "");
          renames.forEach(function (rn) {
            k = k.split(",").map(function (x) {
              x = x.trim();
              return x === rn.from ? rn.to : x.indexOf(rn.from + " > ") === 0 ? rn.to + x.slice(rn.from.length) : x;
            }).join(", ");
          });
          if (k !== String(r.kategorie || "")) zmienPo_("ATRYBUTY", "nazwa", r.nazwa, { kategorie: k });
        });
      }
      // Foldery na Dysku: nowe kategorie → nowe foldery, usunięte → produkty do „_Bez kategorii”, folder do kosza
      var dysk = { created: 0, deleted: 0, uncategorized: 0 };
      try { dysk = synchronizujFolderyKategorii_(stare, items.map(function (i) { return i.sciezka; }), renames); }
      catch (e) { loguj_(u, "BLAD foldery kategorii", "KATEGORIE", "", String(e.message || e)); }
      var sklep = renames.length ? wooPrzemianuj_("kategorie", renames) : "";
      loguj_(u, "zapisano kategorie", "KATEGORIE", "", items.length + " kategorii, przeniesiono produktów: " + n + ", Dysk: " + JSON.stringify(dysk) + (sklep ? " · " + sklep : ""));
      return { saved: items.length, productsMoved: n, folders: dysk, shop: sklep };
    });
  },

  /**
   * Zapis jednego słownika / atrybutu.
   * d = { oldName, name, kind, type, categories: [..], field, active, description, items: [{wartosc, aktywna}], renames: [{from, to}] }
   * Zmiana nazwy słownika (oldName → name) i zmiany nazw wartości są przenoszone do produktów.
   */
  "dict.save": function (d, u) {
    wymagajAdmina_(u);
    var nazwa = String(d.name || "").trim();
    if (!nazwa) throw new Error("Podaj nazwę słownika");
    var stara = String(d.oldName || "").trim();
    var widziane = {};
    var items = (d.items || []).map(function (r) { return { wartosc: String(r.wartosc || "").trim(), aktywna: r.aktywna !== false }; })
      .filter(function (r) { if (!r.wartosc || widziane[r.wartosc]) return false; widziane[r.wartosc] = true; return true; });
    return zablokuj_(function () {
      zapewnijSlowniki_();
      var defs = czytaj_("ATRYBUTY");
      if (nazwa !== stara && defs.some(function (r) { return r.nazwa === nazwa; })) throw new Error("Słownik „" + nazwa + "” już istnieje");
      var def = {
        nazwa: nazwa, rodzaj: ["slownik", "wewnetrzny"].indexOf(d.kind) >= 0 ? d.kind : "atrybut",
        typ: ["lista", "wiele", "liczba", "tekst"].indexOf(d.type) >= 0 ? d.type : "lista",
        kategorie: (d.categories || []).join(", "), pole: d.field || "", aktywna: d.active === false ? "NIE" : "TAK",
        kolejnosc: d.order || "", opis: d.description || "",
      };
      var istniejacy = defs.filter(function (r) { return r.nazwa === (stara || nazwa); })[0];
      if (istniejacy) { if (!def.kolejnosc) def.kolejnosc = istniejacy.kolejnosc; zmienPo_("ATRYBUTY", "nazwa", stara || nazwa, def); }
      else { def.kolejnosc = defs.length + 1; dopisz_("ATRYBUTY", def); }

      // Wartości: usuwamy stare wiersze słownika i zapisujemy nowe
      var sh = karta_("SLOWNIKI");
      var w = sh.getDataRange().getValues();
      var nag = w[0];
      // Wartości zamienione kiedyś przez arkusz na daty (np. „1.10” → 1 paź) wyrzucamy – wrócą jako tekst przy „Aktualizuj ze sklepu”.
      var zostaja = w.slice(1).filter(function (r) { return r.join("") !== "" && r[0] !== nazwa && r[0] !== stara && !(r[1] instanceof Date); });
      var nowe = items.map(function (o) { return nag.map(function (k) { return k === "slownik" ? nazwa : k === "wartosc" ? o.wartosc : k === "aktywna" ? (o.aktywna ? "TAK" : "NIE") : ""; }); });
      var wszystkie = zostaja.concat(nowe);
      if (w.length > 1) sh.getRange(2, 1, w.length - 1, nag.length).clearContent();
      if (wszystkie.length) sh.getRange(2, 1, wszystkie.length, nag.length).setNumberFormat("@").setValues(wszystkie.map(function (r) { return r.map(String); }));

      DEFS_CACHE_ = null;
      var n = przemianujWProduktach_(stara || nazwa, nazwa, def.pole, d.renames || []);
      var sklep = "";
      var zmianyNazw = (d.renames || []).filter(function (r) { return r && r.from && r.to && r.from !== r.to; });
      if (def.rodzaj === "atrybut" && ((stara && stara !== nazwa) || zmianyNazw.length))
        sklep = wooPrzemianuj_("atrybut", { oldName: stara || nazwa, name: nazwa, renames: zmianyNazw });
      loguj_(u, "zapisano słownik", "ATRYBUTY", "", nazwa + ": " + items.length + " wartości, zmienione produkty: " + n + (sklep ? " · " + sklep : ""));
      return { saved: items.length, productsUpdated: n, shop: sklep };
    });
  },

  /**
   * Odczyt słowników ze sklepu WooCommerce (tylko odczyt – do sklepu nic nie idzie).
   * Porównuje kategorie i atrybuty sklepu z aplikacją. d.apply = true dopisuje brakujące
   * kategorie, atrybuty i wartości (niczego nie usuwa ani nie zmienia nazw).
   */
  "woo.syncDicts": function (d, u) {
    wymagajAdmina_(u);
    var sklep = pobierzSlownikiWoo_();
    var app = AKCJE["dict.get"]();
    var maKat = {};
    app.categories.forEach(function (k) { maKat[k.sciezka.toLowerCase()] = true; });
    var noweKat = sklep.categories.filter(function (k) { return !maKat[k.toLowerCase()]; });
    var wSklepie = {};
    sklep.categories.forEach(function (k) { wSklepie[k.toLowerCase()] = true; });
    var tylkoWAplikacji = app.categories.filter(function (k) { return !wSklepie[k.sciezka.toLowerCase()]; }).map(function (k) { return k.sciezka; });

    var poNazwie = {};
    app.dictionaries.forEach(function (s) { poNazwie[s.name.toLowerCase()] = s; });
    var atrybuty = sklep.attributes.map(function (a) {
      var s = poNazwie[a.name.toLowerCase()];
      var ma = {};
      (s ? s.items : []).forEach(function (i) { ma[i.wartosc.toLowerCase()] = true; });
      return { name: s ? s.name : a.name, exists: !!s, newValues: a.values.filter(function (v) { return !ma[v.toLowerCase()]; }), total: a.values.length };
    }).filter(function (a) { return !a.exists || a.newValues.length; });

    var wynik = { source: sklep.source, shopCategories: sklep.categories.length, shopAttributes: sklep.attributes.length,
      newCategories: noweKat, appOnlyCategories: tylkoWAplikacji, attributes: atrybuty, applied: false, warning: sklep.warning || "" };
    if (!d.apply) return wynik;

    if (noweKat.length) {
      AKCJE["dict.saveCategories"]({ items: app.categories.concat(noweKat.map(function (k) { return { sciezka: k, aktywna: true }; })) }, u);
    }
    atrybuty.forEach(function (a) {
      var s = poNazwie[a.name.toLowerCase()];
      if (s) {
        AKCJE["dict.save"]({ oldName: s.name, name: s.name, kind: s.kind, type: s.type, categories: s.categories, field: s.field,
          active: s.active, order: s.order, description: s.description,
          items: s.items.concat(a.newValues.map(function (v) { return { wartosc: v, aktywna: true }; })) }, u);
      } else {
        AKCJE["dict.save"]({ name: a.name, kind: "atrybut", type: "lista", categories: [], active: true,
          description: "Z WooCommerce", items: a.newValues.map(function (v) { return { wartosc: v, aktywna: true }; }) }, u);
      }
    });
    loguj_(u, "pobrano słowniki z WooCommerce", "ATRYBUTY", "", noweKat.length + " kategorii, " + atrybuty.length + " atrybutów");
    wynik.applied = true;
    return wynik;
  },

  /**
   * Wysyłka słowników z aplikacji do sklepu: brakujące kategorie, atrybuty globalne i ich wartości.
   * Tylko dodaje – niczego w sklepie nie usuwa. d.apply = false → podgląd.
   */
  "woo.pushDicts": function (d, u) {
    wymagajAdmina_(u);
    var kat = wooKategorie_();
    var app = AKCJE["dict.get"]();
    var noweKat = app.categories.filter(function (k) { return k.aktywna && !kat[k.sciezka.toLowerCase()]; })
      .map(function (k) { return k.sciezka; })
      .sort(function (a, b) { return a.split(" > ").length - b.split(" > ").length || a.localeCompare(b, "pl"); });
    var glob = wooAtrybuty_();
    var atrybuty = [];
    app.dictionaries.filter(function (s) { return s.kind === "atrybut" && s.active; }).forEach(function (s) {
      var wartosci = s.items.filter(function (i) { return i.aktywna; }).map(function (i) { return i.wartosc; });
      var g = glob[s.name.toLowerCase()];
      var ma = {};
      if (g) wooWszystkie_("/products/attributes/" + g.id + "/terms").forEach(function (t) { ma[wooTekst_(t.name).toLowerCase()] = true; });
      var brak = wartosci.filter(function (v) { return !ma[v.toLowerCase()]; });
      if (!g || brak.length) atrybuty.push({ name: s.name, exists: !!g, id: g ? g.id : 0, newValues: brak });
    });
    var wynik = { newCategories: noweKat, attributes: atrybuty.map(function (a) { return { name: a.name, exists: a.exists, newValues: a.newValues }; }), applied: false };
    if (!d.apply) return wynik;

    var bledy = [];
    noweKat.forEach(function (sc) {
      try {
        var cz = sc.split(" > ");
        var rodzic = cz.slice(0, -1).join(" > ");
        var rk = rodzic ? kat[rodzic.toLowerCase()] : null;
        if (rodzic && !rk) throw new Error("brak kategorii nadrzędnej " + rodzic);
        var nowa = wooZadanie_("post", "/products/categories", { name: cz[cz.length - 1], parent: rk ? rk.id : 0 });
        kat[sc.toLowerCase()] = { id: nowa.id, path: sc };
      } catch (e) { bledy.push(sc + ": " + e.message); }
    });
    atrybuty.forEach(function (a) {
      try {
        var id = a.id;
        if (!id) id = wooZadanie_("post", "/products/attributes", { name: a.name, type: "select", order_by: "menu_order", has_archives: false }).id;
        a.newValues.forEach(function (v) {
          try { wooZadanie_("post", "/products/attributes/" + id + "/terms", { name: v }); }
          catch (e) { bledy.push(a.name + " / " + v + ": " + e.message); }
        });
      } catch (e) { bledy.push(a.name + ": " + e.message); }
    });
    loguj_(u, "wysłano słowniki do WooCommerce", "ATRYBUTY", "", noweKat.length + " kategorii, " + atrybuty.length + " atrybutów" + (bledy.length ? ", błędy: " + bledy.length : ""));
    wynik.applied = true;
    wynik.errors = bledy;
    return wynik;
  },

  /**
   * Mapowanie kategoria → atrybuty (Ustawienia → Słowniki → Atrybuty kategorii).
   * d = { category: "Rapé > Akcesoria do rapé > Kuripe", names: ["Wzór", "Odcień bambusa"] }
   * Zaznaczone atrybuty dostają tę kategorię, odznaczone ją tracą. Atrybut sklepu bez kategorii = nieprzypisany
   * (przy produkcie dostępny tylko z listy „Dodaj atrybut globalny”). Atrybut wewnętrzny bez kategorii = dla wszystkich.
   */
  "dict.mapCategory": function (d, u) {
    wymagajAdmina_(u);
    var kat = String(d.category || "").trim();
    if (!kat) throw new Error("Wybierz kategorię");
    var chce = {};
    (d.names || []).forEach(function (n) { chce[String(n)] = true; });
    return zablokuj_(function () {
      var n = 0;
      czytaj_("ATRYBUTY").forEach(function (r) {
        if (!r.nazwa || ["atrybut", "wewnetrzny"].indexOf(r.rodzaj || "atrybut") < 0) return;
        var lista = String(r.kategorie || "").split(",").map(function (x) { return x.trim(); }).filter(String);
        if (!lista.length && (r.rodzaj || "atrybut") === "atrybut") {
          if (!chce[r.nazwa]) return;
          zmienPo_("ATRYBUTY", "nazwa", r.nazwa, { kategorie: kat });
          n++;
          return;
        }
        if (!lista.length) {
          if (chce[r.nazwa]) return; // wewnętrzny – i tak jest dla wszystkich kategorii
          // Atrybut „dla wszystkich” odznaczony tutaj → wszystkie kategorie poza tą (i jej podkategoriami oraz rodzicami)
          lista = kategorie_().filter(function (c) {
            return c !== kat && c.indexOf(kat + " > ") !== 0 && kat.indexOf(c + " > ") !== 0;
          });
          zmienPo_("ATRYBUTY", "nazwa", r.nazwa, { kategorie: lista.join(", ") });
          n++;
          return;
        }
        var ma = lista.indexOf(kat) >= 0;
        if (chce[r.nazwa] && !ma) lista.push(kat);
        else if (!chce[r.nazwa] && ma) lista = lista.filter(function (x) { return x !== kat; });
        else return;
        zmienPo_("ATRYBUTY", "nazwa", r.nazwa, { kategorie: lista.join(", ") });
        n++;
      });
      DEFS_CACHE_ = null;
      loguj_(u, "atrybuty kategorii", "ATRYBUTY", "", kat + ": " + Object.keys(chce).join(", ") + " (zmienione: " + n + ")");
      return { ok: true, changed: n };
    });
  },

  /** Przypisanie jednego atrybutu do kategorii z formularza produktu („przypisz do tej kategorii”). d = { category, name } */
  /**
   * Nowy atrybut globalny prosto z formularza produktu (zgł. 34) – może każdy, ale tylko NOWY (istniejących nie zmienia).
   * d = { name, type: lista|wiele|tekst|liczba, values: [..], category } → atrybut sklepu przypisany do kategorii.
   */
  "dict.addAttribute": function (d, u) {
    var nazwa = String(d.name || "").trim();
    if (!nazwa) throw new Error("Podaj nazwę atrybutu");
    if (czytaj_("ATRYBUTY").some(function (r) { return String(r.nazwa).toLowerCase() === nazwa.toLowerCase(); }))
      throw new Error("Atrybut „" + nazwa + "” już jest – wybierz go z listy „Dodaj atrybut globalny”");
    var wart = (d.values || []).map(function (v) { return { wartosc: String(v || "").trim(), aktywna: true }; }).filter(function (v) { return v.wartosc; });
    var kat = String(d.category || "").trim();
    AKCJE["dict.save"]({ name: nazwa, kind: "atrybut", type: d.type, categories: kat ? [kat] : [], active: true, items: wart },
      { nazwa: u.nazwa, rola: "admin" });
    loguj_(u, "nowy atrybut z produktu", "ATRYBUTY", "", nazwa + (kat ? " → " + kat : ""));
    return { ok: true, name: nazwa };
  },

  "dict.assignCategory": function (d, u) {
    var kat = String(d.category || "").trim(), nazwa = String(d.name || "").trim();
    if (!kat || !nazwa) throw new Error("Wybierz kategorię i atrybut");
    return zablokuj_(function () {
      var r = czytaj_("ATRYBUTY").filter(function (x) { return x.nazwa === nazwa; })[0];
      if (!r) throw new Error("Nie ma atrybutu „" + nazwa + "”");
      var lista = String(r.kategorie || "").split(",").map(function (x) { return x.trim(); }).filter(String);
      if (lista.indexOf(kat) < 0) { lista.push(kat); zmienPo_("ATRYBUTY", "nazwa", nazwa, { kategorie: lista.join(", ") }); }
      DEFS_CACHE_ = null;
      loguj_(u, "przypisano atrybut", "ATRYBUTY", "", nazwa + " → " + kat);
      return { ok: true, categories: lista };
    });
  },

  "dict.delete": function (d, u) {
    wymagajAdmina_(u);
    return zablokuj_(function () {
      var sh = karta_("ATRYBUTY");
      var w = sh.getDataRange().getValues();
      for (var i = w.length - 1; i >= 1; i--) if (w[i][0] === d.name) sh.deleteRow(i + 1);
      var s2 = karta_("SLOWNIKI");
      var w2 = s2.getDataRange().getValues();
      for (var j = w2.length - 1; j >= 1; j--) if (w2[j][0] === d.name) s2.deleteRow(j + 1);
      loguj_(u, "usunięto słownik", "ATRYBUTY", "", d.name);
      return { ok: true };
    });
  },

  // ─── Integracje (tylko admin) ───
  "integrations.state": function (d, u) {
    wymagajAdmina_(u);
    var props = PropertiesService.getScriptProperties();
    var o = {};
    Object.keys(WLASCIWOSCI_Z_APLIKACJI).forEach(function (k) {
      var v = props.getProperty(k) || "";
      o[k] = WLASCIWOSCI_Z_APLIKACJI[k].tajny ? (v ? "••••" + v.slice(-4) : "") : v;
    });
    var linki = {};
    try { linki.arkusz = arkusz_().getUrl(); } catch (e) { /* */ }
    try { linki.folder = folderGlowny_().getUrl(); } catch (e) { /* */ }
    var mag = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
    if (mag) linki.magazyn = "https://docs.google.com/spreadsheets/d/" + mag + "/edit";
    if (false) linki.magazyn = "https://docs.google.com/spreadsheets/d/" + o.MAGAZYN_ARKUSZ_ID + "/edit";
    return {
      values: o, links: linki,
      defaults: { MODEL_TEKST: "claude-sonnet-5-5", MODEL_EKSTRAKCJA: "claude-haiku-5-5", MODEL_TRANSKRYPCJA: "gpt-transcribe", PHOTOROOM_TLO: "FFFFFF", PHOTOROOM_MARGINES: "według stylu",
        PHOTOROOM_STYL: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_STYL, PHOTOROOM_AUTO: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_AUTO, PHOTOROOM_STYLE_KATEGORII: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_STYLE_KATEGORII,
        PHOTOROOM_ROZMIAR: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_ROZMIAR, PHOTOROOM_FORMAT: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_FORMAT,
        PHOTOROOM_SWIATLO: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_SWIATLO, PHOTOROOM_ANALIZA: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_ANALIZA,
        PHOTOROOM_PROMPT: DOMYSLNE_WLASCIWOSCI.PHOTOROOM_PROMPT },
      photoroomStyles: Object.keys(STYLE_PHOTOROOM).map(function (k) { return { id: k, name: STYLE_PHOTOROOM[k].nazwa }; }),
      lastSymbol: parseInt(props.getProperty("OSTATNI_SYMBOL") || "0", 10),
      nextSymbol: (function () { try { return podgladSymbolu_(); } catch (e) { return null; } })(),
      magazynDefault: !props.getProperty("MAGAZYN_ARKUSZ_ID"),
      triggerOk: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === "przetworzKolejke"; }),
    };
  },

  "integrations.set": function (d, u) {
    wymagajAdmina_(u);
    if (!WLASCIWOSCI_Z_APLIKACJI[d.key]) throw new Error("Tej właściwości nie można zmienić z aplikacji");
    var props = PropertiesService.getScriptProperties();
    var v = String(d.value || "").trim();
    if (d.key === "MAGAZYN_ARKUSZ_ID" && v) {
      v = idArkusza_(v);
      try { SpreadsheetApp.openById(v).getName(); }
      catch (e) { throw new Error("Nie mogę otworzyć arkusza o id " + v + " – sprawdź id i czy konto skryptu ma do niego dostęp"); }
    }
    if (v) props.setProperty(d.key, v); else props.deleteProperty(d.key);
    if (d.key === "MAGAZYN_ARKUSZ_ID") CacheService.getScriptCache().remove("zajeteMagazyn");
    loguj_(u, v ? "ustawiono " + d.key : "usunięto " + d.key, "WLASCIWOSCI", "", "");
    return { ok: true };
  },

  /** Test połączenia z jedną usługą. service: openai | anthropic | photoroom | drive | magazyn | arkusz */
  "integrations.test": function (d, u) {
    wymagajAdmina_(u);
    var t0 = Date.now();
    var msg = TESTY_[d.service] ? TESTY_[d.service]() : (function () { throw new Error("Nieznana usługa"); })();
    return { ok: true, message: msg, ms: Date.now() - t0 };
  },
};

var TESTY_ = {
  openai: function () {
    var k = wlasciwosc_("OPENAI_KEY");
    if (!k) throw new Error("Brak klucza OPENAI_KEY");
    var r = UrlFetchApp.fetch("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer " + k }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error("OpenAI " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
    var model = wlasciwosc_("MODEL_TRANSKRYPCJA") || "gpt-transcribe";
    var jest = JSON.parse(r.getContentText()).data.some(function (m) { return m.id === model; });
    return "Klucz działa. Model transkrypcji „" + model + "”" + (jest ? " jest dostępny." : " nie jest widoczny na koncie – sprawdź nazwę.");
  },
  anthropic: function () {
    if (!wlasciwosc_("ANTHROPIC_KEY")) throw new Error("Brak klucza ANTHROPIC_KEY");
    var t = llm_("Odpowiedz jednym słowem: OK", 10);
    var t2 = llm_("Odpowiedz jednym słowem: OK", 10, modelEkstrakcji_());
    return "Claude odpowiada – opisy: " + modelTekstu_() + " (" + t.trim().slice(0, 20) + "), rozkład na pola: " + modelEkstrakcji_() + " (" + t2.trim().slice(0, 20) + ").";
  },
  "woo-stany": function () {
    var k = wlasciwosc_("WOO_STANY_KEY"), s = wlasciwosc_("WOO_STANY_SECRET");
    if (!k || !s) throw new Error("Brak klucza do stanów");
    var baza = String(wlasciwosc_("WOO_URL") || "https://oneriver.pl").replace(/\/+$/, "");
    var r = UrlFetchApp.fetch(baza + "/wp-json/wc/v3/products?per_page=1&_fields=id,sku,stock_quantity",
      { headers: { Authorization: "Basic " + Utilities.base64Encode(k + ":" + s) }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error("WooCommerce " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
    return "Klucz do stanów działa. W sklepie jest " + (r.getHeaders()["X-WP-Total"] || r.getHeaders()["x-wp-total"] || "?") + " produktów.";
  },
  woo: function () {
    var s = pobierzSlownikiWoo_();
    return "Sklep odpowiada (" + s.source + "): " + s.categories.length + " kategorii, " + s.attributes.length + " atrybutów.";
  },
  photoroom: function () {
    if (!wlasciwosc_("PHOTOROOM_KEY")) throw new Error("Brak klucza PHOTOROOM_KEY");
    var p = czytaj_("PRODUKTY").filter(function (x) { return (x.rawPhotos || []).length; }).pop();
    if (!p) return "Klucz zapisany. Nie ma jeszcze zdjęć do testu – sprawdzi się przy pierwszym produkcie.";
    var blobT = DriveApp.getFileById(p.rawPhotos[0]).getBlob();
    var wynik = packshot_(blobT, p.category, null, analizaZdjecia_(blobT, p, p.photoPrompt));
    var blob = wynik.blob.setName(p.productId + "_PACKSHOT_TEST" + wynik.rozszerzenie);
    var plik = folderDlaProduktu_(p).createFile(blob);
    var tryb = "„" + STYLE_PHOTOROOM[wynik.styl].nazwa + "”";
    var sandbox = /^sandbox_/.test(wlasciwosc_("PHOTOROOM_KEY")) ? " Klucz sandbox: wynik ma znak wodny, nic nie kosztuje." : " Zużyto 1 zdjęcie z puli.";
    return "Photoroom działa, tryb " + tryb + " (test na zdjęciu Symbolu " + p.productId + ", " + Math.round(blob.getBytes().length / 1024) + " KB)." + sandbox +
      " Wynik zapisany w folderze produktu: " + plik.getUrl();
  },
  drive: function () {
    var f = folderGlowny_();
    var test = f.createFile("test_polaczenia.txt", "Manager Products " + new Date().toISOString());
    test.setTrashed(true);
    return "Dysk działa: folder „" + f.getName() + "” (zapis i usunięcie pliku testowego).";
  },
  arkusz: function () {
    var ss = arkusz_();
    return "Arkusz „" + ss.getName() + "”: " + czytaj_("PRODUKTY").length + " produktów, " + czytaj_("DOSTAWY").length + " dostaw.";
  },
  magazyn: function () {
    var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
    if (!id) throw new Error("Brak MAGAZYN_ARKUSZ_ID");
    var ss = SpreadsheetApp.openById(id);
    CacheService.getScriptCache().remove("zajeteMagazyn");
    var zajete = zajeteWMagazynie_();
    var max = zajete.reduce(function (a, b) { return Math.max(a, b); }, 0);
    return "Magazyn „" + ss.getName() + "”: " + zajete.length + " zajętych Symboli, najwyższy " + max +
      (ss.getSheetByName(DRUK_KARTA) ? ", kolejka druku jest." : ", kolejka druku powstanie przy pierwszym wydruku.");
  },
};

var DEFS_CACHE_ = null; // na czas jednego wywołania

/** Atrybuty przypięte do pól produktu (np. Kraj pochodzenia → origin, Materiał → material) przepisuje do tych pól. */
function synchronizujPola_(zrodlo, cel) {
  var a = (zrodlo && zrodlo.attributes) || {};
  if (!Object.keys(a).length) return;
  if (!DEFS_CACHE_) { try { DEFS_CACHE_ = slowniki_(); } catch (e) { return; } }
  DEFS_CACHE_.forEach(function (s) { if (s.field && a[s.name]) cel[s.field] = a[s.name]; });
}

/** Wartości słownika użyte w produkcie (z atrybutów albo z przypiętego pola). */
function wartosciAtrybutu_(p, s) {
  var v = (p.attributes || {})[s.name];
  if ((v === undefined || v === "") && s.field) v = p[s.field];
  if (v === undefined || v === null || v === "") return [];
  return s.type === "wiele" || s.field === "tags" ? String(v).split(",").map(function (x) { return x.trim(); }).filter(String) : [String(v).trim()];
}

/**
 * Przenosi zmiany nazw do produktów: klucz atrybutu (stara → nowa nazwa słownika)
 * i wartości (renames [{from, to}]) w atrybutach i w przypiętym polu. Wołać pod blokadą.
 */
function przemianujWProduktach_(staraNazwa, nazwa, pole, renames) {
  renames = renames.filter(function (r) { return r && r.from && r.to && r.from !== r.to; });
  if (staraNazwa === nazwa && !renames.length) return 0;
  var zamien = function (txt) {
    return String(txt).split(",").map(function (x) {
      x = x.trim();
      renames.forEach(function (r) { if (x === r.from) x = r.to; });
      return x;
    }).filter(String).join(", ");
  };
  var zmiany = {}, n = 0;
  czytaj_("PRODUKTY").forEach(function (p) {
    var zm = {}, a = p.attributes || {};
    if (a[staraNazwa] !== undefined) {
      var na = {};
      Object.keys(a).forEach(function (k) { na[k === staraNazwa ? nazwa : k] = k === staraNazwa ? zamien(a[k]) : a[k]; });
      if (JSON.stringify(na) !== JSON.stringify(a)) zm.attributes = na;
    }
    if (pole && p[pole]) { var nv = zamien(p[pole]); if (nv !== p[pole]) zm[pole] = nv; }
    if (Object.keys(zm).length) { zm.updatedAt = new Date().toISOString(); zmiany[p.id] = zm; n++; }
  });
  zmienWiele_("PRODUKTY", zmiany);
  return n;
}

/** Karty ATRYBUTY i SLOWNIKI – tworzy i wypełnia domyślnymi (z eksportu WooCommerce), gdy ich brak. */
function zapewnijSlowniki_() {
  var ss = arkusz_();
  ["ATRYBUTY", "SLOWNIKI"].forEach(function (nazwa) {
    var sh = ss.getSheetByName(nazwa);
    if (!sh) {
      sh = ss.insertSheet(nazwa);
      sh.getRange(1, 1, 1, KARTY[nazwa].length).setValues([KARTY[nazwa]]).setFontWeight("bold");
      sh.setFrozenRows(1);
    }
  });
  var def = ss.getSheetByName("ATRYBUTY");
  if (def.getLastRow() < 2) {
    def.getRange(2, 1, DOMYSLNE_ATRYBUTY.length, 8).setValues(DOMYSLNE_ATRYBUTY.map(function (a, i) {
      return [a[0], a[1], a[2], a[3], a[4], "TAK", i + 1, a[5]];
    }));
    var w = [];
    DOMYSLNE_ATRYBUTY.forEach(function (a) { a[6].forEach(function (v) { w.push([a[0], v, "TAK"]); }); });
    var sl = ss.getSheetByName("SLOWNIKI");
    if (sl.getLastRow() < 2 && w.length) sl.getRange(2, 1, w.length, 3).setNumberFormat("@").setValues(w);
    PropertiesService.getScriptProperties().setProperty("ATRYBUTY_DOPISANE", JSON.stringify(NOWE_ATRYBUTY));
  }
  dopiszNoweAtrybuty_(ss);
}

// Atrybuty dodane w nowszych wersjach – dopisywane raz do istniejącego arkusza (usunięte przez Ciebie nie wracają).
var NOWE_ATRYBUTY = ["Kolor dominujący 1", "Kolor dominujący 2", "Rodzaj koralików", "Wielkość koralików", "Liczba rzędów"];

function dopiszNoweAtrybuty_(ss) {
  var props = PropertiesService.getScriptProperties();
  var dopisane = JSON.parse(props.getProperty("ATRYBUTY_DOPISANE") || "[]");
  var brak = NOWE_ATRYBUTY.filter(function (n) { return dopisane.indexOf(n) < 0; });
  if (!brak.length) return;
  var def = ss.getSheetByName("ATRYBUTY"), sl = ss.getSheetByName("SLOWNIKI");
  var istniejace = def.getLastRow() > 1 ? def.getRange(2, 1, def.getLastRow() - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var n = istniejace.length;
  DOMYSLNE_ATRYBUTY.forEach(function (a) {
    if (brak.indexOf(a[0]) < 0 || istniejace.indexOf(a[0]) >= 0) return;
    def.appendRow([a[0], a[1], a[2], a[3], a[4], "TAK", ++n, a[5]]);
    if (a[6].length) sl.getRange(sl.getLastRow() + 1, 1, a[6].length, 3).setNumberFormat("@").setValues(a[6].map(function (v) { return [a[0], v, "TAK"]; }));
  });
  props.setProperty("ATRYBUTY_DOPISANE", JSON.stringify(dopisane.concat(brak)));
}

/** Wszystkie słowniki z wartościami, w kolejności. */
function slowniki_() {
  zapewnijSlowniki_();
  var wart = {};
  czytaj_("SLOWNIKI").forEach(function (r) {
    if (!r.slownik || !r.wartosc || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(r.wartosc)) return; // data = wartość zepsuta przez arkusz
    (wart[r.slownik] = wart[r.slownik] || []).push({ wartosc: String(r.wartosc), aktywna: String(r.aktywna).toUpperCase() !== "NIE" });
  });
  return czytaj_("ATRYBUTY").filter(function (r) { return r.nazwa; }).map(function (r) {
    return {
      name: String(r.nazwa), kind: r.rodzaj || "atrybut", type: r.typ || "lista",
      categories: String(r.kategorie || "").split(",").map(function (x) { return x.trim(); }).filter(String),
      field: r.pole || "", active: String(r.aktywna).toUpperCase() !== "NIE", order: Number(r.kolejnosc) || 999,
      description: r.opis || "", items: wart[r.nazwa] || [],
    };
  }).sort(function (a, b) { return a.order - b.order; });
}

// ═══════════════════════════════════════════════════════════════════════════
// Stany ze sklepu (tylko odczyt, osobny klucz Read). Pobiera wyzwalacz w tle – aplikacja czyta gotową kartę.
// ═══════════════════════════════════════════════════════════════════════════
var KOLUMNY_STANOW = ["sku", "wooId", "nazwa", "typ", "status", "stan", "dostepnosc", "warianty", "pobrano"];

/**
 * Wyzwalacz i przycisk „Pobierz teraz”: stany OFI ze sklepu (gdy jest klucz) i stany INCO z arkusza Magazyn (ST_INCO).
 * Oba źródła tylko czytane. Błąd jednego nie blokuje drugiego.
 */
function pobierzStany() {
  var w = {};
  if (wlasciwosc_("WOO_STANY_KEY")) { try { w.woo = pobierzStanyWoo(); } catch (e) { w.wooError = e.message; } }
  try { w.inco = pobierzStanyInco_(); } catch (e) { w.incoError = e.message; }
  CacheService.getScriptCache().remove("symboleOfi"); // przy następnym otwarciu listy świeże „jest w Subiekcie OFI”
  if (w.wooError && !w.inco) throw new Error(w.wooError);
  return w;
}

var KOLUMNY_INCO = ["sku", "nazwa", "stan", "rezerwacja", "lokalizacja", "pobrano"];

/** INCO: Symbol, Stan_Lacznie, Rezerwacja_Lacznie, Lokalizacja z karty ST_INCO arkusza Magazyn (nagłówek w 4. wierszu). */
function pobierzStanyInco_() {
  var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
  if (!id) throw new Error("Brak arkusza Magazyn");
  var sh = SpreadsheetApp.openById(id).getSheetByName("ST_INCO");
  if (!sh) throw new Error("Brak karty ST_INCO w arkuszu Magazyn");
  var w = sh.getDataRange().getValues();
  var r = 0;
  while (r < Math.min(w.length, 10) && w[r][0] !== "Symbol") r++;
  if (r >= w.length || w[r][0] !== "Symbol") throw new Error("ST_INCO: nie znalazłem nagłówka Symbol");
  var nag = w[r];
  var k = { nazwa: nag.indexOf("Nazwa"), stan: nag.indexOf("Stan_Lacznie"), rez: nag.indexOf("Rezerwacja_Lacznie"), lok: nag.indexOf("Lokalizacja") };
  if (k.stan < 0) throw new Error("ST_INCO: brak kolumny Stan_Lacznie");
  var teraz = new Date().toISOString();
  var wiersze = w.slice(r + 1).filter(function (x) { return x[0] !== "" && x[0] !== null; }).map(function (x) {
    return [String(x[0]).trim(), k.nazwa >= 0 ? String(x[k.nazwa]) : "", String(x[k.stan]), k.rez >= 0 ? String(x[k.rez]) : "", k.lok >= 0 ? String(x[k.lok]) : "", teraz];
  });
  var ss = arkusz_();
  var cel = ss.getSheetByName("STANY_INCO") || ss.insertSheet("STANY_INCO");
  cel.clearContents();
  cel.getRange(1, 1, 1, KOLUMNY_INCO.length).setValues([KOLUMNY_INCO]).setFontWeight("bold");
  if (wiersze.length) cel.getRange(2, 1, wiersze.length, KOLUMNY_INCO.length).setNumberFormat("@").setValues(wiersze);
  CacheService.getScriptCache().remove("stanyInco");
  PropertiesService.getScriptProperties().setProperty("INCO_STANY_OSTATNIO", teraz);
  return { products: wiersze.length, at: teraz };
}

/** { Symbol: { q, r, l } } – z karty STANY_INCO, w pamięci podręcznej na 10 minut. */
function stanyInco_() {
  var c = CacheService.getScriptCache();
  var z = c.get("stanyInco");
  if (z) try { return JSON.parse(z); } catch (e) { /* odczyt z karty */ }
  var sh = arkusz_().getSheetByName("STANY_INCO");
  var m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, KOLUMNY_INCO.length).getValues().forEach(function (w) {
    if (!w[0]) return;
    m[String(w[0])] = { q: w[2] === "" ? null : Number(w[2]), r: w[3] === "" ? null : Number(w[3]), l: String(w[4] || ""), at: String(w[5]) };
  });
  var json = JSON.stringify(m);
  if (json.length < 95000) c.put("stanyInco", json, 600);
  return m;
}

/**
 * { Symbol: true } – produkty, które są w Subiekcie OFI (karta ST_OFI arkusza Magazyn, sama kolumna Symbol).
 * Pamięć podręczna 30 min; błąd odczytu nie blokuje listy produktów.
 */
function symboleOfi_() {
  var c = CacheService.getScriptCache();
  var z = c.get("symboleOfi");
  if (z) try { return JSON.parse(z); } catch (e) { /* od nowa */ }
  var m = {};
  try {
    var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
    var sh = id && SpreadsheetApp.openById(id).getSheetByName("ST_OFI");
    if (sh) {
      var w = sh.getDataRange().getValues();
      var nagW = -1, kol = 0;
      for (var r = 0; r < Math.min(w.length, 15) && nagW < 0; r++) {
        for (var j = 0; j < w[r].length; j++) if (/^symbol$/i.test(String(w[r][j]).trim())) { nagW = r; kol = j; }
      }
      for (var i = nagW + 1; nagW >= 0 && i < w.length; i++) {
        var sym = String(w[i][kol]).trim();
        if (sym) m[/^\d+$/.test(sym) ? String(parseInt(sym, 10)) : sym] = 1;
      }
    }
  } catch (e) { return m; }
  var json = JSON.stringify(m);
  if (json.length < 95000) c.put("symboleOfi", json, 1800);
  return m;
}

/** Wyzwalacz i przycisk: pobiera z WooCommerce SKU + stany (z wariantami) i zapisuje w karcie STANY_WOO. */
function pobierzStanyWoo() {
  var klucz = wlasciwosc_("WOO_STANY_KEY"), sekret = wlasciwosc_("WOO_STANY_SECRET");
  if (!klucz || !sekret) throw new Error("Brak klucza do stanów (Ustawienia → Integracje → WooCommerce – stany)");
  var baza = String(wlasciwosc_("WOO_URL") || "https://oneriver.pl").replace(/\/+$/, "");
  var naglowki = { Authorization: "Basic " + Utilities.base64Encode(klucz + ":" + sekret) };
  function get(sciezka) {
    var r = UrlFetchApp.fetch(baza + "/wp-json/wc/v3" + sciezka, { method: "get", headers: naglowki, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error("WooCommerce " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
    return JSON.parse(r.getContentText());
  }
  var t0 = Date.now();
  var pola = "id,sku,name,type,status,stock_quantity,stock_status,manage_stock";
  var produkty = [];
  for (var strona = 1; strona <= 50; strona++) {
    var lista = get("/products?status=any&per_page=100&page=" + strona + "&_fields=" + pola);
    produkty = produkty.concat(lista);
    if (lista.length < 100) break;
  }
  var teraz = new Date().toISOString();
  // Rodzic z wariantami bez SKU (zgł. 30) też – w kolumnie sku jako „id:<ID w WooCommerce>”
  var wiersze = produkty.filter(function (p) { return p.sku || p.type === "variable"; }).map(function (p) {
    var war = "";
    if (p.type === "variable") {
      try {
        war = JSON.stringify(get("/products/" + p.id + "/variations?per_page=100&_fields=id,stock_quantity,stock_status,attributes").map(function (v) {
          return { a: (v.attributes || []).map(function (x) { return x.option; }).join(" / "), q: v.stock_quantity, s: v.stock_status };
        }));
      } catch (e) { war = ""; }
    }
    return [p.sku ? String(p.sku) : "id:" + p.id, p.id, wooTekst_(p.name), p.type, p.status, p.stock_quantity === null ? "" : p.stock_quantity, p.stock_status, war, teraz];
  });
  var ss = arkusz_();
  var sh = ss.getSheetByName("STANY_WOO") || ss.insertSheet("STANY_WOO");
  sh.clearContents();
  sh.getRange(1, 1, 1, KOLUMNY_STANOW.length).setValues([KOLUMNY_STANOW]).setFontWeight("bold");
  if (wiersze.length) sh.getRange(2, 1, wiersze.length, KOLUMNY_STANOW.length).setNumberFormat("@").setValues(wiersze.map(function (w) { return w.map(String); }));
  CacheService.getScriptCache().remove("stanyWoo");
  PropertiesService.getScriptProperties().setProperty("WOO_STANY_OSTATNIO", teraz);
  return { products: wiersze.length, seconds: Math.round((Date.now() - t0) / 100) / 10, at: teraz };
}

/** Stan ze sklepu dla produktu: po SKU (Symbolu), a rodzic bez SKU – po ID z WooCommerce. */
function stanWooDla_(st, p) {
  return st[String(p.productId)] || (p.wooId ? st["id:" + p.wooId] : null) || null;
}

/** { Symbol/SKU albo „id:<ID>”: { id, q, s, st, v } } – z karty STANY_WOO, w pamięci podręcznej na 10 minut. */
function stanyWoo_() {
  var c = CacheService.getScriptCache();
  var z = c.get("stanyWoo");
  if (z) try { return JSON.parse(z); } catch (e) { /* odczyt z karty */ }
  var sh = arkusz_().getSheetByName("STANY_WOO");
  var m = {};
  if (!sh || sh.getLastRow() < 2) return m;
  sh.getRange(2, 1, sh.getLastRow() - 1, KOLUMNY_STANOW.length).getValues().forEach(function (w) {
    if (!w[0]) return;
    var v = null;
    if (w[7]) try { v = JSON.parse(w[7]); } catch (e) { v = null; }
    m[String(w[0])] = { id: Number(w[1]), q: w[5] === "" ? null : Number(w[5]), s: String(w[6]), st: String(w[4]), v: v, at: String(w[8]) };
  });
  var json = JSON.stringify(m);
  if (json.length < 95000) c.put("stanyWoo", json, 600);
  return m;
}

function ustawWyzwalaczStanow_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (["pobierzStany", "pobierzStanyWoo"].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  var co = parseInt(wlasciwosc_("WOO_STANY_CO"), 10);
  if (!(co > 0)) return;
  var b = ScriptApp.newTrigger("pobierzStany").timeBased();
  if (co >= 24) b.everyDays(1).atHour(5).create(); // raz dziennie rano
  else b.everyHours([1, 2, 4, 6, 8, 12].filter(function (h) { return h <= co; }).pop() || 1).create();
}

/** Zapytanie do REST API WooCommerce z kluczem (zapis wymaga uprawnienia Read/Write). */
function wooZadanie_(metoda, sciezka, dane) {
  var klucz = wlasciwosc_("WOO_KEY"), sekret = wlasciwosc_("WOO_SECRET");
  if (!klucz || !sekret) throw new Error("Brak klucza WooCommerce (Ustawienia → Integracje → WooCommerce)");
  var baza = String(wlasciwosc_("WOO_URL") || "https://oneriver.pl").replace(/\/+$/, "");
  var opcje = { method: metoda, muteHttpExceptions: true, contentType: "application/json",
    headers: { Authorization: "Basic " + Utilities.base64Encode(klucz + ":" + sekret) } };
  if (dane) opcje.payload = JSON.stringify(dane);
  var r = UrlFetchApp.fetch(baza + "/wp-json/wc/v3" + sciezka, opcje);
  var kod = r.getResponseCode();
  if ((kod === 401 || kod === 403) && metoda !== "get")
    throw new Error("Klucz WooCommerce nie ma prawa zapisu – w WooCommerce → Ustawienia → Zaawansowane → REST API zmień uprawnienia klucza na Odczyt/Zapis");
  if (kod < 200 || kod >= 300) throw new Error("WooCommerce " + kod + " (" + sciezka + "): " + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}

function wooWszystkie_(sciezka) {
  var out = [];
  for (var strona = 1; strona <= 30; strona++) {
    var lista = wooZadanie_("get", sciezka + (sciezka.indexOf("?") < 0 ? "?" : "&") + "per_page=100&page=" + strona);
    if (!Array.isArray(lista)) break;
    out = out.concat(lista);
    if (lista.length < 100) break;
  }
  return out;
}

function wooTekst_(x) {
  return String(x || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#8211;/g, "–").replace(/\s+/g, " ").trim();
}

/** Kategorie sklepu: { "ścieżka małymi": { id, path } } */
function wooKategorie_() {
  var kat = wooWszystkie_("/products/categories");
  var poId = {};
  kat.forEach(function (k) { poId[k.id] = k; });
  var mapa = {};
  kat.forEach(function (k) {
    var cz = [], x = k, n = 0;
    while (x && n++ < 10) { cz.unshift(wooTekst_(x.name)); x = x.parent ? poId[x.parent] : null; }
    var sc = cz.join(" > ");
    mapa[sc.toLowerCase()] = { id: k.id, path: sc };
  });
  return mapa;
}

/** Atrybuty globalne sklepu: { "nazwa małymi": { id, name } } */
function wooAtrybuty_() {
  var m = {};
  wooWszystkie_("/products/attributes").forEach(function (a) { m[wooTekst_(a.name).toLowerCase()] = { id: a.id, name: wooTekst_(a.name) }; });
  return m;
}

/**
 * Przenosi do sklepu zmiany nazw zrobione w aplikacji (kategorie, atrybuty, wartości).
 * Niczego w sklepie nie usuwa. Zwraca opis albo ostrzeżenie – błąd sklepu nie blokuje zapisu w aplikacji.
 */
function wooPrzemianuj_(rodzaj, dane) {
  if (!wlasciwosc_("WOO_KEY") || String(wlasciwosc_("WOO_ZAPIS") || "tak").toLowerCase() === "nie") return "";
  try {
    var n = 0;
    if (rodzaj === "kategorie") {
      var mapa = wooKategorie_();
      dane.forEach(function (r) {
        var k = mapa[String(r.from).toLowerCase()];
        if (!k) return;
        var cz = String(r.to).split(" > ");
        var zm = { name: cz[cz.length - 1] };
        var rodzic = cz.slice(0, -1).join(" > ");
        var staryRodzic = String(r.from).split(" > ").slice(0, -1).join(" > ");
        if (rodzic.toLowerCase() !== staryRodzic.toLowerCase()) {
          var rk = rodzic ? mapa[rodzic.toLowerCase()] : { id: 0 };
          if (rk) zm.parent = rk.id;
        }
        wooZadanie_("put", "/products/categories/" + k.id, zm); n++;
      });
      return n ? "W sklepie zmieniono " + n + " kategorii." : "";
    }
    // atrybut: dane = { oldName, name, renames: [{from, to}] }
    var at = wooAtrybuty_()[String(dane.oldName || dane.name).toLowerCase()];
    if (!at) return "";
    if (dane.oldName && dane.oldName !== dane.name) { wooZadanie_("put", "/products/attributes/" + at.id, { name: dane.name }); n++; }
    if ((dane.renames || []).length) {
      var terminy = {};
      wooWszystkie_("/products/attributes/" + at.id + "/terms").forEach(function (t) { terminy[wooTekst_(t.name).toLowerCase()] = t.id; });
      dane.renames.forEach(function (r) {
        var id = terminy[String(r.from).toLowerCase()];
        if (id) { wooZadanie_("put", "/products/attributes/" + at.id + "/terms/" + id, { name: r.to }); n++; }
      });
    }
    return n ? "W sklepie zmieniono " + n + " nazw." : "";
  } catch (e) {
    return "Sklep: nie przeniesiono zmiany – " + e.message;
  }
}

/**
 * Kategorie (ścieżki „A > B”) i atrybuty z wartościami ze sklepu.
 * Z kluczem REST (WOO_KEY/WOO_SECRET, uprawnienie Read) widać wszystko; bez klucza – publiczne Store API.
 */
function pobierzSlownikiWoo_() {
  var baza = String(wlasciwosc_("WOO_URL") || "https://oneriver.pl").replace(/\/+$/, "");
  var klucz = wlasciwosc_("WOO_KEY"), sekret = wlasciwosc_("WOO_SECRET");
  var rest = !!(klucz && sekret);
  var pref = baza + (rest ? "/wp-json/wc/v3" : "/wp-json/wc/store/v1");
  var naglowki = rest ? { Authorization: "Basic " + Utilities.base64Encode(klucz + ":" + sekret) } : {};
  // Jedna strona z ponowieniem: serwer sklepu przy wielu zapytaniach pod rząd czasem nie odpowiada
  // („Niedostępny adres”, 429, 5xx) – czekamy chwilę i próbujemy jeszcze 2 razy.
  function strona_(url) {
    var blad;
    for (var proba = 0; proba < 3; proba++) {
      if (proba) Utilities.sleep(2000 * proba);
      try {
        var r = UrlFetchApp.fetch(url, { headers: naglowki, muteHttpExceptions: true });
        var kod = r.getResponseCode();
        if (kod === 200) return r;
        blad = new Error("WooCommerce " + kod + ": " + r.getContentText().slice(0, 200));
        if (kod !== 429 && kod < 500) throw blad;
      } catch (e) { blad = e; if (/WooCommerce 4\d\d/.test(e.message) && !/WooCommerce 429/.test(e.message)) throw e; }
    }
    throw blad;
  }
  function pobierz(sciezka, czesciowo) {
    var out = [];
    for (var strona = 1; strona <= 50; strona++) {
      if (strona > 1) Utilities.sleep(300);
      var r;
      try { r = strona_(pref + sciezka + (sciezka.indexOf("?") < 0 ? "?" : "&") + "per_page=100&page=" + strona); }
      catch (e) { if (!czesciowo) throw e; czesciowo.blad = "strona " + strona + ": " + String(e.message || e).slice(0, 120); break; }
      var lista = JSON.parse(r.getContentText());
      if (!Array.isArray(lista)) break;
      out = out.concat(lista);
      var stron = parseInt(r.getHeaders()["X-WP-TotalPages"] || r.getHeaders()["x-wp-totalpages"] || "0", 10);
      if (lista.length < 100 || (stron && strona >= stron)) break;
    }
    return out;
  }
  function tekst(x) {
    return String(x || "").replace(/&amp;/g, "&").replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#8211;/g, "–").replace(/\s+/g, " ").trim();
  }
  var kat = pobierz("/products/categories");
  var poId = {};
  kat.forEach(function (k) { poId[k.id] = k; });
  function sciezka(k) {
    var cz = [], n = 0;
    while (k && n++ < 10) { cz.unshift(tekst(k.name)); k = k.parent ? poId[k.parent] : null; }
    return cz.join(" > ");
  }
  var kategorie = kat.filter(function (k) { return k.slug !== "uncategorized" && k.slug !== "bez-kategorii"; }).map(sciezka);
  var atrybuty = pobierz("/products/attributes").map(function (a) {
    var wart = pobierz("/products/attributes/" + a.id + "/terms").map(function (t) { return tekst(t.name); }).filter(String);
    return { name: tekst(a.name), values: wart };
  });
  // Atrybuty „własne” produktu (wpisane w samym produkcie, np. Średnica rurki przy kuripe) nie są na liście globalnej –
  // zbieramy je z produktów. REST z kluczem widzi też produkty prywatne i szkice.
  var lokalne = {}, ostrzezenie = "", stan = {};
  // Ten krok czyta wszystkie produkty (kilkanaście stron) – gdy sklep przestanie odpowiadać, zostaje to, co już pobrane
  var produkty = pobierz(rest ? "/products?status=any&_fields=attributes" : "/products", stan);
  if (stan.blad) ostrzezenie = "Sklep przestał odpowiadać przy przeglądaniu produktów (" + stan.blad + "). Kategorie i atrybuty globalne są pełne; przejrzano " +
    produkty.length + " produktów, więc mogą brakować tylko wartości atrybutów wpisanych w samych produktach. Spróbuj ponownie za chwilę.";
  produkty.forEach(function (pr) {
    (pr.attributes || []).forEach(function (at) {
      if (at.id) return; // globalny – już jest wyżej
      var n = tekst(at.name);
      if (!n) return;
      var l = lokalne[n] = lokalne[n] || {};
      var opcje = at.options || (at.terms || []).map(function (t) { return t.name; });
      opcje.forEach(function (o) { o = tekst(o); if (o) l[o] = true; });
    });
  });
  var poNazwie = {};
  atrybuty.forEach(function (a) { poNazwie[a.name.toLowerCase()] = a; });
  Object.keys(lokalne).forEach(function (n) {
    var a = poNazwie[n.toLowerCase()];
    if (!a) { a = { name: n, values: [] }; atrybuty.push(a); poNazwie[n.toLowerCase()] = a; }
    Object.keys(lokalne[n]).forEach(function (v) { if (a.values.indexOf(v) < 0) a.values.push(v); });
  });
  return { source: rest ? "REST API (klucz)" : "Store API (publiczne)", categories: kategorie.sort(), attributes: atrybuty, warning: ostrzezenie };
}

// ═══════════════════════════════════════════════════════════════════════════
// Arkusz – odczyt i zapis
// ═══════════════════════════════════════════════════════════════════════════
function kategorie_() {
  var k = czytaj_("KATEGORIE").filter(function (r) { return String(r.aktywna).toUpperCase() !== "NIE" && r.sciezka; })
    .map(function (r) { return String(r.sciezka).trim(); });
  return k.length ? k : DOMYSLNE_KATEGORIE;
}

// Otwarcie arkusza kosztuje (ok. 0,1–0,5 s), więc w jednym wywołaniu robimy to raz.
var ARKUSZ_PAMIEC_ = null, KARTY_PAMIEC_ = {};
function arkusz_() {
  if (ARKUSZ_PAMIEC_) return ARKUSZ_PAMIEC_;
  var id = wlasciwosc_("ARKUSZ_ID");
  if (!id) throw new Error("Brak ARKUSZ_ID – uruchom funkcję instaluj w edytorze skryptu");
  ARKUSZ_PAMIEC_ = SpreadsheetApp.openById(id);
  return ARKUSZ_PAMIEC_;
}

function karta_(nazwa) {
  var sh = KARTY_PAMIEC_[nazwa] || arkusz_().getSheetByName(nazwa);
  if (!sh) throw new Error("Brak karty " + nazwa + " – uruchom instaluj");
  KARTY_PAMIEC_[nazwa] = sh;
  return sh;
}

function czytaj_(nazwa) {
  var sh = karta_(nazwa);
  var w = sh.getDataRange().getValues();
  if (w.length < 2) return [];
  var nag = w[0];
  var out = [];
  for (var i = 1; i < w.length; i++) {
    if (w[i].join("") === "") continue;
    var o = {};
    for (var j = 0; j < nag.length; j++) o[nag[j]] = zKomorki_(nag[j], w[i][j]);
    out.push(o);
  }
  return out;
}

/** Warianty: [{ values: {atrybut: wartość}, sku, ean, gtin, photo, qty, price, salePrice, wymiary, waga }]. */
/**
 * Wariant bez SKU dostaje kolejny wolny Symbol z puli i EAN wewnętrzny (jak produkt). SKU już nadane zostają –
 * także gdy formularz ich nie odesłał (dopasowanie po wartościach atrybutów). Wołać pod blokadą.
 */
function nadajWariantom_(war, stare) {
  var klucz = function (v) { return JSON.stringify(Object.keys(v.values || {}).sort().map(function (k) { return [k, v.values[k]]; })); };
  var poKluczu = {};
  (stare || []).forEach(function (v) { if (v && v.sku) poKluczu[klucz(v)] = v; });
  var zajete = {}, z = null, ostatni = 0;
  war.forEach(function (v) { if (v.sku) zajete[v.sku] = 1; });
  war.forEach(function (v) {
    if (!v.sku) {
      var st = poKluczu[klucz(v)];
      if (st && !zajete[st.sku]) { v.sku = st.sku; v.ean = v.ean || st.ean || ""; if (st.gtin && !v.gtin) v.gtin = st.gtin; }
    }
    if (!v.sku) {
      z = z || zajeteSymbole_(); // raz na cały zapis, nie na każdy wariant
      var nr = nastepnyWolny_(z);
      z.zajete[nr] = true;
      ostatni = nr;
      v.sku = String(nr);
      v.ean = v.ean || eanZNumeru_(nr);
    }
    zajete[v.sku] = 1;
  });
  if (ostatni) PropertiesService.getScriptProperties().setProperty("OSTATNI_SYMBOL", String(ostatni));
  return war;
}

function oczyscWarianty_(lista) {
  if (!Array.isArray(lista)) return [];
  return lista.map(function (v) {
    var vals = {};
    Object.keys((v && v.values) || {}).forEach(function (k) { var x = String(v.values[k] || "").trim(); if (x) vals[k] = x; });
    var o = { values: vals, photo: String(v.photo || ""), qty: Math.max(0, parseInt(v.qty, 10) || 0), price: num_(v.price), salePrice: num_(v.salePrice) };
    // SKU i EAN wariantu (decyzja 14.12: każdy wariant to osobny towar w Subiekcie – Symbol z puli + EAN wewnętrzny)
    ["sku", "ean", "gtin"].forEach(function (k) { var x = String((v && v[k]) || "").replace(/^'/, "").trim(); if (x) o[k] = x; });
    // ID wariantu w WooCommerce (z importu WP) – po nim aktualizacja w sklepie znajduje wariant, także gdy dostał nowe SKU
    var wid = String((v && v.wooId) || "").trim(); if (/^\d+$/.test(wid)) o.wooId = wid;
    // Wymiary i waga wariantu (zgłoszenie 29) – tylko gdy wpisane
    ["productDimensions", "dimensions"].forEach(function (k) { var x = String((v && v[k]) || "").trim(); if (x) o[k] = x; });
    if (v && v.weight !== undefined && String(v.weight).trim() !== "") o.weight = num_(v.weight);
    return o;
  }).filter(function (v) { return Object.keys(v.values).length; });
}

/** Klucz wariantu do porównań z WP: atrybut → wartość bez wielkości liter i zer wiodących („01” = „1”). */
function kluczWariantuWoo_(v) {
  var vals = (v && v.values) || {};
  return JSON.stringify(Object.keys(vals).map(function (k) {
    return [String(k).trim().toLowerCase(), String(vals[k] || "").trim().toLowerCase().replace(/\b0+(\d)/g, "$1")];
  }).sort());
}

/**
 * Dopisuje ID wariantów z WooCommerce (wooId) do wariantów, które go nie mają: po SKU, potem po wartościach atrybutów.
 * zrodlo = warianty z WP albo poprzednia wersja produktu. Zwraca liczbę uzupełnionych.
 */
function dopiszWooIdWariantom_(war, zrodlo) {
  var poSku = {}, poKluczu = {}, uzyte = {}, n = 0;
  (war || []).forEach(function (v) { if (v && v.wooId) uzyte[String(v.wooId)] = 1; });
  (zrodlo || []).forEach(function (z) {
    if (!z || !z.wooId || uzyte[String(z.wooId)]) return;
    if (z.sku) poSku[String(z.sku)] = z;
    var k = kluczWariantuWoo_(z);
    if (!poKluczu[k]) poKluczu[k] = z;
  });
  (war || []).forEach(function (v) {
    if (!v || v.wooId) return;
    var z = (v.sku && poSku[String(v.sku)]) || poKluczu[kluczWariantuWoo_(v)];
    if (z && !uzyte[String(z.wooId)]) { v.wooId = String(z.wooId); uzyte[v.wooId] = 1; n++; }
  });
  return n;
}

/**
 * Opis celny (WooCommerce): zwykły tekst, najwyżej 35 znaków, bez emoji i znaków specjalnych.
 * Dłuższy jest skracany na granicy słowa.
 */
function opisCelny_(t) {
  t = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[łŁ]/g, function (x) { return x === "ł" ? "l" : "L"; })
    .replace(/[^A-Za-z0-9 ,.\-]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length <= 35) return t;
  var cut = t.slice(0, 36), sp = cut.lastIndexOf(" ");
  return (sp > 10 ? cut.slice(0, sp) : t.slice(0, 35)).replace(/[ ,.\-]+$/, "");
}

/** „Dane produktu”: tylko znane pola, w bezpiecznej postaci. */
function oczyscDaneProduktu_(d) {
  d = d || {};
  var tekst = function (x, max) { return String(x === undefined || x === null ? "" : x).trim().slice(0, max || 200); };
  var symbole = function (a) { return (Array.isArray(a) ? a : []).map(function (x) { return tekst(x, 40); }).filter(String); };
  var o = {
    type: ["simple", "variable", "grouped"].indexOf(d.type) >= 0 ? d.type : "simple",
    salePrice: tekst(d.salePrice, 20), saleFrom: tekst(d.saleFrom, 10), saleTo: tekst(d.saleTo, 10),
    manageStock: d.manageStock !== false, backorders: ["no", "notify", "yes"].indexOf(d.backorders) >= 0 ? d.backorders : "no",
    lowStock: tekst(d.lowStock, 10), soldIndividually: !!d.soldIndividually, shippingClass: tekst(d.shippingClass, 100),
    hsCode: tekst(d.hsCode, 20), customsCountry: tekst(d.customsCountry, 2).toUpperCase(), customsDescription: opisCelny_(d.customsDescription),
    upsells: symbole(d.upsells), crossSells: symbole(d.crossSells), grouped: symbole(d.grouped),
    variantAttrs: (Array.isArray(d.variantAttrs) ? d.variantAttrs : []).map(function (x) { return tekst(x, 100); }).filter(String),
  };
  // Zdjęcia rodzica (zgł. 36), koszt zakupu w EUR z kursem, uwagi wewnętrzne (np. z linku do uzupełnień)
  if (Array.isArray(d.parentPhotos)) o.parentPhotos = d.parentPhotos.map(function (x) { return tekst(x, 100); }).filter(String).slice(0, 30);
  if (d.purchaseEur) o.purchaseEur = tekst(d.purchaseEur, 200);
  if (d.notes) o.notes = tekst(d.notes, 4000);
  if (d.codes === "parent") o.codes = "parent"; // SKU i EAN na rodzicu, warianty bez kodów (21.12)
  if (d.defaultVariant && typeof d.defaultVariant === "object") {
    o.defaultVariant = {};
    Object.keys(d.defaultVariant).forEach(function (k) { var x = tekst(d.defaultVariant[k], 200); if (x) o.defaultVariant[k] = x; });
  }
  // Mapa zdjęć do sklepu (oryginał → WebP) – ustawiana przez photos.saveWeb, tu tylko przenoszona
  if (d.webImages && typeof d.webImages === "object") {
    o.webImages = {};
    Object.keys(d.webImages).forEach(function (k) { var x = tekst(d.webImages[k], 100); if (x) o.webImages[tekst(k, 100)] = x; });
  }
  return o;
}

function zKomorki_(k, v) {
  if (KOLUMNY_JSON[k]) { var pusty = k === "attributes" || k === "productData" ? {} : []; try { return v ? JSON.parse(v) : pusty; } catch (e) { return pusty; } }
  if (KOLUMNY_LICZBOWE[k]) return v === "" ? null : Number(v);
  if (k === "needsReview") return v === true || v === "TRUE" || v === "true";
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? "" : String(v);
}

function doKomorki_(k, v) {
  if (KOLUMNY_JSON[k]) return JSON.stringify(v || (k === "attributes" || k === "productData" ? {} : []));
  if (v === null || v === undefined) return "";
  if (k === "needsReview") return !!v;
  // Kody i symbole jako tekst, żeby arkusz nie zjadał zer i nie robił 1,23E+12
  if (KOLUMNY_TEKSTOWE[k]) return v === "" ? "" : "'" + v;
  return v;
}

/** Warianty produktu (kolumna variants jako tablica albo tekst JSON). */
function wariantyDoDruku_(p) {
  var w = p.variants;
  if (typeof w === "string") { try { w = JSON.parse(w || "[]"); } catch (e) { w = []; } }
  return Array.isArray(w) ? w : [];
}

/** JSON kolumny „Etykieta” dla generatora; pusty tekst = dotychczasowa etykieta EAN-13 (szablon „produkt”). */
function etykietaJson_(l, p, v, opisW) {
  if (!l || !l.szablon || l.szablon === "produkt") return "";
  if (ETYKIETY_SZABLONY.indexOf(l.szablon) < 0) throw new Error("Nieznany szablon etykiety: " + l.szablon);
  var cena = num_(v && v.salePrice ? v.salePrice : v && v.price ? v.price : p.suggestedPrice);
  var lok = czystyTekstEtykiety_(p.packageNo || p.location || "");
  var cenaT = cena ? String(cena).replace(".", ",") + " zł" : "";
  if (l.szablon === "mini-pion-pola") {
    var r0 = l.rzecz || {}, typ0 = ETYKIETY_RZECZY.indexOf(r0.typ) >= 0 ? r0.typ : "brak", rz = { typ: typ0 };
    if (typ0 === "cena") rz.t = cenaT;
    else if (typ0 === "lokalizacja") rz.t = lok;
    else if (typ0 === "nazwa") rz.t = czystyTekstEtykiety_(p.name);
    else if (typ0 === "wariant") rz.t = czystyTekstEtykiety_(opisW);
    else if (typ0 === "tekst") rz.t = czystyTekstEtykiety_(r0.t).slice(0, 40);
    var op = { szablon: l.szablon, rzecz: rz };
    if (opisW) op.wariant = czystyTekstEtykiety_(opisW);
    return JSON.stringify(op);
  }
  var rzedy = (Array.isArray(l.rzedy) ? l.rzedy : []).slice(0, 8).map(function (r) {
    var typ = ETYKIETY_TYPY.indexOf(r && r.typ) >= 0 ? r.typ : "pusty", o = { typ: typ };
    if (typ === "cena") o.t = cenaT;
    else if (typ === "lokalizacja") o.t = lok;
    else if (typ === "nazwa") o.t = czystyTekstEtykiety_(p.name);
    else if (typ === "wariant") o.t = czystyTekstEtykiety_(opisW);
    else if (typ === "tekst") o.t = czystyTekstEtykiety_(r && r.t).slice(0, 40);
    return o;
  });
  var kod = ["code128", "datamatrix", "ean13", "brak"].indexOf(l.kod) >= 0 ? l.kod : "code128";
  var o = { szablon: l.szablon, kod: kod, rzedy: rzedy };
  if (opisW) o.wariant = czystyTekstEtykiety_(opisW);
  return JSON.stringify(o);
}

/** Tekst na etykietę: bez „|”, cudzysłowów i znaków sterujących (prośba Dariusza 14.12). */
function czystyTekstEtykiety_(t) {
  return String(t || "").replace(/[|"\u201C\u201D\u201E\r\n\t]/g, " ").replace(/\s+/g, " ").trim();
}

/** Zlecenia „Oczekuje” z DRUK_KOLEJKA dla produktu i jego wariantów. */
function zleceniaProduktu_(p) {
  var sh = SpreadsheetApp.openById(wlasciwosc_("MAGAZYN_ARKUSZ_ID")).getSheetByName(DRUK_KARTA);
  if (!sh || sh.getLastRow() < 2) return { sh: sh, w: [], nag: [], wiersze: [] };
  var w = sh.getDataRange().getValues();
  var nag = w[0].map(function (v) { return String(v).trim(); });
  var k = function (n) { return nag.indexOf(n); };
  var sym = {}; sym[String(p.productId)] = 1;
  wariantyDoDruku_(p).forEach(function (v) { if (v.sku) sym[String(v.sku)] = 1; });
  var wiersze = [];
  for (var i = 1; i < w.length; i++) {
    if (String(w[i][k("Status")]).trim() !== "Oczekuje" || !sym[String(w[i][k("Symbol")]).trim()]) continue;
    wiersze.push({ row: i + 1, id: String(w[i][k("ID")]), symbol: String(w[i][k("Symbol")]), name: String(w[i][k("Nazwa")] || ""),
      qty: parseInt(w[i][k("Ilosc")], 10) || 1, label: k("Etykieta") >= 0 ? String(w[i][k("Etykieta")] || "") : "",
      who: String(w[i][k("Kto")] || ""), date: w[i][k("Data")] instanceof Date ? w[i][k("Data")].toISOString() : String(w[i][k("Data")] || "") });
  }
  return { sh: sh, nag: nag, wiersze: wiersze };
}

function znajdz_(nazwa, id) {
  id = Number(id);
  var r = czytaj_(nazwa).filter(function (o) { return o.id === id; });
  return r[0] || null;
}

function nastepneId_(nazwa) {
  var max = 0;
  czytaj_(nazwa).forEach(function (o) { if (o.id > max) max = o.id; });
  return max + 1;
}

function dopisz_(nazwa, o) { dopiszWiele_(nazwa, [o]); }

function dopiszWiele_(nazwa, lista) {
  var sh = karta_(nazwa);
  var nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var w = lista.map(function (o) { return nag.map(function (k) { return doKomorki_(k, o[k]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, w.length, nag.length).setValues(w);
}

function zmien_(nazwa, id, zmiany) { return zmienPo_(nazwa, "id", Number(id), zmiany); }

function zmienPo_(nazwa, kluczKol, wartosc, zmiany) {
  var sh = karta_(nazwa);
  var w = sh.getDataRange().getValues();
  var nag = w[0];
  var kk = nag.indexOf(kluczKol);
  for (var i = 1; i < w.length; i++) {
    if (String(w[i][kk]) === String(wartosc)) {
      Object.keys(zmiany).forEach(function (k) {
        var c = nag.indexOf(k);
        if (c >= 0) sh.getRange(i + 1, c + 1).setValue(doKomorki_(k, zmiany[k]));
      });
      return true;
    }
  }
  throw new Error("Nie znaleziono w " + nazwa + ": " + wartosc);
}

/** Wiele zmian naraz: jeden odczyt i jeden zapis karty. zmiany = { id: {kolumna: wartość} } */
function zmienWiele_(nazwa, zmiany) {
  var ids = Object.keys(zmiany);
  if (!ids.length) return;
  var sh = karta_(nazwa);
  var rng = sh.getDataRange();
  var w = rng.getValues();
  var nag = w[0], kid = nag.indexOf("id");
  var tekstowe = Object.keys(KOLUMNY_TEKSTOWE).map(function (k) { return nag.indexOf(k); }).filter(function (c) { return c >= 0; });
  for (var i = 1; i < w.length; i++) {
    // setValues zamieniłby tekstowe kody z powrotem na liczby – zachowujemy je jako tekst
    tekstowe.forEach(function (c) { if (w[i][c] !== "" && String(w[i][c]).charAt(0) !== "'") w[i][c] = "'" + w[i][c]; });
    var zm = zmiany[String(w[i][kid])];
    if (!zm) continue;
    Object.keys(zm).forEach(function (k) {
      var c = nag.indexOf(k);
      if (c >= 0) w[i][c] = doKomorki_(k, zm[k]);
    });
  }
  rng.setValues(w);
}

function zablokuj_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function loguj_(u, akcja, karta, id, szczegoly) {
  try {
    dopisz_("LOG", { czas: new Date().toISOString(), kto: u ? u.nazwa : "system", akcja: akcja, karta: karta, id: id, szczegoly: szczegoly });
  } catch (e) { /* log nie może zatrzymać pracy */ }
}

// ═══════════════════════════════════════════════════════════════════════════
// Symbol (SKU) i EAN
// ═══════════════════════════════════════════════════════════════════════════
function cyfraKontrolna_(d12) {
  var s = 0;
  for (var i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - s % 10) % 10);
}

function eanZNumeru_(nr) {
  var b = EAN_PREFIKS + ("00000" + (EAN_PRZESUNIECIE + nr)).slice(-5);
  return b + cyfraKontrolna_(b);
}

/**
 * Następny wolny Symbol – jak „Następny wolny” w generatorze etykiet OFI:
 * największy zajęty numer + 1, z pominięciem numerów już zajętych.
 * Zajęte = Symbole i kody EAN w ST_OFI (arkusz magazynu; numeracja tylko z OFI – decyzja Dariusza 8.12), kody w kolejce druku DRUK_KOLEJKA,
 * produkty w tym arkuszu i ostatni nadany numer. SYMBOL_OD (Ustawienia → Integracje) podnosi dolną granicę,
 * gdy generator na Macu wydał numery, których jeszcze nie ma w Subiekcie. Wołać pod blokadą.
 */
function zajeteSymbole_() {
  var u = {};
  var dodaj = function (n) { n = parseInt(n, 10); if (n >= 1 && n <= SYMBOL_MAX) u[n] = true; };
  czytaj_("PRODUKTY").forEach(function (p) {
    if (/^\d{1,5}$/.test(String(p.productId))) dodaj(p.productId);
    var nk = numerZEan_(p.ean); if (nk) dodaj(nk);
    // Warianty mają własne Symbole i EAN (od 14.12)
    (Array.isArray(p.variants) ? p.variants : []).forEach(function (v) {
      if (v && /^\d{1,5}$/.test(String(v.sku || ""))) dodaj(v.sku);
      var nv = v && numerZEan_(v.ean); if (nv) dodaj(nv);
    });
  });
  zajeteWMagazynie_().forEach(dodaj);
  var max = parseInt(wlasciwosc_("OSTATNI_SYMBOL") || "0", 10);
  var od = parseInt(wlasciwosc_("SYMBOL_OD") || "0", 10);
  return { zajete: u, start: Math.max(max + 1, od || 0) };
}

/** Błąd ręcznie wpisanego Symbolu albo "" (wolny). p = produkt, który już go ma (edycja). Wołać pod blokadą albo do podglądu. */
function bladSymbolu_(symbol, p) {
  var t = String(symbol || "").trim();
  var nr = parseInt(t, 10);
  if (!/^\d{1,5}$/.test(t) || nr < 1 || nr > SYMBOL_MAX) return "Symbol to liczba od 1 do " + SYMBOL_MAX;
  if (p && String(nr) === String(p.productId)) return "";
  if (zajeteSymbole_().zajete[nr]) return "Symbol " + nr + " jest już zajęty (magazyn OFI, kolejka druku albo inny produkt)";
  return "";
}

/** Błąd ręcznie wpisanego EAN albo "": 8 lub 13 cyfr z poprawną cyfrą kontrolną, nieużywany przez inny produkt. */
function bladEan_(kod, p) {
  var t = String(kod || "").trim();
  if (!/^(\d{8}|\d{13})$/.test(t)) return "EAN to 13 cyfr (albo 8 dla EAN-8)";
  var d = t.length === 13 ? t.slice(0, 12) : "00000" + t.slice(0, 7);
  if (cyfraKontrolna_(d) !== t.slice(-1)) return "Zła cyfra kontrolna EAN (powinna być " + cyfraKontrolna_(d) + ")";
  var inny = czytaj_("PRODUKTY").filter(function (x) { return (!p || x.id !== p.id) && (String(x.ean) === t || String(x.gtin) === t); })[0];
  if (inny) return "EAN " + t + " ma już produkt " + inny.productId + (inny.name ? " (" + inny.name + ")" : "");
  var nr = numerZEan_(t);
  if (nr && (!p || String(nr) !== String(p.productId)) && zajeteSymbole_().zajete[nr]) return "EAN wewnętrzny " + t + " należy do zajętego Symbolu " + nr;
  return "";
}

// ═══════════════════════════════════════════════════════════════════════════
// Subiekt INCO: odczyt ST_INCO i ujednolicenie kodów
// ═══════════════════════════════════════════════════════════════════════════
/** Stary Symbol z Subiekta INCO (przed ujednoliceniem) – po nim szukamy stanów w ST_INCO. */
function symbolInco_(p) {
  return (p && p.productData && p.productData.inco && p.productData.inco.symbol) ? String(p.productData.inco.symbol) : "";
}

/** Wiersze karty ST_INCO (nagłówek „Symbol” w jednym z pierwszych wierszy). */
function wierszeStInco_() {
  var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
  if (!id) throw new Error("Brak arkusza Magazyn (MAGAZYN_ARKUSZ_ID)");
  var sh = SpreadsheetApp.openById(id).getSheetByName("ST_INCO");
  if (!sh) throw new Error("Brak karty ST_INCO w arkuszu Magazyn");
  var w = sh.getDataRange().getDisplayValues();
  var r = 0;
  while (r < Math.min(w.length, 15) && String(w[r][0]).trim() !== "Symbol") r++;
  if (r >= w.length || String(w[r][0]).trim() !== "Symbol") throw new Error("ST_INCO: nie znalazłem nagłówka Symbol");
  var nag = w[r].map(function (x) { return String(x).trim(); });
  var k = function (n) { return nag.indexOf(n); };
  var K = { type: k("Rodzaj"), group: k("Grupa"), name: k("Nazwa"), unit: k("J.m."), net: k("Detaliczna_netto"), gross: k("Detaliczna_brutto"),
    desc: k("Opis"), ean: k("Kod_kreskowy"), loc: k("Lokalizacja"), status: k("Status_Subiekt"), stock: k("Stan_Lacznie"), res: k("Rezerwacja_Lacznie") };
  var v = function (x, i) { return i >= 0 ? String(x[i] == null ? "" : x[i]).trim() : ""; };
  var liczba = function (t) { return String(t).replace(/\s/g, "").replace(",", "."); };
  return w.slice(r + 1).filter(function (x) { return String(x[0]).trim(); }).map(function (x) {
    return { symbol: String(x[0]).trim(), type: v(x, K.type), group: v(x, K.group), name: v(x, K.name), unit: v(x, K.unit),
      priceNet: liczba(v(x, K.net)), price: liczba(v(x, K.gross)), description: v(x, K.desc), ean: v(x, K.ean),
      location: v(x, K.loc), status: v(x, K.status), stock: liczba(v(x, K.stock)), reserved: liczba(v(x, K.res)) };
  });
}

/**
 * Propozycja kodów wg obecnego schematu dla produktów z INCO, których Symbol nie jest liczbą 1–10999:
 * – Symbol z końcówką _nnnn i EAN wewnętrzny z tym samym numerem (np. AGUA-FLO_1272) → Symbol nnnn, EAN bez zmian;
 * – poprawny EAN wewnętrzny 1234567… → Symbol = numer z EAN, EAN bez zmian;
 * – pozostałe (N123, brak lub zły EAN) → następny wolny Symbol jak w generatorze + EAN 1234567+(89000+nr)+kontrolna.
 * ids – tylko te produkty (domyślnie wszystkie do ujednolicenia).
 */
function propozycjaKodow_(ids) {
  var wybrane = ids && ids.length ? ids.reduce(function (o, i) { o[i] = true; return o; }, {}) : null;
  var wszystkie = czytaj_("PRODUKTY");
  var z = zajeteSymbole_();
  var wlasne = {}; // numer → produkt, który już go ma jako Symbol
  wszystkie.forEach(function (p) {
    if (/^\d{1,5}$/.test(String(p.productId))) wlasne[+p.productId] = p;
    // Symbole wariantów (od 0.17.0) też są zajęte
    (Array.isArray(p.variants) ? p.variants : []).forEach(function (v) {
      if (v && /^\d{1,5}$/.test(String(v.sku || ""))) wlasne[+v.sku] = wlasne[+v.sku] || p;
    });
  });
  var doZmiany = wszystkie.filter(function (p) {
    if (wybrane && !wybrane[p.id]) return false;
    if (!wybrane && !(p.source === "inco" || (p.productData && p.productData.inco))) return false;
    // Rodzic z wariantami nie ma Symbolu ani EAN (kody mają warianty) – nie ujednolicamy go
    if (czyZnacznikRodzica_(p.productId) || rodzicBezKodow_(p)) return false;
    return !/^\d{1,5}$/.test(String(p.productId)) || +p.productId < 1 || +p.productId > SYMBOL_MAX;
  });
  return doZmiany.map(function (p) {
    var o = { id: p.id, name: p.name, oldSymbol: String(p.productId), oldEan: String(p.ean || (p.productData && p.productData.inco && p.productData.inco.ean) || "") };
    var nrE = numerZEan_(p.ean);
    var m = String(p.productId).match(/_(\d{1,5})$/);
    var nrS = m ? parseInt(m[1], 10) : null;
    // Numer z EAN wewnętrznego (jest na etykiecie), a bez EAN – z końcówki Symbolu (_1272)
    var nr = nrE || (nrS && nrS <= SYMBOL_MAX ? nrS : null);
    if (nr && (!wlasne[nr] || wlasne[nr].id === p.id)) {
      o.newSymbol = nr; o.newEan = nrE ? p.ean : eanZNumeru_(nr); o.rule = nrE ? "numer z EAN" : "numer z Symbolu";
      if (nrE && nrS && nrS !== nrE) o.note = "końcówka Symbolu " + nrS + " ≠ numer w EAN " + nrE + " – biorę z EAN";
    } else {
      if (nr && wlasne[nr]) o.note = "Symbol " + nr + " ma już produkt „" + (wlasne[nr].name || wlasne[nr].id) + "” (może to ten sam towar w OFI) – nadaję nowy";
      nr = nastepnyWolny_(z);
      o.newSymbol = nr; o.newEan = eanZNumeru_(nr); o.rule = "nowy numer";
    }
    z.zajete[nr] = true;
    wlasne[nr] = p;
    return o;
  });
}

function nastepnyWolny_(z) {
  var max = 0;
  Object.keys(z.zajete).forEach(function (k) { if (+k > max) max = +k; });
  var n = Math.max(1, max + 1, z.start);
  while (z.zajete[n]) n++;
  if (n > SYMBOL_MAX) throw new Error("Wyczerpany zakres Symboli 1–" + SYMBOL_MAX);
  return n;
}

function podgladSymbolu_() { return nastepnyWolny_(zajeteSymbole_()); }

function nadajSymbol_() {
  var nr = nastepnyWolny_(zajeteSymbole_());
  PropertiesService.getScriptProperties().setProperty("OSTATNI_SYMBOL", String(nr));
  return nr;
}

function numerZEan_(kod) {
  kod = String(kod || "").trim();
  if (!/^1234567\d{5,6}$/.test(kod)) return null;
  var n = parseInt(kod.slice(7, 12), 10) - EAN_PRZESUNIECIE;
  return n >= 1 && n <= SYMBOL_MAX ? n : null;
}

function zajeteWMagazynie_() {
  var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
  if (!id) return [];
  var cache = CacheService.getScriptCache();
  var c = cache.get("zajeteMagazyn");
  if (c) return JSON.parse(c);
  var out = [];
  var ss = SpreadsheetApp.openById(id);
  ["ST_OFI"].forEach(function (nazwa) {
    var sh = ss.getSheetByName(nazwa);
    if (!sh) return;
    var w = sh.getDataRange().getValues();
    // Nagłówek nie jest w 1. wierszu (nad nim jest opis importu) – szukamy wiersza z „Symbol”
    var nagW = -1, kol = 0, kolKod = -1;
    for (var r = 0; r < Math.min(w.length, 15) && nagW < 0; r++) {
      for (var j = 0; j < w[r].length; j++) {
        if (/^symbol$/i.test(String(w[r][j]).trim())) { nagW = r; kol = j; }
      }
    }
    if (nagW < 0) return;
    for (var j2 = 0; j2 < w[nagW].length; j2++) if (/^kod_kreskowy$/i.test(String(w[nagW][j2]).trim())) kolKod = j2;
    for (var i = nagW + 1; i < w.length; i++) {
      var sym = String(w[i][kol]).trim();
      var n = null;
      if (/^\d{1,6}$/.test(sym)) n = parseInt(sym, 10);
      else { var m = sym.match(/_(\d{4,5})$/); if (m) n = parseInt(m[1], 10); }
      if (n && n <= SYMBOL_MAX) out.push(n);
      // Numer zakodowany w EAN wewnętrznym (1234567 + 89000+nr) też jest zajęty
      if (kolKod >= 0) {
        var kod = String(w[i][kolKod]).trim();
        if (/^1234567\d{5,6}$/.test(kod)) {
          var nk = parseInt(kod.slice(7, 12), 10) - EAN_PRZESUNIECIE;
          if (nk >= 1 && nk <= SYMBOL_MAX) out.push(nk);
        }
      }
    }
  });
  var druk = ss.getSheetByName(DRUK_KARTA);
  if (druk && druk.getLastRow() > 1) {
    var wd = druk.getDataRange().getValues();
    var kk = wd[0].map(function (v) { return String(v).trim(); }).indexOf("Kod");
    var ks = wd[0].map(function (v) { return String(v).trim(); }).indexOf("Symbol");
    var kst = wd[0].map(function (v) { return String(v).trim(); }).indexOf("Status");
    for (var r2 = 1; r2 < wd.length; r2++) {
      if (kst >= 0 && /^anulowan/i.test(String(wd[r2][kst]).trim())) continue; // anulowane zlecenie nie blokuje numeru
      var nd = kk >= 0 ? numerZEan_(wd[r2][kk]) : null;
      if (nd) out.push(nd);
      if (ks >= 0 && /^\d{1,5}$/.test(String(wd[r2][ks]).trim())) out.push(parseInt(wd[r2][ks], 10));
    }
  }
  cache.put("zajeteMagazyn", JSON.stringify(out), 60);
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// Dysk
// ═══════════════════════════════════════════════════════════════════════════
function folderGlowny_() {
  var id = wlasciwosc_("FOLDER_ID");
  if (!id) throw new Error("Brak FOLDER_ID – uruchom instaluj");
  return DriveApp.getFolderById(id);
}

function podfolder_(rodzic, nazwa) {
  var it = rodzic.getFoldersByName(nazwa);
  return it.hasNext() ? it.next() : rodzic.createFolder(nazwa);
}

// ─── Struktura na Dysku ────────────────────────────────────────────────────
// Manager Products – pliki / Katalog produktów / <Kategoria główna> / <Kategoria> / <Podkategoria> / <Symbol> <nazwa> /
// Produkty bez kategorii: Katalog produktów / _Bez kategorii /. Zmiana kategorii lub nazwy przenosi folder.
var FOLDER_KATALOG = "Katalog produktów";
var FOLDER_BEZ_KATEGORII = "_Bez kategorii";

function bezpiecznaNazwa_(t) { return String(t || "").replace(/[\/\\]/g, "-").replace(/\s+/g, " ").trim().slice(0, 120); }

/** Znacznik rodzica z wariantami zamiast Symbolu: „R” + id wiersza. Nie jest SKU, nie idzie do WP ani Subiektu. */
function znacznikRodzica_(id) { return "R" + Number(id); }
function czyZnacznikRodzica_(s) { return /^R\d+$/.test(String(s || "")); }

/** Kody (SKU i EAN) na produkcie nadrzędnym zamiast na wariantach – wybór przy produkcie (21.12). */
function kodyNaRodzicu_(pd) { return !!(pd && pd.codes === "parent"); }
/** Rodzic z wariantami, którego kody mają warianty (domyślnie, decyzja 14.12) – sam nie ma SKU ani EAN. */
function rodzicBezKodow_(p) { return rodzicZWariantami_(p) && !kodyNaRodzicu_(p.productData); }
/** Kody wariantów wg wyboru: na wariantach – nadaj brakujące; na rodzicu – warianty bez SKU i EAN (GS1 zostaje). Wołać pod blokadą. */
function kodyWariantow_(war, stare, pd) {
  if (!kodyNaRodzicu_(pd)) return nadajWariantom_(war, stare);
  war.forEach(function (v) { delete v.sku; delete v.ean; });
  return war;
}

/** Produkt nadrzędny z wariantami (typ variable i co najmniej jeden wariant). */
function rodzicZWariantami_(p) {
  return !!(p && p.productData && p.productData.type === "variable" && Array.isArray(p.variants) && p.variants.length);
}

/**
 * Nazwa pliku zdjęcia wariantu na Dysku: „<nr produktu nadrzędnego>_<SKU wariantu>_<nr wariantu>.jpg”,
 * np. R5_1601_1.jpg (nr wariantu = pozycja na liście wariantów, od 1). Zdjęcie wspólne kilku wariantów: R5_1601_1_1602_2.jpg.
 */
function nazwaZdjeciaWariantu_(p, v, rozsz) {
  var lista = Array.isArray(v) ? v : [v];
  var czesci = lista.map(function (x) {
    var nr = (p.variants || []).indexOf(x) + 1;
    if (!nr) (p.variants || []).forEach(function (w, i) { if (!nr && w && w.sku && String(w.sku) === String(x.sku)) nr = i + 1; });
    return String(x.sku) + "_" + (nr || 1);
  });
  return bezpiecznaNazwa_(p.productId + "_" + czesci.join("_")).slice(0, 150) + (rozsz || ".jpg");
}

/**
 * Po zapisie wariantów: zdjęcie wariantu dostaje nazwę rodzic_SKU_nr wariantu (R5_1601_1.jpg),
 * zdjęcie wspólne kilku wariantów – wszystkie ich SKU. Nie rusza packshotu głównego.
 */
function nazwijZdjeciaWariantow_(p) {
  var skuZdjecia = {}, kolejnosc = [];
  (p.variants || []).forEach(function (v) {
    if (!v || !v.photo || !v.sku || /^#/.test(v.photo) || v.photo === p.packshotId) return;
    if (!skuZdjecia[v.photo]) { skuZdjecia[v.photo] = []; kolejnosc.push(v.photo); }
    skuZdjecia[v.photo].push(v);
  });
  var zmienione = 0;
  kolejnosc.forEach(function (id) {
    var f;
    try { f = DriveApp.getFileById(id); } catch (e) { return; }
    var stara = f.getName();
    var m = stara.match(/\.[a-z0-9]{2,5}$/i);
    var nowa = nazwaZdjeciaWariantu_(p, skuZdjecia[id], m ? m[0] : ".jpg");
    if (stara === nowa) return;
    try {
      if (!f.getDescription()) f.setDescription(ZRODLO_PREFIKS + stara); // pierwotna nazwa zostaje w opisie pliku
      f.setName(nowa); zmienione++;
    } catch (e) { /* plik nie nasz – zostaje */ }
  });
  if (zmienione) CacheService.getScriptCache().remove("nazwyZdjec_" + Number(p.id));
  return zmienione;
}

/** Pierwotna nazwa pliku (z opisu „Plik źródłowy: …”), pusta gdy brak. */
function zrodloPliku_(f) {
  var o = String(f.getDescription() || "");
  return o.indexOf(ZRODLO_PREFIKS) === 0 ? o.slice(ZRODLO_PREFIKS.length) : "";
}

function nazwaFolderuProduktu_(p) { return bezpiecznaNazwa_(p.productId + (p.name ? " " + p.name : "")); }

/** Folder kategorii (tworzy brakujące poziomy). */
function folderKategorii_(sciezka) {
  var f = podfolder_(folderGlowny_(), FOLDER_KATALOG);
  var cz = String(sciezka || "").split(">").map(function (x) { return bezpiecznaNazwa_(x); }).filter(String);
  if (!cz.length) return podfolder_(f, FOLDER_BEZ_KATEGORII);
  cz.forEach(function (n) { f = podfolder_(f, n); });
  return f;
}

/** Istniejący folder kategorii albo null (bez tworzenia). */
function znajdzFolderKategorii_(sciezka) {
  var it = folderGlowny_().getFoldersByName(FOLDER_KATALOG);
  if (!it.hasNext()) return null;
  var f = it.next();
  var cz = String(sciezka || "").split(">").map(function (x) { return bezpiecznaNazwa_(x); }).filter(String);
  for (var i = 0; i < cz.length; i++) {
    var n = f.getFoldersByName(cz[i]);
    if (!n.hasNext()) return null;
    f = n.next();
  }
  return f;
}

function folderProduktu_(s, p) { return folderDlaProduktu_(p); }

/**
 * Folder produktu we właściwym miejscu: jeśli już istnieje, przenosi go do folderu kategorii
 * i poprawia nazwę (Symbol + nazwa); jeśli nie – tworzy. Zapisuje driveFolderId.
 */
function folderDlaProduktu_(p) {
  var cel = folderKategorii_(p.category);
  var nazwa = nazwaFolderuProduktu_(p);
  var f = null;
  if (p.driveFolderId) { try { f = DriveApp.getFolderById(p.driveFolderId); if (f.isTrashed()) f = null; } catch (e) { f = null; } }
  if (!f) {
    var it = cel.getFoldersByName(nazwa);
    f = it.hasNext() ? it.next() : cel.createFolder(nazwa);
  } else {
    var rodzice = f.getParents();
    var wCelu = false;
    while (rodzice.hasNext()) if (rodzice.next().getId() === cel.getId()) wCelu = true;
    if (!wCelu) f.moveTo(cel);
    if (f.getName() !== nazwa) f.setName(nazwa);
  }
  if (p.id && f.getId() !== p.driveFolderId) { try { zmien_("PRODUKTY", p.id, { driveFolderId: f.getId() }); } catch (e) { /* */ } }
  p.driveFolderId = f.getId();
  return f;
}

/**
 * Drzewo folderów = drzewo kategorii. stare/nowe: listy ścieżek, renames: [{from, to}].
 * Zmiana nazwy → zmiana nazwy folderu; nowa kategoria → nowy folder; usunięta kategoria →
 * jej produkty tracą kategorię i ich foldery idą do „_Bez kategorii”, a folder kategorii do kosza Dysku (30 dni na odzyskanie).
 */
function synchronizujFolderyKategorii_(stare, nowe, renames) {
  var wynik = { created: 0, deleted: 0, uncategorized: 0 };
  renames = (renames || []).filter(function (r) { return r && r.from && r.to && r.from !== r.to; });
  if (renames.length) przemianujFolderyKategorii_(renames);
  var zrodla = {}, cele = {}, juz = {};
  renames.forEach(function (r) { zrodla[r.from] = true; cele[r.to] = true; });
  stare.forEach(function (k) { juz[k] = true; });
  var jest = {};
  nowe.forEach(function (k) { jest[k] = true; });

  // Nowe kategorie
  nowe.filter(function (k) { return !juz[k] && !cele[k]; }).forEach(function (k) { folderKategorii_(k); wynik.created++; });

  // Usunięte kategorie (najpierw najgłębsze)
  var usuniete = stare.filter(function (k) { return !jest[k] && !zrodla[k]; })
    .sort(function (a, b) { return b.split(">").length - a.split(">").length; });
  if (usuniete.length) {
    var zmiany = {};
    czytaj_("PRODUKTY").forEach(function (p) {
      var c = String(p.category || "");
      if (!c) return;
      var trafia = usuniete.some(function (k) { return c === k || c.indexOf(k + " > ") === 0; });
      if (!trafia) return;
      zmiany[p.id] = { category: "", needsReview: true, updatedAt: new Date().toISOString(),
        reviewFields: brakujacePola_(Object.assign({}, p, { category: "" })) };
      wynik.uncategorized++;
      if (p.driveFolderId) { try { folderDlaProduktu_(Object.assign({}, p, { category: "", id: null })); } catch (e) { /* */ } }
    });
    zmienWiele_("PRODUKTY", zmiany);
    var bez = folderKategorii_("");
    usuniete.forEach(function (k) {
      var f = znajdzFolderKategorii_(k);
      if (!f) return;
      // Coś, czego aplikacja nie zna (np. pliki dodane ręcznie), też ratujemy do „_Bez kategorii”
      var pl = f.getFiles(); while (pl.hasNext()) pl.next().moveTo(bez);
      var fs = f.getFolders(); while (fs.hasNext()) { var sub = fs.next(); if (!jest[k + " > " + sub.getName()]) sub.moveTo(bez); }
      f.setTrashed(true);
      wynik.deleted++;
    });
  }
  return wynik;
}

/** Wszystkie foldery kategorii z drzewa (przy porządkowaniu). */
function utworzFolderyKategorii_() {
  var n = 0;
  kategorie_().forEach(function (k) { folderKategorii_(k); n++; });
  return n;
}

/** Po zmianie nazwy kategorii w Ustawieniach: zmienia nazwy folderów kategorii (od najpłytszych). */
function przemianujFolderyKategorii_(renames) {
  renames.slice().sort(function (a, b) { return a.from.split(">").length - b.from.split(">").length; }).forEach(function (r) {
    var zCz = r.from.split(">").map(function (x) { return x.trim(); });
    var doCz = r.to.split(">").map(function (x) { return x.trim(); });
    if (zCz.length !== doCz.length || zCz[zCz.length - 1] === doCz[doCz.length - 1]) return;
    // rodzic jest już przemianowany, więc szukamy pod nową ścieżką rodzica
    var stary = znajdzFolderKategorii_(doCz.slice(0, -1).concat([zCz[zCz.length - 1]]).join(" > "));
    if (!stary) return;
    var juz = znajdzFolderKategorii_(r.to);
    if (juz) { // nowa nazwa już istnieje – przenosimy zawartość
      var fs = stary.getFolders(); while (fs.hasNext()) fs.next().moveTo(juz);
      var pl = stary.getFiles(); while (pl.hasNext()) pl.next().moveTo(juz);
      stary.setTrashed(true);
    } else stary.setName(bezpiecznaNazwa_(doCz[doCz.length - 1]));
  });
}

/** Wszystkie zdjęcia produktu z Dysku: packshot, zbliżenia, oryginały, zdjęcia wariantów. */
function zdjeciaProduktu_(p) {
  return [p.packshotId].concat(p.detailPhotos || [], p.rawPhotos || [], (p.variants || []).map(function (v) { return v && v.photo; }))
    .filter(function (x) { return x; }).map(String);
}

var ZRODLO_PREFIKS = "Plik źródłowy: ";

function zapiszPlik_(folder, nazwa, f) {
  var blob = Utilities.newBlob(Utilities.base64Decode(f.contentBase64), f.contentType || "application/octet-stream", nazwa);
  var plik = folder.createFile(blob);
  // Nazwa pliku z telefonu/komputera (np. IMG_1234.jpg) – w opisie pliku, żeby dało się znaleźć oryginał
  if (f.name && f.name !== nazwa) { try { plik.setDescription(ZRODLO_PREFIKS + f.name); } catch (e) { /* */ } }
  try { plik.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* domena może blokować */ }
  return plik;
}

function rozszerzenie_(typ, domyslne) {
  var m = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic",
    "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "audio/webm": ".webm",
    "audio/ogg": ".ogg", "audio/mpeg": ".mp3", "audio/wav": ".wav" };
  return m[String(typ || "").split(";")[0]] || "." + domyslne;
}

// ═══════════════════════════════════════════════════════════════════════════
// AI: transkrypcja, ekstrakcja, opisy, packshot
// ═══════════════════════════════════════════════════════════════════════════
function przetworzProdukt_(id, kto) {
  var p = znajdz_("PRODUKTY", id);
  if (!p) throw new Error("Produkt nie istnieje");
  var ust = AKCJE["settings.get"]({}, null);
  var zm = { aiError: "" };
  var bledy = [];

  // 1. Transkrypcja
  var tekst = p.transcription;
  // Bez klucza OpenAI transkrypcja jest wyłączona (dyktowanie przez Wispr) – to nie błąd.
  if (!tekst && p.voiceNoteId && wlasciwosc_("OPENAI_KEY")) {
    try {
      var slowa = [];
      ust.dictionaries.forEach(function (s) { if (s.type === "lista" || s.type === "wiele") slowa = slowa.concat(s.values); });
      tekst = transkrybuj_(DriveApp.getFileById(p.voiceNoteId).getBlob(), slowa);
      zm.transcription = tekst;
    }
    catch (e) { bledy.push("transkrypcja: " + e.message); }
  }

  // 2. Ekstrakcja danych (ręczne dane mają pierwszeństwo)
  var dane = {};
  if (tekst) {
    try { dane = wyciagnijDane_(tekst, ust.categories, ust.dictionaries); }
    catch (e) { bledy.push("ekstrakcja: " + e.message); }
  }
  ["name", "category", "origin", "dimensions", "productDimensions", "material", "descriptionRaw", "usp"].forEach(function (k) {
    if (!p[k] && dane[k]) zm[k] = dane[k];
  });
  if (!p.weight && dane.weight) zm.weight = dane.weight;
  if (!p.purchaseCost && dane.purchaseCost) zm.purchaseCost = num_(dane.purchaseCost);
  if (!p.suggestedPrice && dane.suggestedPrice) zm.suggestedPrice = num_(dane.suggestedPrice);
  if ((!p.quantity || p.quantity === 1) && dane.quantity > 1) zm.quantity = dane.quantity;
  if (dane.purchaseCurrency) zm.purchaseCurrency = dane.purchaseCurrency;
  if (zm.category && ust.categories.indexOf(zm.category) < 0) delete zm.category; // tylko ścieżki z drzewa
  if (dane.attributes && typeof dane.attributes === "object") {
    var at = Object.assign({}, p.attributes || {});
    Object.keys(dane.attributes).forEach(function (k) {
      var v = dane.attributes[k];
      if (Array.isArray(v)) v = v.join(", ");
      if (v !== null && v !== undefined && String(v).trim() && !at[k]) at[k] = String(v).trim();
    });
    zm.attributes = at;
    synchronizujPola_({ attributes: at }, zm);
  }

  // Warianty z głosówki (np. 20 wzorów kuripe) – tylko gdy produkt nie ma jeszcze wariantów
  if (Array.isArray(dane.variants) && dane.variants.length > 1 && !(p.variants || []).length) {
    var war = dane.variants.map(function (v) {
      var vals = {};
      Object.keys(v.values || {}).forEach(function (k) { var x = String(v.values[k] || "").trim(); if (x) vals[k] = x; });
      return { values: vals, photo: "", qty: Math.max(0, parseInt(v.qty, 10) || 1), price: "" };
    }).filter(function (v) { return Object.keys(v.values).length; });
    if (war.length) {
      upewnijKolumne_("PRODUKTY", "variants");
      war = zablokuj_(function () { return kodyWariantow_(war, [], p.productData); }); // Symbol i EAN dla każdego wariantu (chyba że kody na rodzicu)
      zm.variants = war;
      zm.quantity = war.reduce(function (a, v) { return a + v.qty; }, 0) || 1;
      var nazwy = [];
      war.forEach(function (v) { Object.keys(v.values).forEach(function (k) { if (nazwy.indexOf(k) < 0) nazwy.push(k); }); });
      upewnijKolumne_("PRODUKTY", "productData");
      var pdS = p.productData && !Array.isArray(p.productData) ? p.productData : {};
      zm.productData = Object.assign({}, pdS, { type: "variable", variantAttrs: nazwy });
    }
  }

  var nowy = Object.assign({}, p, zm);
  zm.marginPercent = marza_(nowy.purchaseCost, nowy.suggestedPrice);
  var braki = brakujacePola_(nowy);

  // 3. Opisy – NIE automatycznie (zgł. 36, 18.12.2026: przy dodaniu często brakuje danych;
  //    opisy robi przycisk „Generuj opisy AI” w Edytuj). OPISY_AUTO = tak przywraca stare zachowanie.
  if (String(wlasciwosc_("OPISY_AUTO") || "").toLowerCase() === "tak" && (nowy.name || nowy.descriptionRaw) && !p.descriptionShop) {
    try {
      var op = generujOpisy_(nowy, ust);
      zm.descriptionShop = op.shop || ""; zm.descriptionShort = op.short || ""; zm.descriptionFb = op.fb || ""; zm.descriptionIg = op.ig || "";
      // Dane celne z AI tylko tam, gdzie puste (ręcznie wpisane zostają)
      var cel = op.customs || {}, pdA = Object.assign({}, p.productData || {});
      var hs = String(cel.hsCode || "").replace(/\D/g, "").slice(0, 10);
      if (hs && !pdA.hsCode) pdA.hsCode = hs;
      if (/^[A-Za-z]{2}$/.test(String(cel.country || "")) && !pdA.customsCountry) pdA.customsCountry = String(cel.country).toUpperCase();
      if (cel.description && !pdA.customsDescription) pdA.customsDescription = opisCelny_(cel.description);
      upewnijKolumne_("PRODUKTY", "productData");
      zm.productData = pdA;
    } catch (e) { bledy.push("opisy: " + e.message); }
  }

  // 4. Packshot – tylko gdy PHOTOROOM_AUTO = tak (decyzja Dariusza 11.12: zdjęcia bywają już obrobione,
  //    packshot robimy na żądanie przyciskiem „packshot”)
  if (String(wlasciwosc_("PHOTOROOM_AUTO") || "").toLowerCase() === "tak" && !p.packshotId && wlasciwosc_("PHOTOROOM_KEY") && (p.rawPhotos || []).length) {
    try {
      var wyn = zrobZdjeciaProduktu_(nowy, p.rawPhotos[0], null, false);
      zm.packshotId = wyn.packshotId;
      if (wyn.detailId) zm.detailPhotos = (p.detailPhotos || []).concat([wyn.detailId]);
      if (wyn.ostrzezenie) bledy.push("zdjęcie: " + wyn.ostrzezenie);
    } catch (e) { bledy.push("packshot: " + e.message); }
  }

  zm.reviewFields = braki;
  zm.needsReview = braki.length > 0;
  zm.status = braki.length ? "do_uzupelnienia" : "gotowy";
  zm.aiError = bledy.join(" | ");
  zm.updatedAt = new Date().toISOString();
  zmien_("PRODUKTY", p.id, zm);
  if (p.driveFolderId && ((zm.category && zm.category !== p.category) || (zm.name && zm.name !== p.name))) {
    try { folderDlaProduktu_(Object.assign({}, p, zm)); } catch (e) { /* folder nie blokuje AI */ }
  }
  loguj_({ nazwa: kto || "system" }, "AI przetworzył produkt", "PRODUKTY", p.id, zm.aiError || "ok");
  return { transcription: tekst || "", extracted: dane, missingFields: braki, errors: bledy };
}

/** Wyzwalacz czasowy (co minutę): przetwarza produkty czekające na AI. */
// ─── Zdjęcia: synchronizacja z Dyskiem (w obie strony) ───
/**
 * Porównuje zdjęcia produktu z folderem na Dysku:
 * - plik usunięty na Dysku (kosz albo trwale) znika z produktu,
 * - nowe zdjęcie wrzucone do folderu produktu dochodzi do produktu (_PACKSHOT → packshot, _DETAL → zbliżenia, reszta → zdjęcia).
 * Zapisuje zmiany tylko, gdy coś się różni. Zwraca produkt po zmianach.
 */
function synchronizujZdjecia_(p) {
  if (!p.driveFolderId) return p;
  var folder;
  try { folder = DriveApp.getFolderById(p.driveFolderId); if (folder.isTrashed()) return p; } catch (e) { return p; }
  // Nazwa folderu zmieniona ręcznie na Dysku → wraca nazwa z aplikacji (Symbol + nazwa), bo po niej szukamy produktu
  var oczekiwana = nazwaFolderuProduktu_(p);
  if (folder.getName() !== oczekiwana) {
    var bylo = folder.getName();
    folder.setName(oczekiwana);
    loguj_({ nazwa: "Dysk" }, "przywrócono nazwę folderu", "PRODUKTY", p.id, "na Dysku było: " + bylo + " → " + oczekiwana);
  }
  var wFolderze = {}, nowe = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed() || !/^image\//.test(f.getMimeType())) continue;
    wFolderze[f.getId()] = f.getName();
  }
  var istnieje = function (id) {
    if (!id) return false;
    if (wFolderze[id] !== undefined) return true;
    try { return !DriveApp.getFileById(id).isTrashed(); } catch (e) { return false; } // przeniesiony gdzie indziej – zostaje
  };
  var znane = {};
  var raw = (p.rawPhotos || []).filter(function (id) { znane[id] = 1; return istnieje(id); });
  var life = p.detailPhotos ? p.detailPhotos.filter(function (id) { znane[id] = 1; return istnieje(id); }) : null;
  var pack = p.packshotId; if (pack) znane[pack] = 1;
  (p.variants || []).forEach(function (v) { if (v && v.photo) znane[v.photo] = 1; }); // zdjęcia wariantów nie trafiają do zdjęć produktu
  if (pack && !istnieje(pack)) pack = "";
  Object.keys(wFolderze).sort(function (a, b) { return wFolderze[a].localeCompare(wFolderze[b]); }).forEach(function (id) {
    if (znane[id]) return;
    var n = wFolderze[id];
    if (/_PACKSHOT_TEST/i.test(n) || /_WARIANT|_SKU_/i.test(n) || /^R\d+_\d+_\d+(_\d+_\d+)*\.[a-z0-9]+$/i.test(n)) return;
    if (/_PACKSHOT/i.test(n)) { if (!pack) pack = id; return; }
    if (/_DETAL/i.test(n)) { if (life) life.push(id); return; }
    raw.push(id); nowe.push(n);
  });
  var zm = {};
  if (JSON.stringify(raw) !== JSON.stringify(p.rawPhotos || [])) zm.rawPhotos = raw;
  if (life && JSON.stringify(life) !== JSON.stringify(p.detailPhotos)) zm.detailPhotos = life;
  if ((pack || "") !== (p.packshotId || "")) zm.packshotId = pack || "";
  if (!Object.keys(zm).length) return p;
  zmien_("PRODUKTY", p.id, zm);
  loguj_({ nazwa: "Dysk" }, "zdjęcia zsynchronizowane z Dyskiem", "PRODUKTY", p.id, nowe.length ? "nowe: " + nowe.join(", ") : "usunięte na Dysku");
  return Object.assign(p, zm);
}

/** Co 15 minut (z wyzwalacza przetworzKolejke) przegląda kolejne produkty – najwyżej 60 s na raz. */
function synchronizujZdjeciaWszystkich_(limitMs) {
  var props = PropertiesService.getScriptProperties();
  var ost = parseInt(props.getProperty("SYNC_ZDJEC_CZAS") || "0", 10);
  if (!limitMs && Date.now() - ost < 15 * 60 * 1000) return null;
  var start = Date.now(), lista = czytaj_("PRODUKTY").filter(function (p) { return p.driveFolderId; });
  var od = parseInt(props.getProperty("SYNC_ZDJEC_OD") || "0", 10), n = 0, zmienione = 0;
  for (var i = 0; i < lista.length; i++) {
    if (Date.now() - start > (limitMs || 60000)) break;
    var p = lista[(od + i) % lista.length];
    var przed = JSON.stringify([p.rawPhotos, p.packshotId, p.detailPhotos]);
    try { var po = synchronizujZdjecia_(p); if (JSON.stringify([po.rawPhotos, po.packshotId, po.detailPhotos]) !== przed) zmienione++; } catch (e) { /* */ }
    n++;
  }
  props.setProperty("SYNC_ZDJEC_OD", String(lista.length ? (od + n) % lista.length : 0));
  props.setProperty("SYNC_ZDJEC_CZAS", String(Date.now()));
  return { checked: n, changed: zmienione, total: lista.length };
}

function przetworzKolejke() {
  var start = Date.now();
  var czekaja = czytaj_("PRODUKTY").filter(function (p) { return p.status === "w_trakcie_obrobki"; });
  for (var i = 0; i < czekaja.length; i++) {
    if (Date.now() - start > 4 * 60 * 1000) break;
    try { przetworzProdukt_(czekaja[i].id, "automat"); }
    catch (e) {
      zmien_("PRODUKTY", czekaja[i].id, { status: "do_uzupelnienia", aiError: String(e.message || e) });
    }
  }
  if (Date.now() - start < 3 * 60 * 1000) { try { synchronizujZdjeciaWszystkich_(); } catch (e) { /* */ } }
}

function transkrybuj_(blob, slowa) {
  var klucz = wlasciwosc_("OPENAI_KEY");
  if (!klucz) throw new Error("brak OPENAI_KEY");
  var model = wlasciwosc_("MODEL_TRANSKRYPCJA") || "gpt-transcribe";
  var payload = { file: blob, model: model,
    prompt: "Nagranie przy rozpakowywaniu dostawy rękodzieła z Ameryki Południowej: nazwa produktu, materiał, pochodzenie, wymiary, ceny, ilość." +
      (slowa && slowa.length ? " Słownictwo: " + slowa.slice(0, 60).join(", ") + "." : "") };
  // Nowe modele (gpt-transcribe) przyjmują listę języków, starsze (whisper-1, gpt-4o-*) – jeden język
  if (/^(whisper|gpt-4o)/.test(model)) payload.language = "pl"; else payload["languages[]"] = "pl";
  var r = UrlFetchApp.fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "post",
    headers: { Authorization: "Bearer " + klucz },
    payload: payload,
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error("OpenAI " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).text;
}

function wyciagnijDane_(tekst, kategorie, sl) {
  var atrybuty = (sl || []).filter(function (s) { return s.kind === "atrybut" || s.kind === "wewnetrzny"; }).map(function (s) {
    return "- " + s.name + " (" + (s.type === "wiele" ? "jedna lub kilka wartości po przecinku" : s.type === "liczba" ? "liczba" : "jedna wartość") +
      (s.categories.length ? "; tylko dla kategorii: " + s.categories.join(", ") : "") + ")" +
      (s.values.length ? ": " + s.values.join(", ") : "");
  }).join("\n");
  var prompt =
    "Jesteś asystentem katalogowania produktów sklepu z rękodziełem z Ameryki Południowej.\n" +
    "Z transkrypcji głosówki wyciągnij dane produktu. Pomiń pola, których nie ma w tekście – nie zgaduj.\n" +
    "Kategoria (pole category) to dokładnie jedna ścieżka z listy, najgłębsza pasująca, albo pomiń pole:\n" + kategorie.join("\n") + "\n" +
    "Wymiary w formacie \"dł. x szer. x wys. cm\" albo \"45 cm\". productDimensions = prawdziwe wymiary produktu (np. długość naszyjnika); " +
    "dimensions = wymiary paczki do wysyłki (produkt złożony/zapakowany) – tylko gdy w tekście mowa o wysyłce, opakowaniu albo wymiarach po złożeniu. Ceny jako liczby. Waga w kg.\n" +
    (atrybuty ? "Atrybuty sklepu – używaj dokładnie wartości z listy, jeśli pasują:\n" + atrybuty + "\n" : "") +
    "Zwróć wyłącznie JSON z polami: name, category, origin, productDimensions, dimensions, weight, material, " +
    "purchaseCost, purchaseCurrency, suggestedPrice, quantity, descriptionRaw, usp, " +
    "attributes (obiekt {nazwa atrybutu: wartość}, tylko te z tekstu), " +
    "variants (tylko gdy w tekście jest kilka odmian tego samego produktu, np. różne wzory, odcienie, rozmiary: " +
    "lista [{\"values\": {nazwa atrybutu: wartość}, \"qty\": liczba sztuk}]; atrybuty, którymi różnią się odmiany, NIE trafiają do attributes; " +
    "\"po 2 sztuki każdego\" = qty 2 przy każdej odmianie).\n\n" +
    "Transkrypcja:\n\"\"\"\n" + tekst + "\n\"\"\"";
  return parsujJson_(llm_(prompt, 2000, modelEkstrakcji_()));
}

function generujOpisy_(p, ust) {
  var prompt =
    "Napisz po polsku opisy produktu marki OneRiver (rękodzieło i produkty z Ameryki Południowej, sklep oneriver.pl na WordPress/WooCommerce).\n" +
    "Tone of voice: " + (ust.tonGlosu || "") + "\nGrupa docelowa: " + (ust.grupaDocelowa || "") + "\n" +
    (ust.zakazaneSlowa ? "Nie używaj słów: " + ust.zakazaneSlowa + "\n" : "") +
    "Opis ręczny od właściciela jest najważniejszym źródłem – zachowaj jego fakty i sens. Nie wymyślaj faktów, których nie ma w danych.\n\nDane:\n" +
    JSON.stringify({ nazwa: p.name, kategoria: p.category, pochodzenie: p.origin, materiał: p.material,
      wymiary: p.productDimensions || "", waga: p.weight, opisRęczny: p.descriptionRaw, wyróżniki: p.usp, atrybuty: p.attributes || {},
      warianty: wariantyDoOpisu_(p.variants) }) +
    "\n\nZwróć wyłącznie JSON: {" +
    "\"customs\": dane celne do wysyłki poza UE: {\"hsCode\": kod taryfy celnej HS/CN, 6–8 cyfr, najlepiej pasujący do produktu, " +
    "\"country\": dwuliterowy kod ISO kraju pochodzenia (z pola pochodzenie lub atrybutów, pusty gdy nieznany), " +
    "\"description\": krótki opis celny po angielsku, NAJWYŻEJ 35 znaków (ze spacjami), same litery i spacje, np. \"handmade glass bead bracelet\"}, " +
    "\"shop\": opis do sklepu 120–200 słów w HTML (akapity <p>, potem lista <ul><li> z cechami: materiał, wymiary, pochodzenie, rodzaj itp.; " +
    "nazwa cechy pogrubiona, np. <li><strong>Materiał:</strong> bawełna</li>; gdy warianty mają różne wymiary – podaj je przy każdym wariancie, np. <li><strong>Wymiary:</strong> czarne 200 cm, szare 220 cm</li>), pod SEO, " +
    "\"short\": krótki opis do WooCommerce, 1–2 zdania, bez HTML, " +
    "\"fb\": post na Facebook 50–80 słów z wezwaniem do działania, \"ig\": post na Instagram 30–50 słów z hashtagami}.";
  return parsujJson_(llm_(prompt, 3000));
}

/** Warianty w skrócie do opisu AI: wartości + wymiary wariantu (np. ponczo 200 / 220 cm). */
function wariantyDoOpisu_(v) {
  var lista = v;
  if (typeof lista === "string") { try { lista = JSON.parse(lista || "[]"); } catch (e) { lista = []; } }
  if (!Array.isArray(lista) || !lista.length) return undefined;
  return lista.slice(0, 40).map(function (w) {
    var o = { wartości: (w && w.values) || {} };
    if (w && w.productDimensions) o.wymiary = w.productDimensions;
    return o;
  });
}

function modelTekstu_() { return wlasciwosc_("MODEL_TEKST") || "claude-sonnet-5-5"; }
function modelEkstrakcji_() { return wlasciwosc_("MODEL_EKSTRAKCJA") || "claude-haiku-5-5"; }

/** model: id modelu Claude (domyślnie MODEL_TEKST). Bez klucza Anthropic – zapasowo OpenAI. */
function llm_(prompt, maxTokens, model) {
  var ka = wlasciwosc_("ANTHROPIC_KEY");
  if (ka) {
    var r = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
      method: "post", contentType: "application/json", muteHttpExceptions: true,
      headers: { "x-api-key": ka, "anthropic-version": "2023-06-01" },
      payload: JSON.stringify({
        model: model || modelTekstu_(),
        max_tokens: maxTokens || 2000,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (r.getResponseCode() !== 200) throw new Error("Anthropic " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
    return JSON.parse(r.getContentText()).content.map(function (c) { return c.text || ""; }).join("");
  }
  var ko = wlasciwosc_("OPENAI_KEY");
  if (!ko) throw new Error("brak klucza Anthropic (Ustawienia → Integracje)");
  var r2 = UrlFetchApp.fetch("https://api.openai.com/v1/chat/completions", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ko },
    payload: JSON.stringify({
      model: /^gpt/.test(wlasciwosc_("MODEL_TEKST") || "") ? wlasciwosc_("MODEL_TEKST") : "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (r2.getResponseCode() !== 200) throw new Error("OpenAI " + r2.getResponseCode() + ": " + r2.getContentText().slice(0, 300));
  return JSON.parse(r2.getContentText()).choices[0].message.content;
}

function parsujJson_(t) {
  var m = String(t).match(/\{[\s\S]*\}/);
  if (!m) throw new Error("AI nie zwróciło JSON");
  return JSON.parse(m[0]);
}

/**
 * Photoroom Image Editing API v2 (/v2/edit, plan API Plus, 1 wywołanie = 1 zdjęcie z puli, ok. 0,10 USD).
 *
 * Style zdjęć. Zasada dla rękodzieła: produkt jest tylko wycinany z oryginalnego zdjęcia,
 * nigdy przerysowywany – poza stylem „ai” (Edit with AI generuje obraz od nowa, 1024 px).
 * cien: parametry nowego modelu cieni (nagłówek pr-ai-shadows-model-version: 2026-04-15).
 */
var STYLE_PHOTOROOM = {
  bialy: { nazwa: "Białe tło, cień dobrany przez AI", margines: "0.12", cien: {} },
  lezacy: { nazwa: "Leżący płasko – biżuteria, chusty, opaski", margines: "0.1",
    cien: { "shadow.subjectPoseOverride": "flatlay", "shadow.softnessOverride": "0.7", "shadow.intensityOverride": "0.35", "shadow.spreadOverride": "short" } },
  stojacy: { nazwa: "Stojący – ceramika, torby, instrumenty, słoiki", margines: "0.12",
    cien: { "shadow.subjectPoseOverride": "upright", "shadow.softnessOverride": "0.5", "shadow.intensityOverride": "0.55", "shadow.spreadOverride": "medium", "shadow.directionOverride": "behind" } },
  lewitacja: { nazwa: "Lewitacja – produkt unosi się nad cieniem (styl Mateusza)", margines: "0.15", staryCien: "ai.floating" },
  bez_cienia: { nazwa: "Białe tło bez cienia", margines: "0.1" },
  ai: { nazwa: "Edit with AI według promptu (przerysowuje produkt, 1024 px)", ai: true },
};

/** Pary „początek ścieżki = wartość” z tekstu (jedna para w linii). */
function regulyKategorii_(tekst) {
  return String(tekst || "").split(/\n/).map(function (l) {
    var i = l.indexOf("=");
    return i < 0 ? null : { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() };
  }).filter(function (r) { return r && r.k && r.v; });
}

/** Wartość dla kategorii: najdłuższy pasujący początek ścieżki, potem „*”. */
function dlaKategorii_(tekst, kategoria) {
  var kat = String(kategoria || "").toLowerCase(), naj = null, gw = null;
  regulyKategorii_(tekst).forEach(function (r) {
    if (r.k === "*") { gw = r.v; return; }
    var k = r.k.toLowerCase();
    if ((kat === k || kat.indexOf(k + " >") === 0) && (!naj || k.length > naj.k.length)) naj = { k: k, v: r.v };
  });
  return naj ? naj.v : gw;
}

function stylDlaProduktu_(kategoria, wymuszony) {
  if (wymuszony && STYLE_PHOTOROOM[wymuszony]) return wymuszony;
  var props = PropertiesService.getScriptProperties();
  // Zgodność z 0.4.2: tryb „ai” ustawiony w starszej wersji
  if (!props.getProperty("PHOTOROOM_STYL") && String(props.getProperty("PHOTOROOM_TRYB") || "").toLowerCase() === "ai") return "ai";
  var styl = String(wlasciwosc_("PHOTOROOM_STYL") || "auto").trim();
  if (styl !== "auto" && STYLE_PHOTOROOM[styl]) return styl;
  var zKat = dlaKategorii_(wlasciwosc_("PHOTOROOM_STYLE_KATEGORII"), kategoria);
  return zKat && STYLE_PHOTOROOM[zKat] ? zKat : "bialy";
}

/** Parametry i nagłówki zapytania dla stylu. */
function parametryPhotoroom_(styl, kategoria, analiza) {
  var s = STYLE_PHOTOROOM[styl];
  var naglowki = { "x-api-key": wlasciwosc_("PHOTOROOM_KEY") };
  var format = String(wlasciwosc_("PHOTOROOM_FORMAT") || "jpeg").toLowerCase() === "png" ? "png" : "jpeg";
  if (s.ai) {
    return { naglowki: naglowki, format: "png", p: {
      removeBackground: "false", referenceBox: "originalImage",
      "editWithAI.mode": "ai.auto", "editWithAI.seed": "42",
      "editWithAI.prompt": wlasciwosc_("PHOTOROOM_PROMPT") + (analiza && analiza.hand ? " Remove the hand and fingers completely; show only the product." : ""),
    } };
  }
  var props = PropertiesService.getScriptProperties();
  var p = {
    removeBackground: "true",
    outputSize: wlasciwosc_("PHOTOROOM_ROZMIAR") || "2000x2000",
    padding: props.getProperty("PHOTOROOM_MARGINES") || s.margines,
    "export.format": format,
  };
  naglowki["pr-hd-background-removal"] = "auto"; // ostrzejsze krawędzie (frędzle, pióra, koraliki)
  // Dłoń albo inne rzeczy na zdjęciu: tnij tylko sam produkt (piksele produktu bez zmian)
  // (Photoroom nie łączy segmentacji tekstem z HD wycinaniem – wtedy bez nagłówka HD)
  if (analiza && (analiza.hand || analiza.remove)) {
    p["segmentation.prompt"] = analiza.keep || "product";
    p["segmentation.negativePrompt"] = analiza.remove || "hand, finger, arm";
    delete naglowki["pr-hd-background-removal"];
  }
  {
    p["background.color"] = String(wlasciwosc_("PHOTOROOM_TLO") || "FFFFFF").replace("#", "");
    if (s.cien) {
      naglowki["pr-ai-shadows-model-version"] = "2026-04-15";
      p["shadow.mode"] = "ai.auto-with-overrides";
      Object.keys(s.cien).forEach(function (k) { p[k] = s.cien[k]; });
    } else if (s.staryCien) {
      p["shadow.mode"] = s.staryCien;
    }
  }
  if (String(wlasciwosc_("PHOTOROOM_SWIATLO") || "") === "zachowaj_kolory") p["lighting.mode"] = "ai.preserve-hue-and-saturation";
  return { naglowki: naglowki, format: format, p: p };
}

/** Obróbka zdjęcia w Photoroom. analiza = wynik analizaZdjecia_ albo null. Zwraca { blob, rozszerzenie, styl }. */
function packshot_(blob, kategoria, wymuszonyStyl, analiza) {
  var styl = stylDlaProduktu_(kategoria, wymuszonyStyl);
  var z = parametryPhotoroom_(styl, kategoria, analiza);
  z.p.imageFile = blob;
  return { blob: wyslijDoPhotoroom_(z, styl), rozszerzenie: z.format === "png" ? ".png" : ".jpg", styl: styl };
}

/** Zbliżenie na element (smart crop z oryginału – nic nie jest generowane ani przerysowane). */
function zblizenie_(blob, focus) {
  var z = { naglowki: { "x-api-key": wlasciwosc_("PHOTOROOM_KEY") }, format: "jpeg", p: {
    removeBackground: "false", outputSize: wlasciwosc_("PHOTOROOM_ROZMIAR") || "2000x2000", padding: "8%",
    "segmentation.prompt": focus, "export.format": "jpeg", imageFile: blob,
  } };
  return wyslijDoPhotoroom_(z, "zbliżenie");
}

function wyslijDoPhotoroom_(z, styl) {
  var r = UrlFetchApp.fetch("https://image-api.photoroom.com/v2/edit", {
    method: "post", muteHttpExceptions: true, headers: z.naglowki, payload: z.p,
  });
  var kod = r.getResponseCode();
  if (kod === 402) throw new Error("Photoroom 402: brak zdjęć w puli API albo plan nie obejmuje /v2/edit (potrzebny plan API Plus). " + r.getContentText().slice(0, 150));
  if (kod === 401 || kod === 403) throw new Error("Photoroom " + kod + ": zły klucz albo klucz bez dostępu do Image Editing API. " + r.getContentText().slice(0, 150));
  if (kod !== 200) throw new Error("Photoroom " + kod + " (styl " + styl + "): " + r.getContentText().slice(0, 200));
  return r.getBlob();
}

/**
 * Claude ogląda zdjęcie przed Photoroom: czy produkt trzyma dłoń (wtedy wycinamy sam produkt),
 * co jeszcze nie jest produktem i – według wskazówki z rejestracji – na jakiej cesze zrobić zbliżenie.
 * Zwraca { keep, remove, hand, covered, focus } albo null (brak klucza, analiza wyłączona, za duże zdjęcie).
 */
function analizaZdjecia_(blob, p, wskazowka) {
  var ka = wlasciwosc_("ANTHROPIC_KEY");
  if (!ka || String(wlasciwosc_("PHOTOROOM_ANALIZA")).toLowerCase() === "nie") return null;
  var bajty = blob.getBytes();
  if (bajty.length > 4.5 * 1024 * 1024) return null; // limit API; aplikacja i tak zmniejsza zdjęcia
  var typ = blob.getContentType();
  if (["image/jpeg", "image/png", "image/webp", "image/gif"].indexOf(typ) < 0) typ = "image/jpeg";
  var polecenie = "You prepare a photo for an e-commerce packshot. The product is a handmade item from South America" +
    (p.name ? ": " + p.name : "") + (p.category ? " (category: " + p.category + ")" : "") + ".\n" +
    (wskazowka ? "Hint from the shop owner (Polish): \"" + wskazowka + "\"\n" : "") +
    "Look at the photo and return ONLY JSON:\n" +
    "{\"keep\": short English singular noun phrase naming ONLY the product to keep (e.g. \"beaded bracelet\"); several pieces of one product comma separated (\"earring, earring hook\"),\n" +
    " \"remove\": comma separated singular English nouns of visible things that are NOT the product and touch or overlap it (e.g. \"hand, finger, arm, sleeve, box\"), empty string if none,\n" +
    " \"hand\": true if a human hand or fingers hold or touch the product,\n" +
    " \"covered\": true if fingers or other objects hide part of the product,\n" +
    " \"focus\": only if the owner's hint asks to show a feature: short English singular noun phrase of that exact visible element (e.g. \"beaded hummingbird pendant\"), otherwise empty string}";
  try {
    var r = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
      method: "post", contentType: "application/json", muteHttpExceptions: true,
      headers: { "x-api-key": ka, "anthropic-version": "2023-06-01" },
      payload: JSON.stringify({
        model: wlasciwosc_("MODEL_TEKST") || "claude-sonnet-5-5", max_tokens: 300,
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: typ, data: Utilities.base64Encode(bajty) } },
          { type: "text", text: polecenie },
        ] }],
      }),
    });
    if (r.getResponseCode() !== 200) return null;
    var o = parsujJson_(JSON.parse(r.getContentText()).content.map(function (c) { return c.text || ""; }).join(""));
    return { keep: String(o.keep || ""), remove: String(o.remove || ""), hand: !!o.hand, covered: !!o.covered, focus: String(o.focus || "") };
  } catch (e) {
    return null; // analiza tylko pomaga – bez niej robimy zwykły packshot
  }
}

/** Packshot (+ zbliżenie, gdy wskazówka wskazuje cechę). zapisz = od razu zapisz w arkuszu. */
function zrobZdjeciaProduktu_(p, zrodlo, styl, zapisz) {
  var blob = DriveApp.getFileById(zrodlo).getBlob();
  var analiza = analizaZdjecia_(blob, p, p.photoPrompt);
  var wynik = packshot_(blob, p.category, styl, analiza);
  var folder = zapisz || !p.driveFolderId ? folderDlaProduktu_(p) : DriveApp.getFolderById(p.driveFolderId);
  var plik = folder.createFile(wynik.blob.setName(p.productId + "_PACKSHOT" +
    (p.packshotId ? "_" + Utilities.formatDate(new Date(), "Europe/Warsaw", "HHmmss") : "") + wynik.rozszerzenie));
  try { plik.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* */ }
  var detalId = "";
  if (analiza && analiza.focus) {
    try { detalId = zapiszDetal_(p, zblizenie_(blob, analiza.focus), folder, zapisz).getId(); } catch (e) { /* zbliżenie nie blokuje packshotu */ }
  }
  if (zapisz) zmien_("PRODUKTY", p.id, { packshotId: plik.getId(), driveFolderId: folder.getId(), updatedAt: new Date().toISOString() });
  return {
    packshotId: plik.getId(), detailId: detalId, styl: wynik.styl, analiza: analiza,
    ostrzezenie: analiza && analiza.covered ? "palce albo coś innego zasłania część produktu – ten fragment może być niepełny; lepiej trzymać produkt za brzeg lub zapięcie" : "",
  };
}

/** Zapisuje zbliżenie jako <Symbol>_DETAL_nn.jpg; aktualizuj = dopisz do detailPhotos w arkuszu. */
function zapiszDetal_(p, blob, folder, aktualizuj) {
  upewnijKolumne_("PRODUKTY", "detailPhotos");
  folder = folder || folderDlaProduktu_(p);
  var lista = p.detailPhotos || [];
  var plik = folder.createFile(blob.setName(p.productId + "_DETAL_" + ("0" + (lista.length + 1)).slice(-2) + ".jpg"));
  try { plik.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* */ }
  if (aktualizuj !== false) zmien_("PRODUKTY", p.id, { detailPhotos: lista.concat([plik.getId()]), updatedAt: new Date().toISOString() });
  return plik;
}

/** Dopisuje brakującą kolumnę w karcie (żeby nowe pola działały bez ponownego `instaluj`). */

// Pola produktu, które można zlecić do uzupełnienia (oprócz atrybutów: "attr:<nazwa>")
var POLA_UZUPELNIEN = {
  name: { nazwa: "Nazwa" }, origin: { nazwa: "Pochodzenie" }, material: { nazwa: "Materiał" },
  productDimensions: { nazwa: "Wymiary produktu" }, dimensions: { nazwa: "Wymiary do wysyłki (dł. x szer. x wys. cm)" },
  weight: { nazwa: "Waga (kg)", liczba: true }, purchaseCost: { nazwa: "Koszt zakupu (zł)", liczba: true },
  suggestedPrice: { nazwa: "Cena (zł)", liczba: true }, descriptionRaw: { nazwa: "Opis / uwagi", dlugie: true },
  usp: { nazwa: "Wyróżniki", dlugie: true }, location: { nazwa: "Lokalizacja" }, packageNo: { nazwa: "Nr opakowania" },
};

function wartoscPola_(p, pole) {
  if (!p) return "";
  if (/^attr:/.test(pole)) return String(((p.attributes || {})[pole.slice(5)]) || "");
  var v = p[pole];
  return v === undefined || v === null ? "" : String(v);
}

function kartaUzupelnien_() {
  ["UZUPELNIENIA", "UZUPELNIENIA_ODP"].forEach(function (n) {
    if (arkusz_().getSheetByName(n)) return;
    var sh = arkusz_().insertSheet(n);
    sh.getRange(1, 1, 1, KARTY[n].length).setValues([KARTY[n]]).setFontWeight("bold");
    sh.setFrozenRows(1);
  });
}

function uzupelnienieZKodu_(kod) {
  kod = String(kod || "").trim();
  if (!/^u[0-9a-f]{32}$/.test(kod)) throw new Error("Nieprawidłowy link");
  kartaUzupelnien_();
  var z = czytaj_("UZUPELNIENIA").filter(function (x) { return x.kod === kod; })[0];
  if (!z) throw new Error("Link nie istnieje");
  if (z.status !== "otwarte") throw new Error("Ten link jest już zamknięty");
  if (z.wazneDo && new Date(z.wazneDo) < new Date()) throw new Error("Ten link wygasł");
  return z;
}

function upewnijKolumne_(nazwa, kol) {
  var sh = karta_(nazwa);
  var nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  if (nag.indexOf(kol) < 0) sh.getRange(1, sh.getLastColumn() + 1).setValue(kol).setFontWeight("bold");
}


// ═══════════════════════════════════════════════════════════════════════════
// Pomocnicze
// ═══════════════════════════════════════════════════════════════════════════
function num_(v) {
  if (v === undefined || v === null || v === "") return "";
  var n = parseFloat(String(v).replace(",", "."));
  return isNaN(n) ? "" : Math.round(n * 100) / 100;
}

function marza_(koszt, cena) {
  koszt = parseFloat(koszt); cena = parseFloat(cena);
  if (!(koszt > 0) || !(cena > 0)) return "";
  return Math.round(((cena - koszt) / koszt) * 10000) / 100;
}

function brakujacePola_(p) {
  var b = [];
  if (!p.name) b.push("name");
  if (!p.category) b.push("category");
  if (!p.dimensions) b.push("dimensions");
  if (p.purchaseCost === "" || p.purchaseCost === null || p.purchaseCost === undefined) b.push("purchaseCost");
  if (p.suggestedPrice === "" || p.suggestedPrice === null || p.suggestedPrice === undefined) b.push("suggestedPrice");
  return b;
}

// ═══════════════════════════════════════════════════════════════════════════
// Instalacja (uruchom raz w edytorze)
// ═══════════════════════════════════════════════════════════════════════════
function instaluj() {
  var props = PropertiesService.getScriptProperties();
  var ss;
  if (props.getProperty("ARKUSZ_ID")) ss = SpreadsheetApp.openById(props.getProperty("ARKUSZ_ID"));
  else { ss = SpreadsheetApp.create("Manager Products"); props.setProperty("ARKUSZ_ID", ss.getId()); }

  Object.keys(KARTY).forEach(function (nazwa) {
    var sh = ss.getSheetByName(nazwa) || ss.insertSheet(nazwa);
    var kol = KARTY[nazwa];
    var obecne = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
    if (!obecne.length || obecne.join("") === "") {
      sh.getRange(1, 1, 1, kol.length).setValues([kol]).setFontWeight("bold");
      sh.setFrozenRows(1);
    } else {
      kol.forEach(function (k) { if (obecne.indexOf(k) < 0) sh.getRange(1, sh.getLastColumn() + 1).setValue(k).setFontWeight("bold"); });
    }
  });
  var pierwszy = ss.getSheetByName("Arkusz1") || ss.getSheetByName("Sheet1");
  if (pierwszy && ss.getSheets().length > 1) ss.deleteSheet(pierwszy);

  var ust = ss.getSheetByName("USTAWIENIA");
  if (ust.getLastRow() < 2) ust.getRange(2, 1, DOMYSLNE_USTAWIENIA.length, 3).setValues(DOMYSLNE_USTAWIENIA);
  var kat = ss.getSheetByName("KATEGORIE");
  if (kat.getLastRow() < 2) kat.getRange(2, 1, DOMYSLNE_KATEGORIE.length, 2).setValues(DOMYSLNE_KATEGORIE.map(function (k) { return [k, "TAK"]; }));

  zapewnijSlowniki_();

  if (!props.getProperty("FOLDER_ID")) {
    var f = DriveApp.createFolder("Manager Products – pliki");
    props.setProperty("FOLDER_ID", f.getId());
  }

  var users = JSON.parse(props.getProperty("UZYTKOWNICY") || "{}");
  if (!Object.keys(users).length) {
    var token = Utilities.getUuid();
    users[token] = { nazwa: "Darius", rola: "admin" };
    props.setProperty("UZYTKOWNICY", JSON.stringify(users));
    Logger.log("Token dla Dariusa (wklej w aplikacji → Ustawienia): " + token);
  }

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "przetworzKolejke") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("przetworzKolejke").timeBased().everyMinutes(1).create();

  Logger.log("Arkusz: " + ss.getUrl());
  Logger.log("Folder: " + DriveApp.getFolderById(props.getProperty("FOLDER_ID")).getUrl());
}

/** Dodaje użytkownika i wypisuje jego token. Zmień nazwę i rolę przed uruchomieniem. */
function dodajUzytkownika() {
  var nazwa = "Olek", rola = "uzytkownik";
  var props = PropertiesService.getScriptProperties();
  var users = JSON.parse(props.getProperty("UZYTKOWNICY") || "{}");
  var token = Utilities.getUuid();
  users[token] = { nazwa: nazwa, rola: rola };
  props.setProperty("UZYTKOWNICY", JSON.stringify(users));
  Logger.log("Token dla " + nazwa + ": " + token);
}

// ═══════════════════════════════════════════════════════════════════════════
// Zlecenia do aplikacji Magazyn (16.12.2026): przeniesienia INCO→OFI i paczki pod umowy
// MP NIE generuje .epp – dopisuje wiersze do karty PACZKI_ZLEC w arkuszu Magazynu.
// Magazyn (moduł „Faktury paczek”, 3.27) sprawdza, robi pliki, prowadzi checklistę i wpisuje Status.
// Do WordPressa produkt idzie, gdy Status = „W Subiekcie”.
// ═══════════════════════════════════════════════════════════════════════════
var PACZKI_ZLEC = "PACZKI_ZLEC";
var ZLEC_TEKSTOWE = { ID_zlecenia: 1, Data: 1, Kto: 1, Zrodlo: 1, Status: 1, Ruch: 1, ID_umowy: 1, Symbol_INCO: 1, Symbol_OFI: 1,
  Nazwa: 1, Kategoria: 1, EAN: 1, Grupa: 1, Uwagi_MP: 1, WP: 1 };
var GRUPY_SUBIEKTA = ["03_Bizuteria", "06_Odziez", "04_Wystroj wnetrz", "02_Akc. do Rape", "05_Instrumenty"];

/** Stary Symbol z Subiekta INCO wpisany przy przeniesieniu: „N123” (wielka litera) albo "" gdy pusty. */
function symbolPrzeniesienia_(t) {
  t = String(t || "").replace(/^'/, "").trim().toUpperCase();
  if (!t) return "";
  if (!/^N\d{1,6}$/.test(t)) throw new Error("Stary nr z INCO to N i cyfry, np. N449");
  return t;
}

/** Produkt w MP, który już ma ten stary Symbol INCO (jako Symbol albo w productData.inco). */
function produktZSymbolemInco_(sym, pomijajId) {
  return czytaj_("PRODUKTY").filter(function (p) {
    if (pomijajId && String(p.id) === String(pomijajId)) return false;
    return String(p.productId).toUpperCase() === sym || String(symbolInco_(p)).toUpperCase() === sym;
  })[0] || null;
}

function magazynArkusz_() {
  var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
  if (!id) throw new Error("Brak arkusza Magazyn (Ustawienia → Integracje)");
  return SpreadsheetApp.openById(id);
}

/** Karta Magazynu jako lista obiektów. Wiersz nagłówka = pierwszy z kolumną `klucz` (w pierwszych 10 wierszach). */
function kartaMagazynu_(ss, nazwa, klucz) {
  var sh = ss.getSheetByName(nazwa);
  if (!sh) return null;
  var w = sh.getDataRange().getValues();
  var r0 = -1;
  for (var r = 0; r < Math.min(w.length, 10) && r0 < 0; r++) {
    if (w[r].map(function (x) { return String(x).trim(); }).indexOf(klucz) >= 0) r0 = r;
  }
  if (r0 < 0) return { sh: sh, nag: [], wiersze: [], r0: 0 };
  var nag = w[r0].map(function (x) { return String(x).trim(); });
  var wiersze = [];
  for (var i = r0 + 1; i < w.length; i++) {
    if (w[i].join("") === "") continue;
    var o = { _row: i + 1 };
    nag.forEach(function (k, j) { if (k) o[k] = w[i][j] instanceof Date ? Utilities.formatDate(w[i][j], "Europe/Warsaw", "yyyy-MM-dd HH:mm") : w[i][j]; });
    wiersze.push(o);
  }
  return { sh: sh, nag: nag, wiersze: wiersze, r0: r0 };
}

function liczbaZ_(x) {
  if (typeof x === "number") return x;
  var t = String(x || "").replace(/\s| /g, "").replace(",", ".");
  var n = parseFloat(t);
  return isNaN(n) ? null : n;
}

/** Zlecenia z PACZKI_ZLEC wg Symbolu (OFI i INCO) – ostatnie zlecenie danego Symbolu. Pamięć 2 min. */
function zleceniaMagazynu_() {
  var c = CacheService.getScriptCache(), z = c.get("zleceniaMag");
  if (z) try { return JSON.parse(z); } catch (e) { /* od nowa */ }
  var m = {};
  try {
    var k = kartaMagazynu_(magazynArkusz_(), PACZKI_ZLEC, "ID_zlecenia");
    (k ? k.wiersze : []).forEach(function (r) {
      var o = { id: String(r.ID_zlecenia || ""), lp: liczbaZ_(r.Lp), st: String(r.Status || ""), ruch: String(r.Ruch || ""),
        q: liczbaZ_(r.Ilosc), done: r.Ilosc_wykonana === "" || r.Ilosc_wykonana === undefined ? null : liczbaZ_(r.Ilosc_wykonana),
        um: String(r.ID_umowy || ""), uw: String(r.Uwagi_Magazyn || ""), wp: String(r.WP || ""), at: String(r.Data || ""),
        pak: String(r.ID_partii || ""), inco: String(r.Symbol_INCO || ""), ofi: String(r.Symbol_OFI || "") };
      if (o.st === "Anulowane") return;
      [o.ofi, o.inco].forEach(function (s) { if (s) m[s] = o; }); // późniejszy wiersz nadpisuje wcześniejszy
    });
  } catch (e) { return m; }
  var json = JSON.stringify(m);
  if (json.length < 95000) c.put("zleceniaMag", json, 120);
  return m;
}

/** p.zlec – zlecenie produktu (Symbol albo stary Symbol INCO); p.zlecVar – zlecenia wariantów { SKU: zlecenie }. */
function dolaczZlecenia_(p, zl) {
  if (!zl) return;
  p.zlec = zl[String(p.productId)] || (symbolInco_(p) ? zl[symbolInco_(p)] : null) || null;
  var wv = {};
  (Array.isArray(p.variants) ? p.variants : []).forEach(function (v) { if (v && v.sku && zl[String(v.sku)]) wv[v.sku] = zl[String(v.sku)]; });
  if (Object.keys(wv).length) p.zlecVar = wv;
}

function teraz_Warszawa_() { return Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyy-MM-dd HH:mm"); }

/** Mapa kategoria MP (pierwszy poziom albo pełna ścieżka) → grupa Subiekta, z USTAWIENIA GRUPY_SUBIEKTA. */
function grupySubiekta_() {
  var o = {};
  czytaj_("USTAWIENIA").forEach(function (r) { if (r.klucz === "GRUPY_SUBIEKTA") try { o = JSON.parse(r.wartosc) || {}; } catch (e) { o = {}; } });
  return o;
}

function zapiszGrupySubiekta_(mapa) {
  var sh = karta_("USTAWIENIA"), w = sh.getDataRange().getValues(), json = JSON.stringify(mapa);
  for (var i = 1; i < w.length; i++) if (w[i][0] === "GRUPY_SUBIEKTA") { sh.getRange(i + 1, 2).setValue(json); return; }
  sh.appendRow(["GRUPY_SUBIEKTA", json, "Kategoria MP → grupa Subiekta dla nowych kartotek (zlecenia do Magazynu)"]);
}

function grupaDlaKategorii_(mapa, kat) {
  kat = String(kat || "");
  if (mapa[kat]) return mapa[kat];
  var cz = kat.split(">").map(function (x) { return x.trim(); });
  for (var n = cz.length - 1; n >= 1; n--) { var k = cz.slice(0, n).join(" > "); if (mapa[k]) return mapa[k]; }
  return "";
}

/** Po eksporcie CSV: data w kolumnie WP przy zleceniach „W Subiekcie” tych produktów. */
function paczkiOznaczWp_(produkty) {
  var sym = {};
  produkty.forEach(function (p) {
    if (p.productId) sym[String(p.productId)] = 1;
    (Array.isArray(p.variants) ? p.variants : []).forEach(function (v) { if (v && v.sku) sym[String(v.sku)] = 1; });
  });
  var k = kartaMagazynu_(magazynArkusz_(), PACZKI_ZLEC, "ID_zlecenia");
  if (!k || k.nag.indexOf("WP") < 0) return 0;
  var kWp = k.nag.indexOf("WP") + 1, n = 0, kiedy = teraz_Warszawa_();
  k.wiersze.forEach(function (r) {
    if (String(r.Status) !== "W Subiekcie" || String(r.WP || "") || !sym[String(r.Symbol_OFI || "")]) return;
    k.sh.getRange(r._row, kWp).setNumberFormat("@").setValue(kiedy); n++;
  });
  if (n) CacheService.getScriptCache().remove("zleceniaMag");
  return n;
}

Object.assign(AKCJE_TYLKO_ODCZYT, { "paczki.state": 1, "paczki.orders": 1 });

Object.assign(AKCJE, {
  /**
   * Do okna „Zlecenie do Magazynu”: czy karta PACZKI_ZLEC już jest (Magazyn 3.27), otwarte umowy z kwotą „zostało”,
   * kategorie z rozpisu, paczki starych produktów (PACZKI_MAPA – tylko dla d.symbols) i zapamiętane grupy Subiekta.
   */
  "paczki.state": function (d) {
    var ss = magazynArkusz_();
    var zl = kartaMagazynu_(ss, PACZKI_ZLEC, "ID_zlecenia");
    var um = kartaMagazynu_(ss, "PACZKI_UMOWY", "ID_umowy");
    var rz = kartaMagazynu_(ss, "PACZKI_ROZPIS", "ID_umowy");
    var umowy = (um ? um.wiersze : []).filter(function (r) { return String(r.ID_umowy).trim(); }).map(function (r) {
      return { id: String(r.ID_umowy).trim(), paczka: String(r.Paczka || ""), opis: String(r.Opis || ""), waluta: String(r.Waluta || "EUR"),
        kwota: liczbaZ_(r.Kwota_waluta), zostalo: liczbaZ_(r.Zostalo_waluta), zostaloPln: liczbaZ_(r.Zostalo_PLN),
        kurs: liczbaZ_(r.Kurs), status: String(r.Status || ""), odswiezono: String(r.Odswiezono || "") };
    });
    var rozpis = (rz ? rz.wiersze : []).filter(function (r) { return String(r.Kategoria).trim(); }).map(function (r) {
      return { umowa: String(r.ID_umowy).trim(), kategoria: String(r.Kategoria).trim(), szt: liczbaZ_(r.Szt), przyjetoSzt: liczbaZ_(r.Przyjeto_szt),
        eur: liczbaZ_(r.EUR), przyjetoEur: liczbaZ_(r.Przyjeto_EUR), wIncoSzt: liczbaZ_(r.W_INCO_szt) };
    });
    var mapa = {};
    var chce = {}; (d.symbols || []).forEach(function (s) { chce[String(s)] = 1; });
    if (Object.keys(chce).length) {
      var mp = kartaMagazynu_(ss, "PACZKI_MAPA", "Symbol");
      (mp ? mp.wiersze : []).forEach(function (r) {
        var s = String(r.Symbol).trim();
        if (chce[s]) mapa[s] = { umowa: String(r.ID_umowy || ""), paczka: String(r.Paczka || ""), kategoria: String(r.Kategoria || ""), cenaEur: liczbaZ_(r.Cena_EUR) };
      });
    }
    return { ready: !!(zl && zl.nag.indexOf("ID_zlecenia") >= 0), contracts: !!um, umowy: umowy, rozpis: rozpis, mapa: mapa,
      grupy: grupySubiekta_(), grupyLista: GRUPY_SUBIEKTA };
  },

  /** Wszystkie zlecenia MP z PACZKI_ZLEC (najnowsze pierwsze) – do ekranu „Zlecenia do Magazynu”. */
  "paczki.orders": function () {
    var k = kartaMagazynu_(magazynArkusz_(), PACZKI_ZLEC, "ID_zlecenia");
    if (!k) return { ready: false, rows: [] };
    var rows = k.wiersze.filter(function (r) { return String(r.Zrodlo || "") === "Manager Products"; }).map(function (r) {
      var o = {}; k.nag.forEach(function (n) { if (n) o[n] = r[n] === undefined ? "" : String(r[n]); }); return o;
    });
    rows.reverse();
    return { ready: true, rows: rows };
  },

  /**
   * Zapis zlecenia. d.items = [{ id (produkt MP), sku? (wariant), ruch, umowa, qty, kategoria, grupa, cenaEur?, cenaPln?, uwagi? }].
   * Dane kartoteki (Symbol, nazwa, EAN, waga, cena sprzedaży) bierzemy z MP, nie z przeglądarki. d.saveGroups = { kategoria: grupa }.
   */
  "paczki.submit": function (d, u) {
    var items = d.items || [];
    if (!items.length) throw new Error("Brak pozycji w zleceniu");
    var ss = magazynArkusz_();
    var produkty = {};
    czytaj_("PRODUKTY").forEach(function (p) { produkty[String(p.id)] = p; });
    var stan = AKCJE["paczki.state"]({});
    if (!stan.ready) throw new Error("W Magazynie nie ma jeszcze karty PACZKI_ZLEC (Magazyn 3.27). Zlecenie nie zostało zapisane.");
    var otwarte = {}; stan.umowy.forEach(function (x) { if (/^otwarta$/i.test(x.status)) otwarte[x.id] = x; });
    var kat = {}; stan.rozpis.forEach(function (x) { kat[x.umowa + "|" + x.kategoria] = 1; });
    var ostrzezenia = [];
    var wiersze = items.map(function (it, i) {
      var p = produkty[String(it.id)];
      var nr = "Pozycja " + (i + 1) + ": ";
      if (!p) throw new Error(nr + "produkt nie istnieje");
      var v = null;
      if (it.sku) {
        v = (Array.isArray(p.variants) ? p.variants : []).filter(function (x) { return String(x.sku) === String(it.sku); })[0];
        if (!v) throw new Error(nr + "wariant " + it.sku + " nie istnieje");
      } else if (rodzicBezKodow_(p)) throw new Error(nr + (p.name || "") + " ma warianty – zleca się warianty (każdy ma własny Symbol)");
      var symbol = String(v ? v.sku : p.productId).replace(/^'/, "").trim();
      var ruch = String(it.ruch || "");
      if (["PZ_OFI", "PW_INCO", "INCO_OFI"].indexOf(ruch) < 0) throw new Error(nr + "nieznany ruch " + ruch);
      var qty = parseInt(it.qty, 10);
      if (!(qty >= 1)) throw new Error(nr + "ilość to liczba całkowita od 1");
      var sInco = "", sOfi = "";
      var stary = symbolInco_(p);
      if (ruch === "PW_INCO") sInco = symbol;
      if (ruch === "PZ_OFI") sOfi = symbol;
      if (ruch === "INCO_OFI") { sOfi = symbol; sInco = v ? symbol : (stary || symbol); }
      if (sOfi && /^N/i.test(sOfi)) throw new Error(nr + "Symbol " + sOfi + " z N zostaje tylko w INCO – nadaj produktowi nowy Symbol");
      if (sOfi && !/^\d{1,5}$/.test(sOfi)) throw new Error(nr + "Symbol OFI „" + sOfi + "” musi być liczbą");
      var umowa = String(it.umowa || "").trim();
      if (ruch === "PZ_OFI" && !umowa) throw new Error(nr + "wybierz umowę (paczkę)");
      if (umowa && !otwarte[umowa]) throw new Error(nr + "umowa " + umowa + " nie jest otwarta w Magazynie");
      var kategoria = String(it.kategoria || "").trim();
      if (kategoria && umowa && !kat[umowa + "|" + kategoria]) throw new Error(nr + "kategorii „" + kategoria + "” nie ma w rozpisie umowy " + umowa);
      var nazwa = String(p.name || "");
      if (v) nazwa += " " + Object.keys(v.values || {}).map(function (k) { return v.values[k]; }).join(" ");
      nazwa = nazwa.replace(/\s+/g, " ").trim();
      if (!nazwa) throw new Error(nr + "produkt bez nazwy");
      var cenaEur = liczbaZ_(it.cenaEur);
      if (cenaEur === null && String(p.purchaseCurrency).toUpperCase() === "EUR") cenaEur = liczbaZ_(p.purchaseCost);
      var cenaPln = null;
      if (ruch === "PW_INCO" && !umowa) {
        cenaPln = liczbaZ_(it.cenaPln);
        if (cenaPln === null && String(p.purchaseCurrency || "PLN").toUpperCase() === "PLN") cenaPln = liczbaZ_(p.purchaseCost);
        if (!(cenaPln > 0)) throw new Error(nr + nazwa + ": PW do INCO bez umowy potrzebuje kosztu zakupu w zł");
      }
      var waga = v && v.weight ? liczbaZ_(v.weight) : liczbaZ_(p.weight);
      var cenaBrutto = v && liczbaZ_(v.price) ? liczbaZ_(v.price) : liczbaZ_(p.suggestedPrice);
      var grupa = String(it.grupa || "").trim();
      if (sOfi || ruch === "PW_INCO") {
        if (!grupa) throw new Error(nr + nazwa + ": wybierz grupę Subiekta");
        if (!cenaBrutto) ostrzezenia.push(nazwa + ": brak ceny sprzedaży");
      }
      return { ID_zlecenia: "", Lp: i + 1, Data: "", Kto: u.nazwa, Zrodlo: "Manager Products", Status: "Nowe", Ruch: ruch,
        ID_umowy: umowa, Symbol_INCO: sInco, Symbol_OFI: sOfi, Nazwa: nazwa.slice(0, 50), Ilosc: qty, Kategoria: kategoria,
        Cena_EUR: cenaEur === null ? "" : cenaEur, Cena_PLN: cenaPln === null ? "" : cenaPln, Waga_kg: waga || "",
        EAN: String(v ? (v.ean || "") : (p.ean || "")).replace(/^'/, ""), Grupa: grupa, Cena_sprzedazy_brutto: cenaBrutto || "",
        VAT: 23, Uwagi_MP: String(it.uwagi || "").slice(0, 300) };
    });
    return zablokuj_(function () {
      var k = kartaMagazynu_(ss, PACZKI_ZLEC, "ID_zlecenia");
      // Bez podwójnych zleceń: ten sam Symbol w otwartym zleceniu (Nowe / W partii)
      var aktywne = {};
      k.wiersze.forEach(function (r) {
        var st = String(r.Status || "");
        if (st === "Nowe" || st === "W partii") [r.Symbol_OFI, r.Symbol_INCO].forEach(function (s) { if (String(s || "")) aktywne[String(s) + "|" + r.Ruch] = String(r.ID_zlecenia); });
      });
      wiersze.forEach(function (w) {
        var s = w.Symbol_OFI || w.Symbol_INCO;
        if (aktywne[s + "|" + w.Ruch]) throw new Error("Symbol " + s + " jest już w otwartym zleceniu " + aktywne[s + "|" + w.Ruch]);
      });
      var dzien = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyyMMdd"), pref = "MPZ-" + dzien + "-", max = 0;
      k.wiersze.forEach(function (r) { var t = String(r.ID_zlecenia || ""); if (t.indexOf(pref) === 0) max = Math.max(max, parseInt(t.slice(pref.length), 10) || 0); });
      var idZ = pref + ("000" + (max + 1)).slice(-4), kiedy = teraz_Warszawa_();
      var nag = k.nag, sh = k.sh, start = Math.max(sh.getLastRow(), k.r0 + 1) + 1;
      var dane = wiersze.map(function (w) {
        w.ID_zlecenia = idZ; w.Data = kiedy;
        return nag.map(function (n) { return w[n] === undefined ? "" : w[n]; });
      });
      // Kolumny tekstowe jako tekst (symbole, EAN, daty) – bez apostrofu i bez zamiany na liczbę lub datę
      nag.forEach(function (n, j) { if (ZLEC_TEKSTOWE[n]) sh.getRange(start, j + 1, dane.length, 1).setNumberFormat("@"); });
      dane.forEach(function (row) { nag.forEach(function (n, j) { if (ZLEC_TEKSTOWE[n] && row[j] !== "") row[j] = String(row[j]); }); });
      sh.getRange(start, 1, dane.length, nag.length).setValues(dane);
      if (d.saveGroups && typeof d.saveGroups === "object") {
        var g = grupySubiekta_();
        Object.keys(d.saveGroups).forEach(function (kk) { if (GRUPY_SUBIEKTA.indexOf(d.saveGroups[kk]) >= 0) g[kk] = d.saveGroups[kk]; });
        zapiszGrupySubiekta_(g);
      }
      CacheService.getScriptCache().remove("zleceniaMag");
      loguj_(u, "zlecenie do Magazynu", PACZKI_ZLEC, idZ, wiersze.length + " poz.: " + wiersze.map(function (w) { return w.Ruch + " " + (w.Symbol_OFI || w.Symbol_INCO) + "×" + w.Ilosc; }).join(", ").slice(0, 400));
      return { id: idZ, rows: wiersze.length, warnings: ostrzezenia };
    });
  },

  /** Anulowanie pozycji zlecenia (d.id = ID_zlecenia, d.lp opcjonalnie) – tylko w statusie „Nowe”. */
  "paczki.cancel": function (d, u) {
    if (!d.id) throw new Error("Brak ID zlecenia");
    return zablokuj_(function () {
      var k = kartaMagazynu_(magazynArkusz_(), PACZKI_ZLEC, "ID_zlecenia");
      if (!k) throw new Error("Brak karty PACZKI_ZLEC");
      var kSt = k.nag.indexOf("Status") + 1, n = 0, pominiete = 0;
      k.wiersze.forEach(function (r) {
        if (String(r.ID_zlecenia) !== String(d.id) || String(r.Zrodlo) !== "Manager Products") return;
        if (d.lp && String(liczbaZ_(r.Lp)) !== String(d.lp)) return;
        if (String(r.Status) !== "Nowe") { pominiete++; return; }
        k.sh.getRange(r._row, kSt).setValue("Anulowane"); n++;
      });
      CacheService.getScriptCache().remove("zleceniaMag");
      loguj_(u, "anulowano zlecenie do Magazynu", PACZKI_ZLEC, d.id, n + " poz." + (d.lp ? " (Lp " + d.lp + ")" : ""));
      return { cancelled: n, skipped: pominiete };
    });
  },
});


// ─── Kurs NBP do kosztu zakupu w walucie (zgłoszenie 36, 18.12.2026) ───
/**
 * Kurs średni NBP (tabela A) z ostatniego dnia roboczego przed datą.
 * Zwraca { rate, table, date }. Pamięć 6 h.
 */
function kursNbp_(waluta, data) {
  waluta = String(waluta || "EUR").toUpperCase();
  if (!/^[A-Z]{3}$/.test(waluta)) throw new Error("Zła waluta");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || ""))) throw new Error("Podaj datę RRRR-MM-DD");
  var klucz = "nbp_" + waluta + "_" + data, c = CacheService.getScriptCache(), z = c.get(klucz);
  if (z) return JSON.parse(z);
  var dzien = new Date(data + "T12:00:00Z");
  var do_ = Utilities.formatDate(new Date(dzien.getTime() - 864e5), "UTC", "yyyy-MM-dd");
  var od = Utilities.formatDate(new Date(dzien.getTime() - 14 * 864e5), "UTC", "yyyy-MM-dd");
  var r = UrlFetchApp.fetch("https://api.nbp.pl/api/exchangerates/rates/A/" + waluta + "/" + od + "/" + do_ + "/?format=json", { muteHttpExceptions: true });
  // COP, PEN i inne spoza tabeli A są w tabeli B (wychodzi w środy) – ostatnia tabela przed datą
  if (r.getResponseCode() === 404) r = UrlFetchApp.fetch("https://api.nbp.pl/api/exchangerates/rates/B/" + waluta + "/" + od + "/" + do_ + "/?format=json", { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error("NBP nie podało kursu " + waluta + " przed " + data + " (" + r.getResponseCode() + ")");
  var rates = JSON.parse(r.getContentText()).rates || [];
  var ost = rates[rates.length - 1];
  if (!ost) throw new Error("Brak kursu NBP przed " + data);
  var wynik = { rate: ost.mid, table: ost.no, date: ost.effectiveDate, currency: waluta };
  c.put(klucz, JSON.stringify(wynik), 21600);
  return wynik;
}

/** Umowy zakupu z Magazynu (PACZKI_UMOWY) z kursem – do przeliczenia kosztu w walucie. Puste, gdy Magazyn niedostępny. */
function umowyZKursem_() {
  try {
    var um = kartaMagazynu_(magazynArkusz_(), "PACZKI_UMOWY", "ID_umowy");
    return (um ? um.wiersze : []).filter(function (r) { return String(r.ID_umowy).trim(); }).map(function (r) {
      return { id: String(r.ID_umowy).trim(), paczka: String(r.Paczka || ""), opis: String(r.Opis || ""), waluta: String(r.Waluta || "EUR"),
        date: String(r.Data_zakupu || "").slice(0, 10), rate: liczbaZ_(r.Kurs), table: String(r.Tabela_NBP || ""), rateDate: String(r.Data_kursu || "").slice(0, 10) };
    });
  } catch (e) { return []; }
}


// ─── Produkty WP ↔ aplikacja po ID, przyciskiem przez API sklepu (zgł. 36, decyzja Dariusza 18.12.2026) ───
// Pobierz z WP: nazwa, opisy, ceny, kategorie i tagi, waga/wymiary, atrybuty, STANY (OmniSync: Subiekt → WP, więc stany
// w WP są aktualne). Wyślij do WP: to samo BEZ stanów i statusu publikacji; SKU z aplikacji zastępuje stare SKU w WP.
// Zawsze najpierw podgląd (preview), potem zapis. Klucz WOO_KEY/WOO_SECRET – do wysyłki z uprawnieniem Odczyt/Zapis.
var WOO_GRUPY_POBIERZ = ["nazwa", "opisy", "ceny", "kategorie", "wysylka", "atrybuty", "stany"];
var WOO_GRUPY_WYSLIJ = ["nazwa", "opisy", "ceny", "kategorie", "wysylka", "atrybuty", "sku"];

function wooIdProduktu_(p) {
  if (p.wooId) return String(p.wooId);
  var s = String(p.productId || "");
  if (!s || czyZnacznikRodzica_(s)) return "";
  var l = wooZadanie_("get", "/products?sku=" + encodeURIComponent(s) + "&_fields=id");
  return l && l[0] ? String(l[0].id) : "";
}

function wymiaryWoo_(t) {
  var m = String(t || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
  return m ? { length: m[1].replace(",", "."), width: m[2].replace(",", "."), height: m[3].replace(",", ".") } : null;
}

function porownaj_(lista, pole, stare, nowe) {
  var a = stare === undefined || stare === null ? "" : String(stare), b = nowe === undefined || nowe === null ? "" : String(nowe);
  if (a !== b) lista.push({ field: pole, from: a.length > 160 ? a.slice(0, 160) + "…" : a, to: b.length > 160 ? b.slice(0, 160) + "…" : b });
}

/** Zmiany w produkcie aplikacji na podstawie produktu (i wariantów) z WP. */
function zmianyZWoo_(p, w, wary, grupy, kat) {
  var zm = {}, diff = [];
  var g = {}; grupy.forEach(function (x) { g[x] = 1; });
  var pd = Object.assign({}, p.productData || {});
  var pdZm = false;
  if (g.nazwa) { var n = wooTekst_(w.name); if (n && n !== p.name) { zm.name = n; } porownaj_(diff, "Nazwa", p.name, n); }
  if (g.opisy) {
    if (String(w.description || "") !== String(p.descriptionShop || "")) zm.descriptionShop = String(w.description || "");
    if (String(w.short_description || "") !== String(p.descriptionShort || "")) zm.descriptionShort = String(w.short_description || "");
    porownaj_(diff, "Opis", p.descriptionShop, w.description || ""); porownaj_(diff, "Krótki opis", p.descriptionShort, w.short_description || "");
  }
  if (g.ceny && w.type !== "variable") {
    var cena = num_(w.regular_price || w.price);
    if (cena !== "" && String(cena) !== String(p.suggestedPrice)) zm.suggestedPrice = cena;
    porownaj_(diff, "Cena", p.suggestedPrice, cena);
    var sp = String(w.sale_price || ""), od = String(w.date_on_sale_from || "").slice(0, 10), doo = String(w.date_on_sale_to || "").slice(0, 10);
    if (sp !== String(pd.salePrice || "") || od !== String(pd.saleFrom || "") || doo !== String(pd.saleTo || "")) {
      porownaj_(diff, "Promocja", [pd.salePrice, pd.saleFrom, pd.saleTo].filter(String).join(" "), [sp, od, doo].filter(String).join(" "));
      pd.salePrice = sp; pd.saleFrom = od; pd.saleTo = doo; pdZm = true;
    }
  }
  if (g.kategorie) {
    var sciezki = (w.categories || []).map(function (c) { return kat[c.id] || ""; }).filter(String).sort(function (a, b) { return b.split(" > ").length - a.split(" > ").length; });
    if (sciezki[0] && sciezki[0] !== p.category) zm.category = sciezki[0];
    porownaj_(diff, "Kategoria", p.category, sciezki[0] || p.category);
    var tagi = (w.tags || []).map(function (t) { return wooTekst_(t.name); }).join(", ");
    if (tagi !== String(p.tags || "")) zm.tags = tagi;
    porownaj_(diff, "Tagi", p.tags, tagi);
  }
  if (g.wysylka) {
    if (String(w.weight || "") !== String(p.weight || "")) zm.weight = String(w.weight || "");
    porownaj_(diff, "Waga", p.weight, w.weight || "");
    var d = w.dimensions || {};
    var wy = d.length && d.width && d.height ? d.length + " x " + d.width + " x " + d.height : "";
    if (wy && wy !== String(p.dimensions || "")) zm.dimensions = wy;
    porownaj_(diff, "Wymiary do wysyłki", p.dimensions, wy || p.dimensions);
  }
  if (g.atrybuty) {
    var at = Object.assign({}, p.attributes || {}), atZm = false;
    (w.attributes || []).forEach(function (a) {
      if (a.variation) return; // atrybuty wariantów zostają w wariantach aplikacji
      var v = (a.options || []).map(wooTekst_).join(", "), k = wooTekst_(a.name);
      if (k && v && at[k] !== v) { porownaj_(diff, "Atrybut " + k, at[k], v); at[k] = v; atZm = true; }
    });
    if (atZm) zm.attributes = at;
  }
  // Warianty: ceny i stany po ID wariantu z WP
  if ((g.stany || g.ceny || g.wysylka) && w.type === "variable" && Array.isArray(p.variants) && p.variants.length) {
    var poId = {}; (wary || []).forEach(function (x) { poId[String(x.id)] = x; });
    var war = JSON.parse(JSON.stringify(p.variants)), warZm = false;
    war.forEach(function (v) {
      var x = v.wooId && poId[String(v.wooId)];
      if (!x) return;
      var nazwa = "Wariant " + (v.sku || Object.keys(v.values || {}).map(function (k) { return v.values[k]; }).join(" "));
      if (g.stany && x.manage_stock && x.stock_quantity !== null && Number(x.stock_quantity) !== Number(v.qty)) {
        porownaj_(diff, nazwa + " – stan", v.qty, x.stock_quantity); v.qty = Math.max(0, Number(x.stock_quantity)); warZm = true;
      }
      var pr = num_(x.regular_price);
      // Pusta cena wariantu w aplikacji = cena produktu; nie wpisujemy jej, gdy WP ma tę samą
      if (pr !== "" && !v.price && String(pr) === String(p.suggestedPrice)) pr = "";
      if (g.ceny && pr !== "" && String(pr) !== String(v.price || "")) { porownaj_(diff, nazwa + " – cena", v.price, pr); v.price = pr; warZm = true; }
      if (g.wysylka && x.weight && String(x.weight) !== String(v.weight || "")) { porownaj_(diff, nazwa + " – waga", v.weight, x.weight); v.weight = String(x.weight); warZm = true; }
    });
    if (warZm) { zm.variants = war; zm.quantity = war.reduce(function (a, v) { return a + (Number(v.qty) || 0); }, 0); }
  } else if (g.stany && w.manage_stock && w.stock_quantity !== null && Number(w.stock_quantity) !== Number(p.quantity)) {
    porownaj_(diff, "Stan", p.quantity, w.stock_quantity);
    zm.quantity = Math.max(0, Number(w.stock_quantity));
  }
  if (pdZm) zm.productData = pd;
  return { zm: zm, diff: diff };
}

/** Treść PUT do WP z produktu aplikacji (bez stanów i statusu). */
function trescDoWoo_(p, grupy, katMapa, w, wary) {
  var g = {}; grupy.forEach(function (x) { g[x] = 1; });
  var b = {}, diff = [], ostrz = [];
  var pd = p.productData || {};
  var variable = rodzicZWariantami_(p);
  if (g.nazwa && p.name) { b.name = p.name; porownaj_(diff, "Nazwa", wooTekst_(w.name), p.name); }
  if (g.opisy) {
    if (p.descriptionShop) { b.description = p.descriptionShop; porownaj_(diff, "Opis", w.description, p.descriptionShop); }
    if (p.descriptionShort) { b.short_description = p.descriptionShort; porownaj_(diff, "Krótki opis", w.short_description, p.descriptionShort); }
  }
  if (g.ceny && !variable && p.suggestedPrice !== "" && p.suggestedPrice !== undefined) {
    b.regular_price = String(p.suggestedPrice); porownaj_(diff, "Cena", w.regular_price, b.regular_price);
    b.sale_price = String(pd.salePrice || ""); porownaj_(diff, "Promocja", w.sale_price, b.sale_price);
    b.date_on_sale_from = pd.salePrice && pd.saleFrom ? pd.saleFrom : null;
    b.date_on_sale_to = pd.salePrice && pd.saleTo ? pd.saleTo : null;
  }
  if (g.kategorie && p.category) {
    var cz = String(p.category).split(" > "), ids = [];
    for (var i = 1; i <= cz.length; i++) { var k = katMapa[cz.slice(0, i).join(" > ").toLowerCase()]; if (k) ids.push({ id: k.id }); }
    if (ids.length) { b.categories = ids; porownaj_(diff, "Kategorie", (w.categories || []).map(function (c) { return wooTekst_(c.name); }).join(", "), cz.join(", ")); }
    else ostrz.push("Kategorii „" + p.category + "” nie ma w sklepie – najpierw Ustawienia → Kategorie → „Wyślij do sklepu”");
  }
  if (g.kategorie && p.tags !== undefined) {
    // WooCommerce przypisuje tagi tylko po ID – brakujące tagi zakładamy przy wysyłce (tagiWoo_)
    b.tags = String(p.tags || "").split(",").map(function (t) { return t.trim(); }).filter(String).map(function (t) { return { name: t }; });
    porownaj_(diff, "Tagi", (w.tags || []).map(function (t) { return wooTekst_(t.name); }).join(", "), p.tags || "");
  }
  if (g.wysylka) {
    if (p.weight) { b.weight = String(p.weight).replace(",", "."); porownaj_(diff, "Waga", w.weight, b.weight); }
    var wy = wymiaryWoo_(p.dimensions);
    if (wy) { b.dimensions = wy; var wd = w.dimensions || {}; porownaj_(diff, "Wymiary", [wd.length, wd.width, wd.height].join(" x "), [wy.length, wy.width, wy.height].join(" x ")); }
  }
  if (g.atrybuty) {
    if (variable) ostrz.push("Atrybuty produktu z wariantami zmieniaj w WP albo przez CSV – przez API mogłyby rozłączyć warianty");
    else {
      var at = p.attributes || {}, wewn = {};
      slowniki_().forEach(function (s) { if (s.kind === "wewnetrzny" || s.kind === "slownik") wewn[s.name] = 1; });
      var glob = wooAtrybuty_();
      b.attributes = Object.keys(at).filter(function (k) { return at[k] && !wewn[k]; }).map(function (k, i) {
        var o = { name: k, options: String(at[k]).split(",").map(function (x) { return x.trim(); }).filter(String), visible: true, position: i };
        var gl = glob[k.toLowerCase()]; if (gl) { o.id = gl.id; delete o.name; }
        return o;
      });
      porownaj_(diff, "Atrybuty", (w.attributes || []).map(function (a) { return wooTekst_(a.name) + ": " + (a.options || []).join(", "); }).join("; "),
        Object.keys(at).filter(function (k) { return at[k] && !wewn[k]; }).map(function (k) { return k + ": " + at[k]; }).join("; "));
    }
  }
  if (g.sku && !rodzicBezKodow_(p) && p.productId && !czyZnacznikRodzica_(p.productId)) { b.sku = String(p.productId); porownaj_(diff, "SKU", w.sku, b.sku); }
  // Warianty: SKU, cena, waga, wymiary – po ID wariantu z WP
  var warianty = [];
  if (variable) {
    var obecne = {}; (wary || []).forEach(function (x) { obecne[String(x.id)] = x; });
    p.variants.forEach(function (v) {
      if (!v.wooId) return;
      var x = obecne[String(v.wooId)] || {};
      var nazwa = "Wariant " + (v.sku || Object.keys(v.values || {}).map(function (k) { return v.values[k]; }).join(" "));
      var u = { id: Number(v.wooId) };
      if (g.sku && v.sku && String(x.sku || "") !== String(v.sku)) { u.sku = String(v.sku); porownaj_(diff, nazwa + " – SKU", x.sku, v.sku); }
      var cena = v.price !== "" && v.price !== undefined && v.price !== null ? String(v.price) : (p.suggestedPrice ? String(p.suggestedPrice) : "");
      if (g.ceny && cena && String(num_(x.regular_price)) !== String(num_(cena))) { u.regular_price = cena; porownaj_(diff, nazwa + " – cena", x.regular_price, cena); }
      var waga = v.weight ? String(v.weight).replace(",", ".") : "";
      if (g.wysylka && waga && String(x.weight || "") !== waga) { u.weight = waga; porownaj_(diff, nazwa + " – waga", x.weight, waga); }
      if (Object.keys(u).length > 1) warianty.push(u);
    });
    var bez = p.variants.filter(function (v) { return !v.wooId; }).length;
    if (bez) ostrz.push(bez + " wariantów bez ID z WP – nie zostaną zmienione (najpierw import z WP albo CSV)");
  }
  return { body: b, variants: warianty, diff: diff, warnings: ostrz };
}

Object.assign(AKCJE, {
  /** d = { ids, groups, preview } – pobiera z WP po ID i (bez preview) zapisuje w aplikacji. */
  "woo.pullProducts": function (d, u) {
    wymagajAdmina_(u);
    var ids = (d.ids || []).map(Number).filter(Boolean);
    if (!ids.length) throw new Error("Zaznacz produkty");
    if (ids.length > 40) throw new Error("Naraz najwyżej 40 produktów");
    var grupy = (d.groups || []).filter(function (x) { return WOO_GRUPY_POBIERZ.indexOf(x) >= 0; });
    if (!grupy.length) throw new Error("Wybierz, co pobrać");
    var kat = {};
    if (grupy.indexOf("kategorie") >= 0) { var km = wooKategorie_(); Object.keys(km).forEach(function (k) { kat[km[k].id] = km[k].path; }); }
    var wynik = [], paczka = {}, teraz = new Date().toISOString();
    ids.forEach(function (id) {
      var p = znajdz_("PRODUKTY", id);
      if (!p) return;
      var r = { id: id, symbol: p.productId, name: p.name || "", diff: [], error: "" };
      try {
        var wid = wooIdProduktu_(p);
        if (!wid) throw new Error("brak w WP (nie ma ID z WP ani SKU w sklepie)");
        var w = wooZadanie_("get", "/products/" + wid);
        var wary = w.type === "variable" ? wooZadanie_("get", "/products/" + wid + "/variations?per_page=100") : [];
        var z = zmianyZWoo_(p, w, wary, grupy, kat);
        if (!p.wooId) z.zm.wooId = wid;
        r.diff = z.diff;
        if (Object.keys(z.zm).length) { z.zm.updatedAt = teraz; paczka[id] = z.zm; }
      } catch (e) { r.error = e.message; }
      wynik.push(r);
    });
    if (!d.preview && Object.keys(paczka).length) {
      ["variants", "productData", "descriptionShort"].forEach(function (k) { upewnijKolumne_("PRODUKTY", k); });
      zmienWiele_("PRODUKTY", paczka);
      loguj_(u, "pobrano z WP", "PRODUKTY", "", Object.keys(paczka).length + " produktów: " + grupy.join(", "));
    }
    return { items: wynik, changed: Object.keys(paczka).length, applied: !d.preview };
  },

  /** d = { ids, groups, preview } – wysyła do WP po ID (bez stanów i statusu). */
  "woo.pushProducts": function (d, u) {
    wymagajAdmina_(u);
    var ids = (d.ids || []).map(Number).filter(Boolean);
    if (!ids.length) throw new Error("Zaznacz produkty");
    if (ids.length > 40) throw new Error("Naraz najwyżej 40 produktów");
    var grupy = (d.groups || []).filter(function (x) { return WOO_GRUPY_WYSLIJ.indexOf(x) >= 0; });
    if (!grupy.length) throw new Error("Wybierz, co wysłać");
    var katMapa = grupy.indexOf("kategorie") >= 0 ? wooKategorie_() : {};
    var tagi = null; // mapa tagów sklepu – pobierana przy pierwszej wysyłce
    function tagiWoo_(nazwy, m) {
      if (!tagi) { tagi = {}; wooWszystkie_("/products/tags").forEach(function (t) { tagi[wooTekst_(t.name).toLowerCase()] = t.id; }); }
      return nazwy.map(function (n) {
        var k = n.toLowerCase();
        if (!tagi[k]) tagi[k] = wooZadanie_("post", "/products/tags", { name: n }).id;
        return { id: tagi[k] };
      });
    }
    var wynik = [], n = 0;
    ids.forEach(function (id) {
      var p = znajdz_("PRODUKTY", id);
      if (!p) return;
      var r = { id: id, symbol: p.productId, name: p.name || "", diff: [], warnings: [], error: "" };
      try {
        var wid = wooIdProduktu_(p);
        if (!wid) throw new Error("brak w WP (nie ma ID z WP ani SKU w sklepie) – nowy produkt dodaj przez CSV");
        var w = wooZadanie_("get", "/products/" + wid);
        var wary = rodzicZWariantami_(p) && w.type === "variable" ? wooZadanie_("get", "/products/" + wid + "/variations?per_page=100") : [];
        var t = trescDoWoo_(p, grupy, katMapa, w, wary);
        r.diff = t.diff; r.warnings = t.warnings;
        if (!d.preview) {
          if (t.body.tags) t.body.tags = tagiWoo_(t.body.tags.map(function (x) { return x.name; }), tagi);
          if (Object.keys(t.body).length) wooZadanie_("put", "/products/" + wid, t.body);
          if (t.variants.length) wooZadanie_("post", "/products/" + wid + "/variations/batch", { update: t.variants });
          if (!p.wooId) zmien_("PRODUKTY", id, { wooId: wid });
          n++;
        }
      } catch (e) { r.error = e.message; }
      wynik.push(r);
    });
    if (!d.preview) loguj_(u, "wysłano do WP", "PRODUKTY", "", n + " produktów: " + grupy.join(", "));
    return { items: wynik, sent: n, applied: !d.preview };
  },
});

/** Dopisuje do słownika atrybutu brakujące wartości (np. nowa wartość z linku do uzupełnień). Zwraca liczbę dopisanych. */
function dopiszWartosciSlownika_(nazwa, wartosc) {
  var s = slowniki_().filter(function (x) { return x.name === nazwa; })[0];
  if (!s || s.type === "liczba" || s.type === "tekst") return 0;
  var jest = {}; s.items.forEach(function (i) { jest[i.wartosc.toLowerCase()] = 1; });
  var nowe = (s.type === "wiele" ? String(wartosc).split(",") : [String(wartosc)]).map(function (x) { return x.trim(); })
    .filter(function (x) { return x && !jest[x.toLowerCase()]; });
  if (!nowe.length) return 0;
  var sh = karta_("SLOWNIKI"), nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  var wiersze = nowe.map(function (x) { return nag.map(function (k) { return k === "slownik" ? nazwa : k === "wartosc" ? x : k === "aktywna" ? "TAK" : ""; }); });
  sh.getRange(sh.getLastRow() + 1, 1, wiersze.length, nag.length).setNumberFormat("@").setValues(wiersze);
  DEFS_CACHE_ = null;
  return nowe.length;
}

/** Atrybut globalny (lista, wszystkie kategorie) – zakładany w ATRYBUTY, gdy go nie ma; zwraca nazwę z arkusza. Do sklepu: Słowniki → „Wyślij do sklepu”. */
function zapewnijAtrybutGlobalny_(nazwa) {
  nazwa = String(nazwa || "").trim();
  if (!nazwa) return "";
  zapewnijSlowniki_();
  var defs = czytaj_("ATRYBUTY");
  var ist = defs.filter(function (r) { return String(r.nazwa).toLowerCase() === nazwa.toLowerCase(); })[0];
  if (ist) return String(ist.nazwa);
  dopisz_("ATRYBUTY", { nazwa: nazwa, rodzaj: "atrybut", typ: "lista", kategorie: "", pole: "", aktywna: "TAK", kolejnosc: defs.length + 1,
    opis: "Dodany z linku do uzupełnień" });
  DEFS_CACHE_ = null;
  return nazwa;
}

// ═══════════════════════════════════════════════════════════════════════════
// Zakupy w podróży i paczki (21.12.2026)
// Zakup = rzecz kupiona przez Dariusa (zdjęcia, głosówka, koszt, gdzie kupione, producent, plemię, miejsce).
// Paczka = kilka zakupów + koszty transportu, osoba, nr lotu, uwagi; potem rozpakowanie (miejsce, uwagi, data).
// Rekordy mają uid nadawany w telefonie, więc wszystko da się zapisać bez internetu (kolejka wysyłek).
// Koszty idą przyciskiem do aplikacji Finanse (akcja „zapisz” jej API, karta TRANSAKCJE, id stałe = ponowna wysyłka nadpisuje).
// ═══════════════════════════════════════════════════════════════════════════
KARTY.ZAKUPY = ["id", "uid", "name", "quantity", "cost", "currency", "boughtAt", "shop", "producer", "tribe", "place", "description",
  "photos", "voiceNoteId", "driveFolderId", "parcelUid", "status", "createdAt", "createdBy", "updatedAt", "payment", "paymentAccount", "productRowId", "productId", "location"]; // location: gdzie zakup jest teraz (miejsce ostatniego rozpakowania) // produkt z katalogu utworzony z zakupu // payment: gotówka / karta / przelew
KARTY.ZAKUPY_PACZKI = ["id", "uid", "name", "items", "transportCost", "otherCost", "currency", "person", "flightNo", "notes", "sentAt",
  "status", "unpackedAt", "unpackPlace", "unpackNotes", "financeSentAt", "createdAt", "createdBy", "updatedAt",
  "fromPlace", "toPlace", "plannedDelivery", "voiceNoteId", "driveFolderId", "transportPayment", "transportAccount",
  "rape", "magazynId", "magazynSyncAt", "magazynError", "parentUid", "supplierCode", "supplierLang", "supplierUntil"]; // 29.12: paczka w paczce, link dla producenta // 29.12: rapé z zamówień Magazynu (JSON) i ID_paczki w Magazynie (MPP-…) // 22.12: trasa, planowana dostawa, głosówka
KOLUMNY_JSON.photos = true;
KOLUMNY_JSON.items = true;
KOLUMNY_JSON.rape = true;
["FINANSE_URL", "FINANSE_PODMIOT", "FINANSE_KATEGORIA_ZAKUP", "FINANSE_KATEGORIA_TRANSPORT"].forEach(function (k) { WLASCIWOSCI_Z_APLIKACJI[k] = {}; });
WLASCIWOSCI_Z_APLIKACJI.FINANSE_TOKEN = { tajny: true };
DOMYSLNE_WLASCIWOSCI.FINANSE_KATEGORIA_ZAKUP = "Towar i zakupy";
DOMYSLNE_WLASCIWOSCI.FINANSE_KATEGORIA_TRANSPORT = "Wysyłki";
AKCJE_TYLKO_ODCZYT["purchases.list"] = 1;
AKCJE_TYLKO_ODCZYT["purchases.extract"] = 1;
AKCJE_TYLKO_ODCZYT["purchases.forProduct"] = 1;
AKCJE_TYLKO_ODCZYT["finance.status"] = 1;
AKCJE_TYLKO_ODCZYT["rape.orders"] = 1;
AKCJE_TYLKO_ODCZYT["supplier.extract"] = 1;

function kartyZakupow_() {
  ["ZAKUPY", "ZAKUPY_PACZKI"].forEach(function (n) {
    var sh = arkusz_().getSheetByName(n);
    if (sh) {
      // karta z poprzedniej wersji – dopisujemy nowe kolumny na końcu
      var nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
      var brak = KARTY[n].filter(function (k) { return nag.indexOf(k) < 0; });
      if (brak.length) sh.getRange(1, nag.length + 1, 1, brak.length).setValues([brak]).setFontWeight("bold");
      return;
    }
    sh = arkusz_().insertSheet(n);
    sh.getRange(1, 1, 1, KARTY[n].length).setValues([KARTY[n]]).setFontWeight("bold");
    sh.setFrozenRows(1);
  });
}

function uidZakupu_(v) {
  v = String(v || "").trim();
  if (!/^[A-Za-z0-9-]{8,64}$/.test(v)) throw new Error("Brak identyfikatora zakupu – zaktualizuj aplikację");
  return v;
}

var POLA_ZAKUPU = ["name", "currency", "boughtAt", "shop", "producer", "tribe", "place", "description", "status", "payment", "paymentAccount"];
var POLA_PACZKI = ["name", "currency", "person", "flightNo", "notes", "sentAt", "fromPlace", "toPlace", "plannedDelivery", "transportPayment", "transportAccount"];

function folderZakupu_(z) {
  return podfolder_(podfolder_(folderGlowny_(), "Zakupy"), bezpiecznaNazwa_(String(z.boughtAt || z.createdAt).slice(0, 10) + " " + (z.name || z.uid)));
}

/** Wywołanie API aplikacji Finanse (token MP ma rolę „integracja”). Błąd z pola „blad” idzie do użytkownika. */
function finanseApi_(akcja, dane) {
  var url = String(wlasciwosc_("FINANSE_URL") || "").trim(), token = wlasciwosc_("FINANSE_TOKEN");
  if (!url || !token) throw new Error("Ustaw adres API i token aplikacji Finanse (Ustawienia → Integracje → Finanse)");
  if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url)) throw new Error("Adres API Finansów ma kończyć się na /exec (adres wdrożenia skryptu Finansów)");
  var r = UrlFetchApp.fetch(url, { method: "post", contentType: "text/plain;charset=utf-8", muteHttpExceptions: true, followRedirects: true,
    payload: JSON.stringify(Object.assign({}, dane || {}, { akcja: akcja, token: token })) });
  var out;
  try { out = JSON.parse(r.getContentText()); } catch (e) { throw new Error("Finanse odpowiedziały nie po JSON (HTTP " + r.getResponseCode() + ") – sprawdź adres API"); }
  if (!out.ok) throw new Error("Finanse: " + (out.blad || "błąd bez opisu"));
  return out.dane;
}

TESTY_.finanse = function () {
  finanseApi_("ping", {});
  return "Połączenie z Finansami działa (ping).";
};

var WALUTY_FINANSOW = { PLN: 1, EUR: 1, USD: 1, GBP: 1, COP: 1, PEN: 1 };

/**
 * Wiersze do karty WYDATKI_ZEWNETRZNE Finansów (v21, 22.12.2026). Finanse zatwierdzają je u siebie: gotówka → nowy wydatek,
 * karta/przelew → dopasowanie do operacji z wyciągu (stąd kwota_pln). Gotówka zgrupowana po dniu, miejscu i walucie;
 * karta i przelew – jeden zakup = jeden wiersz. Ponowna wysyłka z tym samym id tylko aktualizuje wiersz pośredni.
 * shortcut: zakup wyjęty z paczki po wysyłce zostaje w Finansach – trzeba go odrzucić tam ręcznie.
 */
function wierszeFinansow_(pa, zakupy, kto) {
  var podmiot = String(wlasciwosc_("FINANSE_PODMIOT") || "").toUpperCase();
  var nazwa = String(pa.name || "paczka").replace(/,/g, " ").replace(/\s+/g, " ").trim(); // przecinek rozdziela tagi
  var wspolne = { zrodlo: "Manager Products", podkategoria: "", osoba: kto, tagi: "zakupy, " + nazwa, paczka: nazwa, status: "nowe",
    podmiot: podmiot === "OFI" || podmiot === "INCO" ? podmiot : "" };
  var wiersze = [], uwagi = [];
  var sposob = function (x) { return /^kar/i.test(x || "") ? "karta" : /^prz/i.test(x || "") ? "przelew" : "gotówka"; };
  var dodaj = function (id, kwota, waluta, data, kategoria, kontrahent, opis, zalacznik, platnosc, konto) {
    kwota = Math.round(Number(kwota) * 100) / 100;
    if (!(kwota > 0)) return;
    waluta = String(waluta || "PLN").toUpperCase();
    if (!WALUTY_FINANSOW[waluta]) uwagi.push(waluta + " – tej waluty nie ma w Finansach (" + Object.keys(WALUTY_FINANSOW).join(", ") + "): " + opis.slice(0, 60));
    var kurs = "", pln = "";
    if (waluta === "PLN") { kurs = 1; pln = kwota; }
    else {
      try { kurs = kursNbp_(waluta, data).rate; pln = Math.round(kwota * kurs * 100) / 100; }
      catch (e) { uwagi.push("Brak kursu NBP " + waluta + " przed " + data + " – Finanse nie dopasują tej płatności do wyciągu"); }
    }
    wiersze.push(Object.assign({}, wspolne, { id: id, data_operacji: data, kwota: kwota, waluta: waluta, kurs: kurs, kwota_pln: pln,
      kategoria: kategoria, kontrahent: kontrahent, opis: opis, zalacznik: zalacznik || "", sposob_platnosci: platnosc,
      konto_platnosci: platnosc === "gotówka" ? "" : String(konto || "").trim() }));
  };
  var dzis = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyy-MM-dd");
  var dataPaczki = String(pa.sentAt || pa.createdAt || dzis).slice(0, 10);
  var transport = num_(pa.transportCost) || 0, inne = num_(pa.otherCost) || 0;
  dodaj("mp-paczka-" + pa.uid, transport + inne, pa.currency, dataPaczki, wlasciwosc_("FINANSE_KATEGORIA_TRANSPORT"), pa.person || "",
    "Transport paczki „" + nazwa + "”" + (pa.fromPlace || pa.toPlace ? " " + (pa.fromPlace || "?") + " → " + (pa.toPlace || "?") : "") + (pa.flightNo ? ", lot " + pa.flightNo : "") + (inne ? " (w tym inne koszty " + inne + ")" : "") + (pa.notes ? ". " + pa.notes : ""),
    pa.driveFolderId ? "Paczka (nagrania) | https://drive.google.com/drive/folders/" + pa.driveFolderId : "", sposob(pa.transportPayment), pa.transportAccount);
  var grupy = {};
  zakupy.forEach(function (z) {
    var data = String(z.boughtAt || z.createdAt || dataPaczki).slice(0, 10), wal = String(z.currency || "PLN").toUpperCase();
    var plat = sposob(z.payment);
    // gotówka: grupa dzień|miejsce|waluta (id jak dotąd); karta/przelew: każdy zakup osobno
    var k = plat === "gotówka" ? data + "|" + String(z.shop || "").trim().toLowerCase() + "|" + wal : plat + "|" + z.uid;
    var g = grupy[k] || (grupy[k] = { data: data, wal: wal, shop: String(z.shop || "").trim(), kwota: 0, poz: [], folder: "", plat: plat, konto: z.paymentAccount });
    var ile = Number(z.quantity) || 1;
    g.folder = g.folder || z.driveFolderId;
    g.kwota += (num_(z.cost) || 0) * ile;
    g.poz.push((z.name || "bez nazwy") + (ile > 1 ? " ×" + ile : ""));
  });
  Object.keys(grupy).forEach(function (k) {
    var g = grupy[k];
    dodaj("mp-zakupy-" + pa.uid + "-" + Utilities.base64EncodeWebSafe(k).replace(/=+$/, "").slice(0, 40), g.kwota, g.wal, g.data, wlasciwosc_("FINANSE_KATEGORIA_ZAKUP"), g.shop,
      "Zakupy w podróży – paczka „" + nazwa + "” (" + g.poz.length + " poz.): " + g.poz.join("; ").slice(0, 400),
      g.folder ? "Zdjęcia zakupu | https://drive.google.com/drive/folders/" + g.folder : "", g.plat, g.konto);
  });
  return { rows: wiersze, skipped: uwagi };
}

Object.assign(AKCJE, {
  "purchases.list": function () {
    kartyZakupow_();
    return { purchases: czytaj_("ZAKUPY"), parcels: czytaj_("ZAKUPY_PACZKI") };
  },

  /** Nowy zakup albo zmiana (po uid). Zdjęcia/głosówka z telefonu zapisują się na Dysku: Zakupy/<data> <nazwa>/. */
  "purchases.save": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid), teraz = new Date().toISOString();
    var c = CacheService.getScriptCache(), kluczPlikow = d.requestId ? "zakpl_" + String(d.requestId).slice(0, 80) : "";
    var z = zablokuj_(function () {
      var ist = czytaj_("ZAKUPY").filter(function (x) { return x.uid === uid; })[0];
      var zm = { updatedAt: teraz };
      POLA_ZAKUPU.forEach(function (k) { if (d[k] !== undefined) zm[k] = String(d[k] || "").trim(); });
      if (d.cost !== undefined) zm.cost = num_(d.cost);
      if (d.quantity !== undefined) zm.quantity = Math.max(1, parseInt(d.quantity, 10) || 1);
      if (zm.currency) zm.currency = zm.currency.toUpperCase().slice(0, 3);
      if (ist) { zmien_("ZAKUPY", ist.id, zm); return Object.assign(ist, zm); }
      var nowy = Object.assign({ id: nastepneId_("ZAKUPY"), uid: uid, quantity: 1, currency: "PLN", photos: [], voiceNoteId: "", driveFolderId: "",
        parcelUid: "", status: "", createdAt: d.createdAt || teraz, createdBy: u.nazwa }, zm);
      dopisz_("ZAKUPY", nowy);
      return nowy;
    });
    var zdj = d.photos || [];
    if ((zdj.length || d.voiceNote) && !(kluczPlikow && c.get(kluczPlikow))) {
      var folder = z.driveFolderId ? DriveApp.getFolderById(z.driveFolderId) : folderZakupu_(z);
      var start = (z.photos || []).length;
      var ids = zdj.map(function (f, i) { return zapiszPlik_(folder, "ZAKUP_" + ("0" + (start + i + 1)).slice(-2) + rozszerzenie_(f.contentType, "jpg"), f).getId(); });
      var zmPl = { photos: (z.photos || []).concat(ids), driveFolderId: folder.getId() };
      if (d.voiceNote) zmPl.voiceNoteId = zapiszPlik_(folder, "ZAKUP_VOICE" + rozszerzenie_(d.voiceNote.contentType, "m4a"), d.voiceNote).getId();
      zmien_("ZAKUPY", z.id, zmPl);
      Object.assign(z, zmPl);
      if (kluczPlikow) c.put(kluczPlikow, "1", 21600);
    }
    loguj_(u, "zakup", "ZAKUPY", z.id, z.name || "");
    return z;
  },

  /**
   * Dane zakupu do „Dodaj produkt”: zdjęcia z Dysku (base64) i koszt za sztukę w walucie dostawy (kurs NBP z dnia przed zakupem).
   * d = { uid, currency } → { photos: [PhotoData], cost, rate }
   */
  "purchases.forProduct": function (d) {
    kartyZakupow_();
    var z = czytaj_("ZAKUPY").filter(function (x) { return x.uid === String(d.uid); })[0];
    if (!z) throw new Error("Nie ma takiego zakupu (może jeszcze się wysyła z telefonu)");
    var photos = (z.photos || []).slice(0, 30).map(function (id) {
      var b = DriveApp.getFileById(id).getBlob();
      return { contentBase64: Utilities.base64Encode(b.getBytes()), contentType: b.getContentType(), name: b.getName() };
    });
    var z1 = String(z.currency || "PLN").toUpperCase(), z2 = String(d.currency || "PLN").toUpperCase(), koszt = num_(z.cost), rate = null;
    if (koszt !== "" && z1 !== z2) {
      try {
        var data = String(z.boughtAt || z.createdAt).slice(0, 10);
        var doPln = z1 === "PLN" ? 1 : kursNbp_(z1, data).rate, zPln = z2 === "PLN" ? 1 : kursNbp_(z2, data).rate;
        rate = doPln / zPln;
        koszt = Math.round(koszt * rate * 100) / 100;
      } catch (e) { koszt = ""; } // bez kursu – koszt zostaje w opisie
    }
    return { photos: photos, cost: koszt, rate: rate };
  },

  /** Dyktowany opis (Wispr) → pola zakupu. Nic nie zapisuje. */
  "purchases.extract": function (d) {
    var t = String(d.text || "").trim();
    if (!t) throw new Error("Brak tekstu");
    var odp = llm_("Z opisu zakupu rękodzieła w Ameryce Południowej wyciągnij pola. Zwróć tylko JSON: " +
      '{"name":"krótka nazwa produktu po polsku","quantity":liczba sztuk,"cost":koszt za sztukę (liczba),"currency":"kod ISO waluty, np. COP, PEN, BRL, USD, EUR, PLN",' +
      '"shop":"gdzie kupione (sklep, targ, osoba)","producer":"producent / rzemieślnik","tribe":"plemię / lud","place":"miejscowość, region, kraj","description":"reszta istotnych informacji"}. ' +
      "Pomiń pola, których nie ma w tekście. Gdy podano tylko łączną kwotę za kilka sztuk, podziel ją na sztuki.\n\nOpis:\n" + t, 800, modelEkstrakcji_());
    return parsujJson_(odp);
  },

  /** Paczka: nowa albo zmiana (po uid). items = uid zakupów; zakup może być tylko w jednej paczce. */
  "parcels.save": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid), teraz = new Date().toISOString();
    var wynik = zablokuj_(function () {
      var ist = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
      var zm = { updatedAt: teraz };
      POLA_PACZKI.forEach(function (k) { if (d[k] !== undefined) zm[k] = String(d[k] || "").trim(); });
      ["transportCost", "otherCost"].forEach(function (k) { if (d[k] !== undefined) zm[k] = num_(d[k]); });
      if (zm.currency) zm.currency = zm.currency.toUpperCase().slice(0, 3);
      if (d.items) zm.items = d.items.map(String);
      if (d.rape) zm.rape = oczyscRape_(d.rape);
      if (d.parentUid !== undefined) zm.parentUid = rodzicPaczki_(uid, String(d.parentUid || "").trim());
      var pa;
      if (ist) { zmien_("ZAKUPY_PACZKI", ist.id, zm); pa = Object.assign(ist, zm); }
      else {
        pa = Object.assign({ id: nastepneId_("ZAKUPY_PACZKI"), uid: uid, items: [], currency: "PLN", status: "w_drodze", createdAt: d.createdAt || teraz, createdBy: u.nazwa }, zm);
        dopisz_("ZAKUPY_PACZKI", pa);
      }
      if (d.items) {
        var w = {}, nale = {};
        pa.items.forEach(function (x) { nale[x] = 1; });
        // zakup przeniesiony z innej paczki znika z jej listy
        var inne = {};
        czytaj_("ZAKUPY").forEach(function (z) {
          var cel = nale[z.uid] ? uid : (z.parcelUid === uid ? "" : z.parcelUid);
          if (cel !== z.parcelUid) { w[z.id] = { parcelUid: cel, updatedAt: teraz }; if (z.parcelUid && z.parcelUid !== uid) inne[z.parcelUid] = 1; }
        });
        zmienWiele_("ZAKUPY", w);
        czytaj_("ZAKUPY_PACZKI").forEach(function (p2) {
          if (!inne[p2.uid] || p2.status === "rozpakowana") return; // rozpakowana paczka zachowuje historię zawartości
          zmien_("ZAKUPY_PACZKI", p2.id, { items: (p2.items || []).filter(function (x) { return !nale[x]; }), updatedAt: teraz });
        });
      }
      loguj_(u, "paczka zakupów", "ZAKUPY_PACZKI", pa.id, pa.name || "");
      return pa;
    });
    // Głosówka paczki (22.12) – na Dysk: Zakupy/Paczki/<data> <nazwa>/; poprzednie nagrania zostają w folderze
    var c = CacheService.getScriptCache(), klucz = d.requestId ? "pacpl_" + String(d.requestId).slice(0, 80) : "";
    if (d.voiceNote && !(klucz && c.get(klucz))) {
      var folder = wynik.driveFolderId ? DriveApp.getFolderById(wynik.driveFolderId)
        : podfolder_(podfolder_(podfolder_(folderGlowny_(), "Zakupy"), "Paczki"), bezpiecznaNazwa_(String(wynik.createdAt).slice(0, 10) + " " + (wynik.name || uid)));
      var zm = { voiceNoteId: zapiszPlik_(folder, "PACZKA_VOICE_" + Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyyMMdd-HHmm") + rozszerzenie_(d.voiceNote.contentType, "m4a"), d.voiceNote).getId(),
        driveFolderId: folder.getId() };
      zmien_("ZAKUPY_PACZKI", wynik.id, zm);
      Object.assign(wynik, zm);
      if (klucz) c.put(klucz, "1", 21600);
    }
    // Rapé → karta ZAKUPY_PACZKI w Magazynie. Błąd (np. brak karty) zostaje przy paczce, nie blokuje kolejki telefonu.
    if (d.rape) {
      try { Object.assign(wynik, rapeDoMagazynu_(wynik, u)); }
      catch (e) { var bl = { magazynError: String(e.message || e) }; zmien_("ZAKUPY_PACZKI", wynik.id, bl); Object.assign(wynik, bl); }
    }
    return wynik;
  },

  /** Usunięcie paczki (status „anulowana”): zakupy i paczki w środku wracają jako wolne, rapé w Magazynie → „Anulowana” (tylko wiersze „Nowa”). */
  "parcels.delete": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid), teraz = new Date().toISOString();
    var pa = zablokuj_(function () {
      var p = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
      if (!p) return null; // jeszcze niewysłana z telefonu albo już usunięta
      if (p.financeSentAt && !d.force) throw new Error("Koszty tej paczki są już w Finansach – usuń je najpierw tam albo potwierdź usunięcie");
      var w = {};
      czytaj_("ZAKUPY").forEach(function (z) { if (z.parcelUid === uid) w[z.id] = { parcelUid: "", updatedAt: teraz }; });
      zmienWiele_("ZAKUPY", w);
      czytaj_("ZAKUPY_PACZKI").forEach(function (p2) { if (p2.parentUid === uid) zmien_("ZAKUPY_PACZKI", p2.id, { parentUid: "", updatedAt: teraz }); });
      var zm = { status: "anulowana", items: [], rape: [], parentUid: "", supplierCode: "", updatedAt: teraz };
      zmien_("ZAKUPY_PACZKI", p.id, zm);
      loguj_(u, "usunięto paczkę", "ZAKUPY_PACZKI", p.id, p.name || "");
      return Object.assign(p, zm);
    });
    if (pa && pa.magazynId) {
      try { rapeDoMagazynu_(pa, u); } catch (e) { zmien_("ZAKUPY_PACZKI", pa.id, { magazynError: String(e.message || e) }); }
    }
    return pa || { uid: uid, status: "anulowana" };
  },

  /** Link dla producenta do paczki: d = { uid, lang: pl|es|en, days } → { code }. Ponowne wywołanie daje nowy kod (stary przestaje działać). */
  "parcels.supplierLink": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid);
    var pa = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
    if (!pa) throw new Error("Nie ma takiej paczki (może jeszcze się wysyła z telefonu)");
    var zm = { supplierCode: d.close ? "" : "s" + Utilities.getUuid().replace(/-/g, ""), supplierLang: ["pl", "es", "en"].indexOf(d.lang) >= 0 ? d.lang : "es",
      supplierUntil: new Date(Date.now() + Math.min(90, parseInt(d.days, 10) || 30) * 864e5).toISOString(), updatedAt: new Date().toISOString() };
    zmien_("ZAKUPY_PACZKI", pa.id, zm);
    loguj_(u, d.close ? "zamknięto link producenta" : "link dla producenta", "ZAKUPY_PACZKI", pa.id, pa.name || "");
    return { code: zm.supplierCode, lang: zm.supplierLang, until: zm.supplierUntil };
  },

  /** Publiczne: formularz producenta – paczka i to, co już dodał. */
  "supplier.get": function (d) {
    var pa = paczkaZKodu_(d.code);
    var nasze = {}; (pa.items || []).forEach(function (x) { nasze[x] = 1; });
    return { name: pa.name || "", lang: pa.supplierLang || "es", until: pa.supplierUntil,
      items: czytaj_("ZAKUPY").filter(function (z) { return nasze[z.uid] && z.status !== "anulowany"; }).map(function (z) {
        return { name: z.name, quantity: z.quantity, cost: z.cost, currency: z.currency, photos: (z.photos || []).length };
      }) };
  },

  /** Publiczne: dyktowany opis producenta (Wispr) → pola formularza; tylko z ważnym linkiem, nic nie zapisuje. */
  "supplier.extract": function (d) {
    paczkaZKodu_(d.code);
    return AKCJE["purchases.extract"]({ text: String(d.text || "").slice(0, 4000) });
  },

  /** Publiczne: producent dodaje jeden produkt (zdjęcia + dane jak przy zakupie) do paczki z linku. */
  "supplier.submit": function (d) {
    var pa = paczkaZKodu_(d.code);
    var autor = String(d.author || "").trim().slice(0, 60);
    if (!autor) throw new Error("Name required");
    if ((pa.items || []).length >= 300) throw new Error("Limit 300");
    var photos = [].concat(d.photos || []).slice(0, 10).filter(function (f) {
      return f && /^image\//.test(String(f.contentType || "")) && String(f.contentBase64 || "").length < 4e6;
    });
    var ile = Math.max(1, parseInt(d.quantity, 10) || 1), suma = num_(d.totalCost);
    var t = function (k, n) { return String(d[k] || "").trim().slice(0, n || 200); };
    var z = AKCJE["purchases.save"]({ uid: "z" + Utilities.getUuid().replace(/-/g, ""), name: t("name"), quantity: ile,
      cost: suma === "" ? "" : Math.round(suma / ile * 100) / 100, currency: t("currency", 3) || "USD", producer: t("producer") || autor,
      tribe: t("tribe"), place: t("place"), shop: autor + " (link)", description: t("description", 3000), boughtAt: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(), photos: photos }, { nazwa: autor + " (link producenta)" });
    zablokuj_(function () { // świeży odczyt – kilka osób może wysyłać naraz
      var p = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === pa.uid; })[0];
      zmien_("ZAKUPY_PACZKI", p.id, { items: (p.items || []).concat([z.uid]), updatedAt: new Date().toISOString() });
      zmien_("ZAKUPY", z.id, { parcelUid: pa.uid });
    });
    return { ok: true, name: z.name };
  },

  /** Ponowienie zapisu rapé paczki do Magazynu: d = { uid }. */
  "rape.sync": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid);
    var pa = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
    if (!pa) throw new Error("Nie ma takiej paczki (może jeszcze się wysyła z telefonu)");
    try { return Object.assign(pa, rapeDoMagazynu_(pa, u)); }
    catch (e) { zmien_("ZAKUPY_PACZKI", pa.id, { magazynError: String(e.message || e) }); throw e; }
  },

  /**
   * Zamówienia rapé z Magazynu do wyboru w paczce (spec. Magazyn 3.29, 29.12.2026), tylko odczyt:
   * { orders: [ZAKUPY_ZAM Otwarte/Czesciowo], positions: [ZAKUPY_POZ Otwarta/Czesciowo tych zamówień], packed: [wiersze ZAKUPY_PACZKI z MP] }
   */
  "rape.orders": function () {
    var ss = magazynArkusz_();
    var zam = kartaMagazynu_(ss, "ZAKUPY_ZAM", "ID_zamowienia"), poz = kartaMagazynu_(ss, "ZAKUPY_POZ", "ID_pozycji");
    var pacz = kartaMagazynu_(ss, MAG_RAPE_PACZKI, "ID_paczki");
    var t = function (x) { return String(x === null || x === undefined ? "" : x).trim(); };
    var orders = (zam ? zam.wiersze : []).filter(function (r) { return /^(otwarte|czesciowo)$/i.test(t(r.Status)); }).map(function (r) {
      return { id: t(r.ID_zamowienia), date: t(r.Data).slice(0, 10), status: t(r.Status), trip: t(r.Wyprawa), due: t(r.Termin_dostawy).slice(0, 10), producers: t(r.Producenci), notes: t(r.Uwagi) };
    });
    var otwarte = {}; orders.forEach(function (o) { otwarte[o.id] = 1; });
    var positions = (poz ? poz.wiersze : []).filter(function (r) { return otwarte[t(r.ID_zamowienia)] && /^(otwarta|czesciowo)$/i.test(t(r.Status)); }).map(function (r) {
      return { id: t(r.ID_pozycji), order: t(r.ID_zamowienia), lp: t(r.Lp), symbol: t(r.Symbol), family: t(r.Rodzina), producer: t(r.Producent),
        ordered: liczbaZ_(r.Zamowiono_g) || 0, received: liczbaZ_(r.Przyjeto_g) || 0, status: t(r.Status) };
    });
    var packed = (pacz ? pacz.wiersze : []).map(function (r) {
      return { parcel: t(r.ID_paczki), lp: t(r.Lp), status: t(r.Status), position: t(r.ID_pozycji), g: liczbaZ_(r.Ilosc_g) || 0,
        receipt: t(r.ID_odbioru), receivedG: r.Ilosc_przyjeta_g === "" ? null : liczbaZ_(r.Ilosc_przyjeta_g), notesMag: t(r.Uwagi_Magazyn) };
    });
    return { orders: orders, positions: positions, packed: packed, cardMissing: !pacz, available: !!(zam && poz) };
  },

  /** Rozpakowanie: d = { uid, unpackedAt, unpackPlace, unpackNotes }; undo = cofnięcie (paczka znów w drodze). */
  "parcels.unpack": function (d, u) {
    kartyZakupow_();
    var uid = uidZakupu_(d.uid);
    var pa = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
    if (!pa) throw new Error("Nie ma takiej paczki (może jeszcze się wysyła)");
    var zm = d.undo ? { status: "w_drodze", unpackedAt: "", updatedAt: new Date().toISOString() }
      : { status: "rozpakowana", unpackedAt: String(d.unpackedAt || new Date().toISOString().slice(0, 10)), unpackPlace: String(d.unpackPlace || "").trim(),
        unpackNotes: String(d.unpackNotes || "").trim(), updatedAt: new Date().toISOString() };
    zmien_("ZAKUPY_PACZKI", pa.id, zm);
    if (!d.undo) {
      var gdzie = zm.unpackPlace || String(pa.toPlace || "").trim(), w = {};
      if (gdzie) czytaj_("ZAKUPY").forEach(function (z) { if (z.parcelUid === uid) w[z.id] = { location: gdzie, updatedAt: zm.updatedAt }; });
      zmienWiele_("ZAKUPY", w);
    }
    loguj_(u, d.undo ? "cofnięto rozpakowanie" : "rozpakowano paczkę", "ZAKUPY_PACZKI", pa.id, zm.unpackPlace || "");
    return Object.assign(pa, zm);
  },

  /** Stan kosztów paczki w Finansach (karta WYDATKI_ZEWNETRZNE): d = { uid } → [{ id, status, transakcja_id, uwagi, kwota, waluta, opis }]. */
  "finance.status": function (d) {
    var uid = uidZakupu_(d.uid);
    // shortcut: czyta całą kartę (od: null) – przy tysiącach wierszy przejść na „od” z zapamiętanym stanem
    var wyn = finanseApi_("pobierz", { karta: "WYDATKI_ZEWNETRZNE", od: null }) || {};
    var nasze = function (id) { return id === "mp-paczka-" + uid || id.indexOf("mp-zakupy-" + uid + "-") === 0; };
    return [].concat(wyn.wiersze || []).filter(function (w) { return nasze(String(w.id || "")); }).map(function (w) {
      return { id: String(w.id), status: String(w.status || ""), transakcja_id: String(w.transakcja_id || ""), uwagi: String(w.uwagi_finanse || ""),
        kwota: w.kwota, waluta: String(w.waluta || ""), opis: String(w.opis || ""), sposob: String(w.sposob_platnosci || "") };
    });
  },

  /** Koszty paczki do Finansów: d = { uid, preview }. Podgląd zwraca wiersze; wysyłka nadpisuje te same id przy ponowieniu. */
  "finance.sendParcel": function (d, u) {
    wymagajAdmina_(u);
    kartyZakupow_();
    var uid = uidZakupu_(d.uid);
    var pa = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.uid === uid; })[0];
    if (!pa) throw new Error("Nie ma takiej paczki");
    var zakupy = czytaj_("ZAKUPY").filter(function (z) { return z.parcelUid === uid && z.status !== "anulowany"; });
    var wf = wierszeFinansow_(pa, zakupy, u.nazwa), wiersze = wf.rows;
    if (d.preview) return { rows: wiersze, skipped: wf.skipped, configured: !!(wlasciwosc_("FINANSE_URL") && wlasciwosc_("FINANSE_TOKEN")) };
    if (!wiersze.length) throw new Error("Paczka nie ma kosztów do wysłania");
    var wyn = finanseApi_("zapisz", { karta: "WYDATKI_ZEWNETRZNE", kto: "Manager Products", wiersze: wiersze }) || {};
    var teraz = new Date().toISOString();
    zmien_("ZAKUPY_PACZKI", pa.id, { financeSentAt: teraz });
    loguj_(u, "koszty do Finansów", "ZAKUPY_PACZKI", pa.id, wiersze.length + " wierszy");
    return { sent: wiersze.length, added: wyn.dodane, changed: wyn.zmienione, unchanged: wyn.bez_zmian,
      skippedColumns: [].concat(wyn.pominiete_kolumny || []), skipped: wf.skipped, financeSentAt: teraz };
  },
});

// ─── Rapé z zamówień Magazynu w paczkach MP (spec. Magazyn 3.29, 29.12.2026) ───
// Uwaga: karta ZAKUPY_PACZKI w arkuszu MAGAZYNU (wiersz = pozycja rapé w torbie) to coś innego niż karta
// ZAKUPY_PACZKI w arkuszu MP (lista paczek MP). Kolumny Magazynu szukamy po nagłówku.
var MAG_RAPE_PACZKI = "ZAKUPY_PACZKI";

/** [{ position, order, symbol, family, producer, g, notes }] – tylko poprawne pozycje, bez powtórzeń ID_pozycji (ostatnia wygrywa). */
/** Paczka z linku producenta (kod „s” + 32 hex), tylko ważny i niezamknięty link. */
function paczkaZKodu_(kod) {
  kod = String(kod || "").trim();
  if (!/^s[0-9a-f]{32}$/.test(kod)) throw new Error("Invalid link");
  kartyZakupow_();
  var pa = czytaj_("ZAKUPY_PACZKI").filter(function (x) { return x.supplierCode === kod && x.status !== "anulowana"; })[0];
  if (!pa) throw new Error("Invalid link");
  if (pa.supplierUntil && new Date(pa.supplierUntil) < new Date()) throw new Error("Link expired");
  return pa;
}

/** Paczka w paczce: rodzic nie może być tą samą paczką ani paczką w jej środku (pętla). "" = wyjęta. */
function rodzicPaczki_(uid, rodzic) {
  if (!rodzic) return "";
  var po = {};
  czytaj_("ZAKUPY_PACZKI").forEach(function (p) { po[p.uid] = p; });
  if (!po[rodzic] || po[rodzic].status === "anulowana") throw new Error("Nie ma takiej paczki-rodzica");
  for (var x = rodzic, i = 0; x && i < 50; x = (po[x] || {}).parentUid, i++) if (x === uid) throw new Error("Paczka nie może być w samej sobie");
  return rodzic;
}

function oczyscRape_(lista) {
  var m = {};
  (lista || []).forEach(function (x) {
    var id = String(x && x.position || "").trim(), g = Number(String(x && x.g || "").replace(",", "."));
    if (!/^ZAM-\d{4}-\d+\/\d+$/.test(id) || !(g > 0)) return;
    m[id] = { position: id, order: String(x.order || id.split("/")[0]).trim(), symbol: String(x.symbol || "").trim(), family: String(x.family || "").trim(),
      producer: String(x.producer || "").trim(), g: Math.round(g * 100) / 100, notes: String(x.notes || "").trim().slice(0, 300) };
  });
  return Object.keys(m).map(function (k) { return m[k]; });
}

/**
 * Zapisuje rapé paczki do karty ZAKUPY_PACZKI Magazynu: nowe pozycje na końcu (status „Nowa”), zmiana wagi/uwag tylko w wierszach
 * „Nowa”, pozycja usunięta z paczki → „Anulowana”. Wierszy „Przyjeta”/„Anulowana” nie zmienia, niczego nie usuwa ani nie sortuje.
 * shortcut: blokada LockService działa w obrębie skryptu MP (Magazyn ma własną); dopisujemy appendRow, które jest atomowe.
 */
function rapeDoMagazynu_(pa, u) {
  if (!pa.magazynId && !oczyscRape_(pa.rape).length) return {}; // paczka bez rapé – nic do Magazynu
  return zablokuj_(function () {
    var ss = magazynArkusz_();
    var k = kartaMagazynu_(ss, MAG_RAPE_PACZKI, "ID_paczki");
    if (!k || !k.nag.length) throw new Error("W Magazynie nie ma jeszcze karty ZAKUPY_PACZKI (zakłada ją Magazyn przy pierwszym zatwierdzonym zakupie) – rapé czeka w MP");
    var kol = function (n) { var i = k.nag.indexOf(n); if (i < 0) throw new Error("W karcie ZAKUPY_PACZKI Magazynu brak kolumny " + n); return i; };
    ["ID_paczki", "Lp", "Data", "Kto", "Zrodlo", "Status", "ID_zamowienia", "ID_pozycji", "Symbol", "Rodzina", "Producent", "Ilosc_g", "Uwagi_MP"].forEach(kol);
    var txt = function (v) { v = String(v === null || v === undefined ? "" : v); return v === "" ? "" : "'" + v; };
    var teraz = teraz_Warszawa_();
    var zm = {};
    var id = String(pa.magazynId || "");
    if (!id) {
      var dzien = Utilities.formatDate(new Date(), "Europe/Warsaw", "yyyyMMdd"), max = 0;
      k.wiersze.forEach(function (r) { var m = new RegExp("^MPP-" + dzien + "-(\\d+)$").exec(String(r.ID_paczki || "").trim()); if (m) max = Math.max(max, +m[1]); });
      id = "MPP-" + dzien + "-" + ("000" + (max + 1)).slice(-4);
      zm.magazynId = id;
      zmien_("ZAKUPY_PACZKI", pa.id, { magazynId: id }); // od razu – ponowienie nie nada drugiego numeru
    }
    var moje = k.wiersze.filter(function (r) { return String(r.ID_paczki || "").trim() === id; });
    var lp = moje.reduce(function (a, r) { return Math.max(a, Number(r.Lp) || 0); }, 0);
    var chce = {}; oczyscRape_(pa.rape).forEach(function (x) { chce[x.position] = x; });
    var zrobione = {}, dop = 0, zmien = 0, anul = 0;
    var ustaw = function (row, nazwa, v) { k.sh.getRange(row, kol(nazwa) + 1).setValue(v); };
    moje.forEach(function (r) {
      var poz = String(r.ID_pozycji || "").trim(), st = String(r.Status || "").trim();
      if (!/^nowa$/i.test(st)) { if (/^przyjeta$/i.test(st)) zrobione[poz] = 1; return; } // Przyjeta/Anulowana – bez zmian
      var x = chce[poz];
      if (!x || zrobione[poz]) { ustaw(r._row, "Status", "Anulowana"); anul++; return; }
      if (Number(r.Ilosc_g) !== x.g) { ustaw(r._row, "Ilosc_g", x.g); zmien++; }
      if (String(r.Uwagi_MP || "") !== x.notes) { ustaw(r._row, "Uwagi_MP", txt(x.notes)); zmien++; }
      zrobione[poz] = 1;
    });
    Object.keys(chce).forEach(function (poz) {
      if (zrobione[poz]) return;
      var x = chce[poz], w = k.nag.map(function () { return ""; });
      var daj = function (n, v) { w[kol(n)] = v; };
      daj("ID_paczki", txt(id)); daj("Lp", ++lp); daj("Data", txt(teraz)); daj("Kto", txt(u.nazwa)); daj("Zrodlo", "Manager Products");
      daj("Status", "Nowa"); daj("ID_zamowienia", txt(x.order)); daj("ID_pozycji", txt(x.position)); daj("Symbol", txt(x.symbol));
      daj("Rodzina", txt(x.family)); daj("Producent", txt(x.producer)); daj("Ilosc_g", x.g); daj("Uwagi_MP", txt(x.notes));
      k.sh.appendRow(w);
      dop++;
    });
    zm.magazynSyncAt = new Date().toISOString();
    zm.magazynError = "";
    zmien_("ZAKUPY_PACZKI", pa.id, { magazynSyncAt: zm.magazynSyncAt, magazynError: "" });
    loguj_(u, "rapé do Magazynu", "ZAKUPY_PACZKI", pa.id, id + ": +" + dop + ", zmiany " + zmien + ", anulowane " + anul);
    zm.magazynId = id;
    return zm;
  });
}

