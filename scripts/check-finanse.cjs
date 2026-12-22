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
    { uid: "zc", name: "C", cost: "7", quantity: "1", currency: "PEN", boughtAt: "2026-12-10", shop: "Targ", payment: "karta", paymentAccount: "Revolut PLN" },
  ],
  "Darius",
);
assert.equal(rows.length, 3, "gotówka zgrupowana (A+B), karta osobno, transport przelewem");
const g = rows.find((r) => r.sposob_platnosci === "gotówka");
assert.equal(g.kwota, 25);
assert.equal(g.kurs, 1.07, "kurs z tabeli B");
assert.equal(g.kwota_pln, 26.75);
assert.equal(g.status, "nowe");
assert.equal(g.podmiot, "OFI");
assert.equal(g.tagi, "zakupy, Peru XII");
assert.equal(g.paczka, "Peru XII");
assert.equal(g.konto_platnosci, "");
assert.equal(g.zalacznik, "Zdjęcia zakupu | https://drive.google.com/drive/folders/F");
const k = rows.find((r) => r.sposob_platnosci === "karta");
assert.equal(k.kwota, 7);
assert.equal(k.konto_platnosci, "Revolut PLN");
const t = rows.find((r) => r.id === "mp-paczka-p1");
assert.equal(t.sposob_platnosci, "przelew");
assert.equal(t.kwota, 120.5);
for (const r of rows) for (const x of ["konto", "typ", "transakcja_id", "uwagi_finanse", "status_mp"]) assert.ok(!(x in r), "bez kolumny " + x);
assert.equal(skipped.length, 0);
assert.ok(urls.some((u) => u.includes("/B/PEN/")));
console.log("ok");
