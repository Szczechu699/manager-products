/** Szablony etykiet – te same id co w generatorze OFI (kolumna „Etykieta” w DRUK_KOLEJKA). */
export type LabelRowType = "sku" | "kod" | "cena" | "lokalizacja" | "nazwa" | "wariant" | "tekst" | "pusty";
export type LabelRow = { typ: LabelRowType; t?: string };
export type LabelConfig = { szablon: string; kod: string; rzedy: LabelRow[] };

export const LABEL_TEMPLATES: { id: string; name: string; size: string; fixed: LabelRowType[]; options: number; codeChoice: boolean }[] = [
  { id: "produkt", name: "Standardowa – EAN-13 + SKU", size: "32 × 20 mm", fixed: [], options: 0, codeChoice: false },
  { id: "mini-poziom", name: "Mini pozioma – SKU + opcja + kod", size: "32 × 12 mm", fixed: ["sku"], options: 1, codeChoice: true },
  { id: "mini-pion-5", name: "Mini pionowa – 5 rzędów", size: "15 × 30 mm", fixed: ["sku", "kod"], options: 3, codeChoice: true },
  { id: "flaga-12", name: "Flaga na rurkę (taśma 12 mm)", size: "12 × 50 mm", fixed: ["sku", "kod"], options: 0, codeChoice: false },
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
  { id: "code128", name: "Kod kreskowy Code 128 (SKU)" },
  { id: "datamatrix", name: "Kod 2D DataMatrix (SKU)" },
  { id: "brak", name: "Bez kodu" },
];

const KEY = "mp-etykieta";
export function loadLabelPrefs(): { szablon: string; kod: string; opcje: LabelRow[] } {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { szablon: o.szablon || "produkt", kod: o.kod || "code128", opcje: Array.isArray(o.opcje) ? o.opcje : [] };
  } catch { return { szablon: "produkt", kod: "code128", opcje: [] }; }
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
  return { szablon, kod: t.codeChoice ? kod : "code128", rzedy };
}
