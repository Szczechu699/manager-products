// Samosprawdzenie zapisu rapé do karty ZAKUPY_PACZKI Magazynu (bez Google): node scripts/check-rape.cjs
const assert = require("node:assert/strict");
const src = require("node:fs").readFileSync(__dirname + "/../apps-script/Kod.gs", "utf8");
const NAG = ["ID_paczki", "Lp", "Data", "Kto", "Zrodlo", "Status", "ID_zamowienia", "ID_pozycji", "Symbol", "Rodzina", "Producent", "Ilosc_g", "Uwagi_MP", "ID_odbioru", "Ilosc_przyjeta_g", "Uwagi_Magazyn", "Zmiana"];
const rows = [NAG.slice(), ["MPP-20261229-0001", 1, "x", "y", "Manager Products", "Przyjeta", "ZAM-2026-0001", "ZAM-2026-0001/01", "", "", "", 100, "", "ODB-2026-0001", 98, "", ""]];
const sheet = {
  getDataRange: () => ({ getValues: () => rows.map((r) => r.slice()) }),
  getRange: (r, c) => ({ setValue: (v) => { rows[r - 1][c - 1] = v; } }),
  appendRow: (w) => rows.push(w.slice()),
};
const SpreadsheetApp = { openById: () => ({ getSheetByName: (n) => (n === "ZAKUPY_PACZKI" ? sheet : null) }) };
const gs = new Function("Utilities", "PropertiesService", "SpreadsheetApp", "LockService", src +
  ";zmien_ = function () {}; loguj_ = function () {}; return { rapeDoMagazynu_ };")(
  { formatDate: (d, tz, f) => (f === "yyyyMMdd" ? "20261229" : "2026-12-29 19:00") },
  { getScriptProperties: () => ({ getProperty: (k) => (k === "MAGAZYN_ARKUSZ_ID" ? "1L-clqS5X_XRaPDE-1DwayUtK77i09v5Vp7lpaRSxhms" : null) }) },
  SpreadsheetApp,
  { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
);
const u = { nazwa: "Darius" };
const line = (position, g, notes = "") => ({ position, g, notes, symbol: "RAPE_X", family: "APURINA", producer: "P" });
const pa = { id: 1, rape: [line("ZAM-2026-0001/02", 300, "worek 1"), line("ZAM-2026-0002/01", 150)] };
const r1 = gs.rapeDoMagazynu_(pa, u);
assert.equal(r1.magazynId, "MPP-20261229-0002", "kolejny numer dnia");
assert.equal(rows.length, 4);
const k = (n) => NAG.indexOf(n);
assert.equal(rows[2][k("Status")], "Nowa");
assert.equal(rows[2][k("Lp")], 1);
assert.equal(rows[2][k("ID_pozycji")], "'ZAM-2026-0001/02", "tekst");
assert.equal(rows[2][k("Ilosc_g")], 300, "liczba");
assert.equal(rows[2][k("Data")], "'2026-12-29 19:00");
// zmiana: waga pierwszej, druga usunięta, trzecia nowa
const pa2 = { id: 1, magazynId: r1.magazynId, rape: [line("ZAM-2026-0001/02", 288, "worek 1"), line("ZAM-2026-0003/01", 50)] };
rows[2][k("ID_pozycji")] = "ZAM-2026-0001/02"; rows[3][k("ID_pozycji")] = "ZAM-2026-0002/01"; // arkusz czyta tekst bez apostrofu
rows[2][k("ID_paczki")] = rows[3][k("ID_paczki")] = r1.magazynId;
gs.rapeDoMagazynu_(pa2, u);
assert.equal(rows[2][k("Ilosc_g")], 288);
assert.equal(rows[3][k("Status")], "Anulowana");
assert.equal(rows.length, 5);
assert.equal(rows[4][k("Lp")], 3);
assert.equal(rows[1][k("Status")], "Przyjeta", "cudzy wiersz bez zmian");
// paczka bez rapé – nic
assert.deepEqual(gs.rapeDoMagazynu_({ id: 2, rape: [] }, u), {});
console.log("ok");
