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
 *                      do sprawdzania zajętych Symboli w ST_OFI i ST_INCO)
 *   OPENAI_KEY         klucz OpenAI (transkrypcja Whisper)
 *   ANTHROPIC_KEY      klucz Anthropic (ekstrakcja danych i opisy)
 *   PHOTOROOM_KEY      klucz Photoroom (packshot) – opcjonalnie
 *   MODEL_TEKST        domyślnie claude-sonnet-5-5
 *   MODEL_TRANSKRYPCJA domyślnie whisper-1
 */

var WERSJA_API = 1;

// ─── Karty arkusza: nazwa → kolumny ─────────────────────────────────────────
var KARTY = {
  DOSTAWY: ["id", "name", "supplier", "entity", "currency", "shippingCost", "customsCost",
    "notes", "status", "receivedAt", "driveFolderId", "createdBy"],
  PRODUKTY: ["id", "shipmentId", "productId", "ean", "gtin", "entity", "name", "category",
    "origin", "dimensions", "weight", "material", "purchaseCost", "purchaseCurrency",
    "suggestedPrice", "marginPercent", "quantity", "descriptionRaw", "descriptionShop",
    "descriptionFb", "descriptionIg", "usp", "rawPhotos", "packshotId", "driveFolderId",
    "voiceNoteId", "transcription", "status", "needsReview", "reviewFields", "aiError",
    "createdAt", "updatedAt", "createdBy", "wooId", "source", "imageUrls", "tags", "printedAt"],
  KODY_GS1: ["gtin", "status", "productId", "productRowId", "assignedAt", "assignedBy", "notes"],
  ZGLOSZENIA: ["id", "type", "title", "description", "screen", "appVersion", "device",
    "screenshotId", "status", "priority", "response", "createdAt", "createdBy", "updatedAt"],
  USTAWIENIA: ["klucz", "wartosc", "opis"],
  KATEGORIE: ["sciezka", "aktywna"],
  LOG: ["czas", "kto", "akcja", "karta", "id", "szczegoly"],
};

// Kolumny przechowywane jako JSON
var KOLUMNY_JSON = { rawPhotos: true, reviewFields: true, imageUrls: true };
var KOLUMNY_LICZBOWE = { id: true, shipmentId: true, quantity: true, productRowId: true };

var DOMYSLNE_USTAWIENIA = [
  ["tonGlosu", "ciepły, autentyczny, z szacunkiem do kultur i rzemieślników", "Tone of voice marki"],
  ["grupaDocelowa", "osoby ceniące rękodzieło, unikalność i kultury Ameryki Południowej", "Do kogo piszemy"],
  ["zakazaneSlowa", "", "Słowa, których AI ma nie używać (po przecinku)"],
];

// Drzewo kategorii sklepu oneriver.pl (z eksportu WooCommerce 8.12.2026). Edytujesz je w karcie KATEGORIE.
var DOMYSLNE_KATEGORIE = ["Biżuteria", "Biżuteria > Bransoletki", "Biżuteria > Bransoletki > Bransoletki makramowe", "Biżuteria > Bransoletki > Inne", "Biżuteria > Bransoletki > Koralikowe", "Biżuteria > Bransoletki > Skórzane", "Biżuteria > Bransoletki > Z Trawy", "Biżuteria > Bransoletki > Złota Trawa", "Biżuteria > Kolczyki", "Biżuteria > Kolczyki > Inne", "Biżuteria > Kolczyki > Kolczyki koralikowe", "Biżuteria > Kolczyki > Kolczyki makramowe", "Biżuteria > Kolczyki > Kolczyki z piór", "Biżuteria > Kolczyki > Złota Trawa", "Biżuteria > Kolie", "Biżuteria > Naszyjniki", "Biżuteria > Naszyjniki > Inne", "Biżuteria > Naszyjniki > Koralikowe", "Biżuteria > Naszyjniki > Makramowe", "Biżuteria > Naszyjniki > Skórzane", "Biżuteria > Naszyjniki > Z kamieni", "Biżuteria > Naszyjniki > Z nasion", "Biżuteria > Naszyjniki > Z piór", "Biżuteria > Naszyjniki > Złota Trawa", "Chilcuague", "Instrumenty etniczne", "Instrumenty etniczne > Grzechotki", "Kakao ceremonialne", "Odzież", "Odzież > Bluzy", "Odzież > Dodatki odzieżowe", "Odzież > Dodatki odzieżowe > Czapki", "Odzież > Dodatki odzieżowe > Kapelusze", "Odzież > Dodatki odzieżowe > Opaski", "Odzież > Dodatki odzieżowe > Paski i taśmy", "Odzież > Dodatki odzieżowe > Spinki do włosów", "Odzież > Dodatki odzieżowe > TORBY", "Odzież > Poncza", "Odzież > T-shirty", "Odzież > Ubrania damskie", "Odzież > Ubrania męskie", "Odzież > Ubrania unisex", "Rapé", "Rapé > Akcesoria do rapé", "Rapé > Akcesoria do rapé > Kuripe", "Rapé > Akcesoria do rapé > Pojemniki do rapé", "Rapé > Akcesoria do rapé > Tepi", "Rapé > Inne", "Rapé > Plemię Apurina", "Rapé > Plemię Fulni-ô", "Rapé > Plemię Huni Kuin", "Rapé > Plemię Katukina", "Rapé > Plemię Nukini", "Rapé > Plemię Shanenawa", "Rapé > Plemię Tikuna", "Rapé > Plemię Yawanawa", "Rapé > Rapé", "Rdzenna Zielarnia", "Rdzenna Zielarnia > Kadzidła naturalne", "Wystrój wnętrz i inne", "Wystrój wnętrz i inne > Inne", "Wystrój wnętrz i inne > Koliberki koralikowe", "Zapachy i olejki"];

// Kolejka druku generatora etykiet OFI (karta w arkuszu magazynu, format KOD_GEN_API v2)
var DRUK_KARTA = "DRUK_KOLEJKA";
var DRUK_KOLUMNY = ["ID", "Data", "Kto", "Symbol", "Nazwa", "Kod", "Ilosc", "Zrodlo", "Status", "Wydrukowano"];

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
  if (!u) return json_({ ok: false, blad: "Brak dostępu – sprawdź token w Ustawieniach aplikacji" });
  var akcja = AKCJE[zad.akcja];
  if (!akcja) return json_({ ok: false, blad: "Nieznana akcja: " + zad.akcja });
  try {
    var dane = akcja(zad.dane || {}, u);
    return json_({ ok: true, wersja: WERSJA_API, uzytkownik: u.nazwa, dane: dane });
  } catch (err) {
    loguj_(u, "BLAD " + zad.akcja, "", "", String(err && err.message || err));
    return json_({ ok: false, blad: String(err && err.message || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function uzytkownik_(token) {
  if (!token) return null;
  var mapa = JSON.parse(wlasciwosc_("UZYTKOWNICY") || "{}");
  var u = mapa[token];
  return u ? { nazwa: u.nazwa, rola: u.rola || "uzytkownik" } : null;
}

function wlasciwosc_(k) {
  return PropertiesService.getScriptProperties().getProperty(k);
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
  "shipments.list": function () {
    var dostawy = czytaj_("DOSTAWY");
    var produkty = czytaj_("PRODUKTY");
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
      .map(function (p) { p.shipment = dostawy[p.shipmentId] || null; return p; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  },

  "products.get": function (d) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    p.shipment = znajdz_("DOSTAWY", p.shipmentId);
    return p;
  },

  /**
   * Rejestracja: nadaje Symbol i EAN, zapisuje pliki na Dysku, ustawia status
   * „w_trakcie_obrobki”. AI uruchamia wyzwalacz co minutę (przetworzKolejke).
   */
  "products.register": function (d, u) {
    var s = znajdz_("DOSTAWY", d.shipmentId);
    if (!s) throw new Error("Wybierz dostawę");
    var m = d.manualData || {};
    var p = zablokuj_(function () {
      var nr = nadajSymbol_();
      var teraz = new Date().toISOString();
      var rekord = {
        id: nastepneId_("PRODUKTY"), shipmentId: s.id, productId: String(nr), ean: eanZNumeru_(nr),
        gtin: "", entity: s.entity, name: m.name || "", category: m.category || "", origin: "",
        dimensions: "", weight: "", material: "", purchaseCost: num_(m.purchaseCost),
        purchaseCurrency: s.currency || "PLN", suggestedPrice: num_(m.suggestedPrice),
        marginPercent: marza_(m.purchaseCost, m.suggestedPrice), quantity: m.quantity || 1,
        descriptionRaw: "", descriptionShop: "", descriptionFb: "", descriptionIg: "", usp: "",
        rawPhotos: [], packshotId: "", driveFolderId: "", voiceNoteId: "", transcription: "",
        status: "zarejestrowany", needsReview: false, reviewFields: [], aiError: "",
        createdAt: teraz, updatedAt: teraz, createdBy: u.nazwa,
      };
      dopisz_("PRODUKTY", rekord);
      return rekord;
    });

    // Pliki poza blokadą (to trwa najdłużej)
    var folder = folderProduktu_(s, p);
    var zdjecia = (d.photos || []).map(function (f, i) {
      var nazwa = p.productId + "_RAW_" + ("0" + (i + 1)).slice(-2) + rozszerzenie_(f.contentType, "jpg");
      return zapiszPlik_(folder, nazwa, f).getId();
    });
    var glos = d.voiceNote
      ? zapiszPlik_(folder, p.productId + "_VOICE" + rozszerzenie_(d.voiceNote.contentType, "m4a"), d.voiceNote).getId()
      : "";

    zmien_("PRODUKTY", p.id, {
      rawPhotos: zdjecia, voiceNoteId: glos, driveFolderId: folder.getId(),
      status: glos || zdjecia.length ? "w_trakcie_obrobki" : "do_uzupelnienia",
      updatedAt: new Date().toISOString(),
    });
    loguj_(u, "zarejestrowano produkt", "PRODUKTY", p.id, "Symbol " + p.productId + " · " + s.entity);
    return { id: p.id, productId: p.productId, ean: p.ean };
  },

  "products.processAI": function (d, u) {
    return przetworzProdukt_(d.productId, u.nazwa);
  },

  "products.update": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var pola = ["name", "category", "origin", "dimensions", "material", "descriptionRaw", "usp",
      "descriptionShop", "descriptionFb", "descriptionIg", "weight"];
    var zm = {};
    pola.forEach(function (k) { if (d[k] !== undefined && d[k] !== null) zm[k] = d[k]; });
    if (d.purchaseCost !== undefined) zm.purchaseCost = num_(d.purchaseCost);
    if (d.suggestedPrice !== undefined) zm.suggestedPrice = num_(d.suggestedPrice);
    if (d.quantity !== undefined) zm.quantity = parseInt(d.quantity, 10) || 1;
    var nowy = Object.assign({}, p, zm);
    zm.marginPercent = marza_(nowy.purchaseCost, nowy.suggestedPrice);
    var braki = brakujacePola_(nowy);
    zm.reviewFields = braki;
    zm.needsReview = braki.length > 0;
    if (["zarejestrowany", "do_uzupelnienia", "gotowy"].indexOf(p.status) >= 0) {
      zm.status = braki.length ? "do_uzupelnienia" : "gotowy";
    }
    zm.updatedAt = new Date().toISOString();
    zmien_("PRODUKTY", p.id, zm);
    loguj_(u, "zmieniono produkt", "PRODUKTY", p.id, Object.keys(zm).join(", "));
    return { ok: true, stillMissing: braki };
  },

  "products.setStatus": function (d, u) {
    zmien_("PRODUKTY", d.id, { status: d.status, updatedAt: new Date().toISOString() });
    loguj_(u, "status " + d.status, "PRODUKTY", d.id, "");
    return { ok: true };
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
      zrzut = zapiszPlik_(folder, "zgloszenie_" + Date.now() + ".png", d.screenshot).getId();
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
  "products.printLabel": function (d, u) {
    var p = znajdz_("PRODUKTY", d.id);
    if (!p) throw new Error("Produkt nie istnieje");
    var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
    if (!id) throw new Error("Brak MAGAZYN_ARKUSZ_ID we Właściwościach skryptu");
    var kod = d.useGtin && p.gtin ? p.gtin : p.ean;
    if (!kod) throw new Error("Produkt nie ma kodu");
    var ilosc = Math.max(1, Math.min(99, parseInt(d.qty, 10) || parseInt(p.quantity, 10) || 1));
    var zlecenie = zablokuj_(function () {
      var ss = SpreadsheetApp.openById(id);
      var sh = ss.getSheetByName(DRUK_KARTA);
      if (!sh) {
        sh = ss.insertSheet(DRUK_KARTA);
        sh.getRange(1, 1, 1, DRUK_KOLUMNY.length).setValues([DRUK_KOLUMNY]).setFontWeight("bold");
        sh.setFrozenRows(1);
      }
      var nag = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (v) { return String(v).trim(); });
      var zid = "MP-" + p.productId + "-" + Utilities.formatDate(new Date(), "Europe/Warsaw", "yyMMddHHmmss");
      var w = { ID: zid, Data: new Date(), Kto: u.nazwa, Symbol: p.productId, Nazwa: p.name || "", Kod: "'" + kod,
        Ilosc: ilosc, Zrodlo: "Manager Products", Status: "Oczekuje", Wydrukowano: "" };
      sh.appendRow(nag.map(function (k) { return w[k] !== undefined ? w[k] : ""; }));
      return zid;
    });
    zmien_("PRODUKTY", p.id, { printedAt: new Date().toISOString() });
    loguj_(u, "zlecono druk etykiety", "PRODUKTY", p.id, kod + " × " + ilosc);
    return { id: zlecenie, code: kod, qty: ilosc };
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
      var po = {};
      czytaj_("PRODUKTY").forEach(function (p) { if (p.productId) po[String(p.productId)] = p; });
      var nowe = [], zmiany = 0, pominiete = 0, nastId = nastepneId_("PRODUKTY"), paczka = {};
      var teraz = new Date().toISOString();
      rows.forEach(function (r) {
        var sku = String(r.sku || "").trim();
        if (!sku) { pominiete++; return; }
        var ean = /^1234567\d{6}$/.test(r.gtin || "") ? r.gtin : "";
        var gtin = r.gtin && !ean ? r.gtin : "";
        var ist = po[sku];
        if (ist) {
          var zm = { wooId: String(r.wooId || "") };
          if (!ist.ean && ean) zm.ean = ean;
          if (!ist.gtin && gtin) zm.gtin = gtin;
          if (!ist.name && r.name) zm.name = r.name;
          if (!ist.category && r.category) zm.category = r.category;
          if (!(ist.imageUrls || []).length && (r.images || []).length) zm.imageUrls = r.images;
          paczka[ist.id] = zm;
          zmiany++;
          return;
        }
        var p = {
          id: nastId++, shipmentId: "", productId: sku, ean: ean, gtin: gtin, entity: d.entity || "OFI",
          name: r.name || "", category: r.category || "", suggestedPrice: num_(r.price), quantity: parseInt(r.stock, 10) || 1,
          status: r.status === "1" ? "opublikowany" : "gotowy", needsReview: false, reviewFields: [],
          rawPhotos: [], imageUrls: r.images || [], wooId: String(r.wooId || ""), source: "woo",
          createdAt: teraz, updatedAt: teraz, createdBy: u.nazwa,
        };
        po[sku] = p;
        nowe.push(p);
      });
      zmienWiele_("PRODUKTY", paczka);
      if (nowe.length) dopiszWiele_("PRODUKTY", nowe);
      loguj_(u, "import WooCommerce", "PRODUKTY", "", nowe.length + " nowych, " + zmiany + " dopasowanych");
      return { added: nowe.length, matched: zmiany, skipped: pominiete };
    });
  },

  // ─── Ustawienia ───
  "settings.get": function () {
    var o = {};
    czytaj_("USTAWIENIA").forEach(function (r) { o[r.klucz] = r.wartosc; });
    o.categories = kategorie_();
    o.ai = {
      transkrypcja: !!wlasciwosc_("OPENAI_KEY"),
      tekst: !!(wlasciwosc_("ANTHROPIC_KEY") || wlasciwosc_("OPENAI_KEY")),
      packshot: !!wlasciwosc_("PHOTOROOM_KEY"),
      magazyn: !!wlasciwosc_("MAGAZYN_ARKUSZ_ID"),
    };
    return o;
  },
};

// ═══════════════════════════════════════════════════════════════════════════
// Arkusz – odczyt i zapis
// ═══════════════════════════════════════════════════════════════════════════
function kategorie_() {
  var k = czytaj_("KATEGORIE").filter(function (r) { return String(r.aktywna).toUpperCase() !== "NIE" && r.sciezka; })
    .map(function (r) { return String(r.sciezka).trim(); });
  return k.length ? k : DOMYSLNE_KATEGORIE;
}

function arkusz_() {
  var id = wlasciwosc_("ARKUSZ_ID");
  if (!id) throw new Error("Brak ARKUSZ_ID – uruchom funkcję instaluj w edytorze skryptu");
  return SpreadsheetApp.openById(id);
}

function karta_(nazwa) {
  var sh = arkusz_().getSheetByName(nazwa);
  if (!sh) throw new Error("Brak karty " + nazwa + " – uruchom instaluj");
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

function zKomorki_(k, v) {
  if (KOLUMNY_JSON[k]) { try { return v ? JSON.parse(v) : []; } catch (e) { return []; } }
  if (KOLUMNY_LICZBOWE[k]) return v === "" ? null : Number(v);
  if (k === "needsReview") return v === true || v === "TRUE" || v === "true";
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? "" : String(v);
}

function doKomorki_(k, v) {
  if (KOLUMNY_JSON[k]) return JSON.stringify(v || []);
  if (v === null || v === undefined) return "";
  if (k === "needsReview") return !!v;
  // Kody i symbole jako tekst, żeby arkusz nie zjadał zer i nie robił 1,23E+12
  if (k === "gtin" || k === "ean" || k === "productId") return v === "" ? "" : "'" + v;
  return v;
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
  var tekstowe = ["gtin", "ean", "productId"].map(function (k) { return nag.indexOf(k); }).filter(function (c) { return c >= 0; });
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
 * Następny wolny Symbol: największy zajęty + 1, jak w generatorze etykiet.
 * Zajęte = produkty w tym arkuszu + licznik OSTATNI_SYMBOL + kartoteki ST_OFI i ST_INCO
 * z arkusza magazynu (jeśli podano MAGAZYN_ARKUSZ_ID). Wołać pod blokadą.
 */
function nadajSymbol_() {
  var max = parseInt(wlasciwosc_("OSTATNI_SYMBOL") || "0", 10);
  czytaj_("PRODUKTY").forEach(function (p) {
    var n = parseInt(p.productId, 10);
    if (n > max && n <= SYMBOL_MAX) max = n;
  });
  zajeteWMagazynie_().forEach(function (n) { if (n > max) max = n; });
  var nr = max + 1;
  if (nr > SYMBOL_MAX) throw new Error("Wyczerpany zakres Symboli 1–" + SYMBOL_MAX);
  PropertiesService.getScriptProperties().setProperty("OSTATNI_SYMBOL", String(nr));
  return nr;
}

function zajeteWMagazynie_() {
  var id = wlasciwosc_("MAGAZYN_ARKUSZ_ID");
  if (!id) return [];
  var cache = CacheService.getScriptCache();
  var c = cache.get("zajeteMagazyn");
  if (c) return JSON.parse(c);
  var out = [];
  var ss = SpreadsheetApp.openById(id);
  ["ST_OFI", "ST_INCO"].forEach(function (nazwa) {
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
  cache.put("zajeteMagazyn", JSON.stringify(out), 300);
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

function folderProduktu_(s, p) {
  var dostawy = podfolder_(folderGlowny_(), "Dostawy");
  var fd;
  if (s.driveFolderId) {
    try { fd = DriveApp.getFolderById(s.driveFolderId); } catch (e) { fd = null; }
  }
  if (!fd) {
    fd = podfolder_(dostawy, "D" + s.id + " " + s.name + " (" + s.entity + ")");
    zmien_("DOSTAWY", s.id, { driveFolderId: fd.getId() });
  }
  return podfolder_(fd, p.productId + (p.name ? " " + p.name : ""));
}

function zapiszPlik_(folder, nazwa, f) {
  var blob = Utilities.newBlob(Utilities.base64Decode(f.contentBase64), f.contentType || "application/octet-stream", nazwa);
  var plik = folder.createFile(blob);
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
  var ust = AKCJE["settings.get"]();
  var zm = { aiError: "" };
  var bledy = [];

  // 1. Transkrypcja
  var tekst = p.transcription;
  if (!tekst && p.voiceNoteId) {
    try { tekst = transkrybuj_(DriveApp.getFileById(p.voiceNoteId).getBlob()); zm.transcription = tekst; }
    catch (e) { bledy.push("transkrypcja: " + e.message); }
  }

  // 2. Ekstrakcja danych (ręczne dane mają pierwszeństwo)
  var dane = {};
  if (tekst) {
    try { dane = wyciagnijDane_(tekst, ust.categories); }
    catch (e) { bledy.push("ekstrakcja: " + e.message); }
  }
  ["name", "category", "origin", "dimensions", "material", "descriptionRaw", "usp"].forEach(function (k) {
    if (!p[k] && dane[k]) zm[k] = dane[k];
  });
  if (!p.weight && dane.weight) zm.weight = dane.weight;
  if (!p.purchaseCost && dane.purchaseCost) zm.purchaseCost = num_(dane.purchaseCost);
  if (!p.suggestedPrice && dane.suggestedPrice) zm.suggestedPrice = num_(dane.suggestedPrice);
  if ((!p.quantity || p.quantity === 1) && dane.quantity > 1) zm.quantity = dane.quantity;
  if (dane.purchaseCurrency) zm.purchaseCurrency = dane.purchaseCurrency;
  if (zm.category && ust.categories.indexOf(zm.category) < 0) delete zm.category; // tylko ścieżki z drzewa

  var nowy = Object.assign({}, p, zm);
  zm.marginPercent = marza_(nowy.purchaseCost, nowy.suggestedPrice);
  var braki = brakujacePola_(nowy);

  // 3. Opisy (gdy są podstawy: nazwa albo cechy)
  if ((nowy.name || nowy.descriptionRaw) && !p.descriptionShop) {
    try {
      var op = generujOpisy_(nowy, ust);
      zm.descriptionShop = op.shop || ""; zm.descriptionFb = op.fb || ""; zm.descriptionIg = op.ig || "";
    } catch (e) { bledy.push("opisy: " + e.message); }
  }

  // 4. Packshot
  if (!p.packshotId && wlasciwosc_("PHOTOROOM_KEY") && (p.rawPhotos || []).length) {
    try {
      var zdj = DriveApp.getFileById(p.rawPhotos[0]);
      var png = packshot_(zdj.getBlob()).setName(p.productId + "_PACKSHOT.png");
      var plik = DriveApp.getFolderById(p.driveFolderId).createFile(png);
      try { plik.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) { /* */ }
      zm.packshotId = plik.getId();
    } catch (e) { bledy.push("packshot: " + e.message); }
  }

  zm.reviewFields = braki;
  zm.needsReview = braki.length > 0;
  zm.status = braki.length ? "do_uzupelnienia" : "gotowy";
  zm.aiError = bledy.join(" | ");
  zm.updatedAt = new Date().toISOString();
  zmien_("PRODUKTY", p.id, zm);
  loguj_({ nazwa: kto || "system" }, "AI przetworzył produkt", "PRODUKTY", p.id, zm.aiError || "ok");
  return { transcription: tekst || "", extracted: dane, missingFields: braki, errors: bledy };
}

/** Wyzwalacz czasowy (co minutę): przetwarza produkty czekające na AI. */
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
}

function transkrybuj_(blob) {
  var klucz = wlasciwosc_("OPENAI_KEY");
  if (!klucz) throw new Error("brak OPENAI_KEY");
  var r = UrlFetchApp.fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "post",
    headers: { Authorization: "Bearer " + klucz },
    payload: { file: blob, model: wlasciwosc_("MODEL_TRANSKRYPCJA") || "whisper-1", language: "pl" },
    muteHttpExceptions: true,
  });
  if (r.getResponseCode() !== 200) throw new Error("OpenAI " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).text;
}

function wyciagnijDane_(tekst, kategorie) {
  var prompt =
    "Jesteś asystentem katalogowania produktów sklepu z rękodziełem z Ameryki Południowej.\n" +
    "Z transkrypcji głosówki wyciągnij dane produktu. Pomiń pola, których nie ma w tekście – nie zgaduj.\n" +
    "Kategoria (pole category) to dokładnie jedna ścieżka z listy, najgłębsza pasująca, albo pomiń pole:\n" + kategorie.join("\n") + "\n" +
    "Wymiary w formacie \"dł. x szer. x wys. cm\" albo \"45 cm\". Ceny jako liczby. Waga w kg.\n" +
    "Zwróć wyłącznie JSON z polami: name, category, origin, dimensions, weight, material, " +
    "purchaseCost, purchaseCurrency, suggestedPrice, quantity, descriptionRaw, usp.\n\n" +
    "Transkrypcja:\n\"\"\"\n" + tekst + "\n\"\"\"";
  return parsujJson_(llm_(prompt));
}

function generujOpisy_(p, ust) {
  var prompt =
    "Napisz po polsku trzy opisy produktu marki OneRiver (rękodzieło i produkty z Ameryki Południowej).\n" +
    "Tone of voice: " + (ust.tonGlosu || "") + "\nGrupa docelowa: " + (ust.grupaDocelowa || "") + "\n" +
    (ust.zakazaneSlowa ? "Nie używaj słów: " + ust.zakazaneSlowa + "\n" : "") +
    "Nie wymyślaj faktów, których nie ma w danych.\n\nDane:\n" +
    JSON.stringify({ nazwa: p.name, kategoria: p.category, pochodzenie: p.origin, materiał: p.material,
      wymiary: p.dimensions, cechy: p.descriptionRaw, wyróżniki: p.usp }) +
    "\n\nZwróć wyłącznie JSON: {\"shop\": opis do sklepu 100–150 słów, SEO, " +
    "\"fb\": post na Facebook 50–80 słów z wezwaniem do działania, \"ig\": post na Instagram 30–50 słów z hashtagami}.";
  return parsujJson_(llm_(prompt));
}

function llm_(prompt) {
  var ka = wlasciwosc_("ANTHROPIC_KEY");
  if (ka) {
    var r = UrlFetchApp.fetch("https://api.anthropic.com/v1/messages", {
      method: "post", contentType: "application/json", muteHttpExceptions: true,
      headers: { "x-api-key": ka, "anthropic-version": "2023-06-01" },
      payload: JSON.stringify({
        model: wlasciwosc_("MODEL_TEKST") || "claude-sonnet-5-5",
        max_tokens: 2000,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (r.getResponseCode() !== 200) throw new Error("Anthropic " + r.getResponseCode() + ": " + r.getContentText().slice(0, 300));
    return JSON.parse(r.getContentText()).content.map(function (c) { return c.text || ""; }).join("");
  }
  var ko = wlasciwosc_("OPENAI_KEY");
  if (!ko) throw new Error("brak ANTHROPIC_KEY i OPENAI_KEY");
  var r2 = UrlFetchApp.fetch("https://api.openai.com/v1/chat/completions", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ko },
    payload: JSON.stringify({
      model: wlasciwosc_("MODEL_TEKST") || "gpt-4o-mini",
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

function packshot_(blob) {
  var r = UrlFetchApp.fetch("https://sdk.photoroom.com/v1/segment", {
    method: "post", muteHttpExceptions: true,
    headers: { "x-api-key": wlasciwosc_("PHOTOROOM_KEY") },
    payload: { image_file: blob, bg_color: "FFFFFF", format: "png" },
  });
  if (r.getResponseCode() !== 200) throw new Error("Photoroom " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  return r.getBlob();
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
