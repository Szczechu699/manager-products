// Samosprawdzenie scalania zakupów z kolejką telefonu: node --experimental-strip-types scripts/check-purchases.ts
import assert from "node:assert/strict";
import { mergePending, totals } from "../src/lib/purchases.ts";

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
assert.deepEqual(m.parcels.find((p) => p.uid === "p-old-0001")!.items, [], "stara paczka bez przeniesionego zakupu");
assert.equal(m.parcels.find((p) => p.uid === "p-new-0001")!.status, "rozpakowana");
assert.equal(m.purchases.some((p) => p.uid === "cccccccc"), false, "usunięty zakup ukryty");
assert.equal(totals(m.purchases), "5 USD · 20 PEN");
console.log("ok");
