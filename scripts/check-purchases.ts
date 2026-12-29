// Samosprawdzenie scalania zakupów z kolejką telefonu: node --experimental-strip-types scripts/check-purchases.ts
import assert from "node:assert/strict";
import { mergePending, totals, whereIs } from "../src/lib/purchases.ts";

const server = {
  purchases: [{ uid: "aaaaaaaa", name: "A", cost: "10", quantity: 2, currency: "PEN", parcelUid: "p-old-0001", createdAt: "2026-12-01" }],
  parcels: [{ uid: "p-old-0001", name: "Stara", items: ["aaaaaaaa"], createdAt: "2026-12-01" }],
};
const queue = [
  { akcja: "purchases.save", dane: { uid: "bbbbbbbb", name: "B", cost: "5", quantity: "1", currency: "usd", photos: [{ contentBase64: "x", contentType: "image/jpeg", name: "b.jpg" }], requestId: "r1", createdAt: "2026-12-02" } },
  { akcja: "parcels.save", dane: { uid: "p-new-0001", name: "Nowa", items: ["aaaaaaaa", "bbbbbbbb"], createdAt: "2026-12-03" } },
  { akcja: "parcels.unpack", dane: { uid: "p-new-0001", unpackedAt: "2026-12-20", unpackPlace: "ELSTERSKA" } },
  { akcja: "purchases.save", dane: { uid: "cccccccc", name: "C", status: "anulowany" } },
];
const m = mergePending(server, queue);
const by = (u: string) => m.purchases.find((p) => p.uid === u)!;
assert.equal(by("aaaaaaaa").parcelUid, "p-new-0001", "zakup przeniesiony do nowej paczki");
assert.equal(by("bbbbbbbb").pendingPhotos?.length, 1);
assert.equal((by("bbbbbbbb") as Record<string, unknown>).requestId, undefined);
assert.deepEqual(m.parcels.find((p) => p.uid === "p-old-0001")!.items, [], "stara paczka (w drodze) bez przeniesionego zakupu");
assert.equal(m.parcels.find((p) => p.uid === "p-new-0001")!.status, "rozpakowana");
assert.equal(m.purchases.some((p) => p.uid === "cccccccc"), false, "usunięty zakup ukryty");
assert.equal(totals(m.purchases), "5 USD · 20 PEN");
assert.equal(by("aaaaaaaa").location, "ELSTERSKA", "lokalizacja po rozpakowaniu");

// paczka w paczce, usuwanie, historia rozpakowanej paczki
const m2 = mergePending({
  purchases: [{ uid: "dddddddd", parcelUid: "p-in-00001", place: "Leticia" }, { uid: "eeeeeeee", parcelUid: "p-done-001", location: "Bogota" }],
  parcels: [{ uid: "p-in-00001", name: "Od Juana", parentUid: "p-out-0001", status: "w_drodze" }, { uid: "p-out-0001", name: "Duża", status: "rozpakowana", unpackPlace: "Bogota" },
    { uid: "p-done-001", name: "Stara", items: ["eeeeeeee"], status: "rozpakowana" }, { uid: "p-del-0001", name: "Test", status: "w_drodze" }],
}, [
  { akcja: "parcels.save", dane: { uid: "p-new-0002", name: "Do Polski", items: ["eeeeeeee"], fromPlace: "Bogota", toPlace: "Wrocław" } },
  { akcja: "parcels.delete", dane: { uid: "p-del-0001" } },
]);
const pm = new Map(m2.parcels.map((p) => [p.uid, p]));
assert.equal(whereIs(m2.purchases.find((p) => p.uid === "dddddddd")!, pm).text, "Bogota (w nieotwartej paczce „Od Juana”)");
assert.equal(whereIs(m2.purchases.find((p) => p.uid === "eeeeeeee")!, pm).transit, true, "przepakowany zakup znów w drodze");
assert.deepEqual(pm.get("p-done-001")!.items, ["eeeeeeee"], "rozpakowana paczka pamięta zawartość");
assert.equal(pm.has("p-del-0001"), false, "usunięta paczka znika");
console.log("ok");
