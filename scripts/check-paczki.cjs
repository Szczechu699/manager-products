// Samosprawdzenie paczki w paczce (bez pętli): node scripts/check-paczki.cjs
const assert = require("node:assert/strict");
const src = require("node:fs").readFileSync(__dirname + "/../apps-script/Kod.gs", "utf8");
const paczki = [{ uid: "A", parentUid: "" }, { uid: "B", parentUid: "A" }, { uid: "C", parentUid: "B" }, { uid: "X", status: "anulowana" }];
const gs = new Function("paczki", src + ";czytaj_ = function () { return paczki; }; return { rodzicPaczki_ };")(paczki);
assert.equal(gs.rodzicPaczki_("D", "C"), "C");
assert.equal(gs.rodzicPaczki_("C", ""), "", "wyjęta");
assert.throws(() => gs.rodzicPaczki_("A", "C"), /samej sobie/, "pętla A→C→B→A");
assert.throws(() => gs.rodzicPaczki_("A", "A"), /samej sobie/);
assert.throws(() => gs.rodzicPaczki_("D", "X"), /rodzica/, "usunięta paczka");
console.log("ok");
