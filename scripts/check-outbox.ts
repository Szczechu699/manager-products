// Samosprawdzenie kolejności wysyłek: node --experimental-strip-types scripts/check-outbox.ts
import assert from "node:assert/strict";
import { hold, mustWait } from "../src/lib/outboxOrder.ts";

const held = new Set<string>();
hold({ uid: "zakup-A" }, held);
assert.equal(mustWait({ uid: "zakup-B" }, held), false, "niezależny wpis idzie dalej");
assert.equal(mustWait({ uid: "zakup-A" }, held), true, "nowsza zmiana tego samego zakupu czeka");
assert.equal(mustWait({ uid: "paczka-1", items: ["zakup-A"] }, held), true, "paczka z odrzuconym zakupem czeka");
assert.equal(mustWait({ shipmentId: 1 }, held), false, "rejestracja produktu bez uid idzie dalej");
console.log("ok");
