// Samosprawdzenie wierszy do Finansów z Kod.gs (bez Google): node scripts/check-finanse.cjs
const assert = require("node:assert/strict");
const src = require("node:fs").readFileSync(__dirname + "/../apps-script/Kod.gs", "utf8");
const props = { FINANSE_PODMIOT: "ofi" };
const urls = [];
const gs = new Function("Utilities", "PropertiesService", "CacheService", "UrlFetchApp", src + ";return { wierszeFinansow_ };")(
  { formatDate: (d) => d.toISOString().slice(0, 10), base64EncodeWebSafe: (s) => Buffer.from(s).toString("base64url") },
  { getScriptProperties: () => ({ getProperty: (k) => props[k] || null }) },
  { getScriptCache: () => ({ get: () => null, put() {} }) },
  { fetch: (u) => { urls.push(u); const b = /\/B\//.test(u); return { getResponseCode: () => (b ? 200 : 404), getContentText: () => JSON.stringify({ rates: [{ mid: 1.07, no: "50/B", effectiveDate: "2026-12-09" }] }) }; } },
);
const { rows, skipped } = gs.wierszeFinansow_(
  { uid: "p1", name: "Peru, XII", transportCost: "100", otherCost: "20,5", currency: "PLN", sentAt: "2026-12-20", transportPayment: "przelew" },
  [
    { name: "A", cost: "10", quantity: "2", currency: "PEN", boughtAt: "2026-12-10", shop: "Targ" },
    { name: "B", cost: "5", quantity: "1", currency: "PEN", boughtAt: "2026-12-10", shop: "targ ", driveFolderId: "F", payment: "gotówka" },
    { name: "C", cost: "7", quantity: "1", currency: "PEN", boughtAt: "2026-12-10", shop: "Targ", payment: "karta" },
  ],
  "Darius",
);
assert.equal(rows.length, 1, "tylko gotówka");
const r = rows[0];
assert.equal(r.kwota, 25);
assert.equal(r.kurs, 1.07, "kurs z tabeli B");
assert.equal(r.kwota_pln, 26.75);
assert.equal(r.konto, "");
assert.equal(r.status, "bez ruchu na koncie");
assert.equal(r.podmiot, "OFI");
assert.equal(r.tagi, "zakupy, Peru  XII");
assert.equal(r.zalacznik, "Zdjęcia zakupu | https://drive.google.com/drive/folders/F");
for (const k of ["id_pary", "podzial_id", "zrodlo_przychodu", "nr_dokumentu", "dowod", "budzet", "cel", "pozycja_budzetu"]) assert.ok(!(k in r), "bez kolumny " + k);
assert.equal(skipped.length, 2, "transport przelewem i zakup kartą pominięte");
assert.ok(urls.some((u) => u.includes("/B/PEN/")));
console.log("ok");
