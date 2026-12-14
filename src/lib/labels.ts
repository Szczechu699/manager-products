/** Szablony etykiet – te same id co w generatorze OFI (kolumna „Etykieta” w DRUK_KOLEJKA). */
export type LabelRowType = "sku" | "kod" | "cena" | "lokalizacja" | "nazwa" | "wariant" | "tekst" | "pusty";
export type LabelRow = { typ: LabelRowType; t?: string };
export type LabelConfig = { szablon: string; kod: string; rzedy: LabelRow[] };

// Rolki w firmie: 32×20 (najmniejsza), 49×30, 99×149 (Zebra ZD220, 203 dpi).
export const LABEL_TEMPLATES: { id: string; name: string; size: string; fixed: LabelRowType[]; options: number; codeChoice: boolean }[] = [
  { id: "produkt", name: "Standardowa – EAN-13 + SKU", size: "32 × 20 mm", fixed: [], options: 0, codeChoice: false },
  { id: "mini-poziom", name: "Mała pozioma – SKU + opcja + kod", size: "32 × 20 mm", fixed: ["sku"], options: 1, codeChoice: true },
  { id: "mini-pion-5", name: "Mała pionowa – 5 rzędów", size: "32 × 20 mm (obrócona)", fixed: ["sku", "kod"], options: 3, codeChoice: true },
  { id: "srednia-49x30", name: "Średnia – SKU, kod + 3 opcje", size: "49 × 30 mm", fixed: ["sku", "kod"], options: 3, codeChoice: true },
];

export const OPTION_TYPES: { id: LabelRowType; name: string }[] = [
  { id: "pusty", name: "— nic —" },
  { id: "cena", name: "Cena" },
  { id: "lokalizacja", name: "Lokalizacja (nr opakowania)" },
  { id: "nazwa", name: "Nazwa produktu" },
  { id: "wariant", name: "Wariant (np. kolor / średnica)" },
  { id: "tekst", name: "Własny tekst" },
];

export const CODE_TYPES = [
  { id: "datamatrix", name: "Kod 2D DataMatrix (SKU)" },
  { id: "code128", name: "Kod kreskowy Code 128 (SKU)" },
  { id: "ean13", name: "EAN-13 (tylko 49 × 30)" },
  { id: "brak", name: "Bez kodu" },
];

const KEY = "mp-etykieta";
export function loadLabelPrefs(): { szablon: string; kod: string; opcje: LabelRow[] } {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { szablon: o.szablon || "produkt", kod: o.kod || "datamatrix", opcje: Array.isArray(o.opcje) ? o.opcje : [] };
  } catch { return { szablon: "produkt", kod: "datamatrix", opcje: [] }; }
}
export function saveLabelPrefs(p: { szablon: string; kod: string; opcje: LabelRow[] }) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* brak miejsca */ }
}

/** Rzędy etykiety: stałe rzędy szablonu + wybrane opcje (kod tylko gdy szablon go ma). */
export function buildLabel(szablon: string, kod: string, opcje: LabelRow[]): LabelConfig | undefined {
  const t = LABEL_TEMPLATES.find((x) => x.id === szablon);
  if (!t || t.id === "produkt") return undefined;
  const rzedy: LabelRow[] = t.fixed.map((typ) => ({ typ }));
  for (let i = 0; i < t.options; i++) rzedy.push(opcje[i] || { typ: "pusty" });
  if (t.id === "mini-poziom") rzedy.push({ typ: "kod" });
  // EAN-13 nie mieści się na 32 × 20 obok innych rzędów – tam zostaje DataMatrix
  const k = t.codeChoice ? (kod === "ean13" && t.id !== "srednia-49x30" ? "datamatrix" : kod) : "ean13";
  return { szablon, kod: k, rzedy };
}

/** Widok „5 pól” (szablon mini-pion-pola): etykieta 32 × 20 dzielona na 5 pól, w każdym SKU + jedna rzecz. Ilość = liczba pól. */
export const FIELD_THINGS: { id: string; name: string }[] = [
  { id: "cena", name: "Cena" },
  { id: "lokalizacja", name: "Lokalizacja (nr opakowania)" },
  { id: "nazwa", name: "Nazwa produktu" },
  { id: "wariant", name: "Wariant" },
  { id: "tekst", name: "Własny tekst" },
  { id: "kod", name: "Mały DataMatrix z SKU" },
  { id: "brak", name: "Samo SKU" },
];
