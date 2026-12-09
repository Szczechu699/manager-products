// Kalkulator wyceny: cena dla klienta z parametrów produktu (Ustawienia → Wycena).
// Cennik dla kategorii: stawka za rząd zależna od dwóch atrybutów (np. rodzaj × wielkość koralików),
// pomnożona przez atrybut liczbowy (np. liczba rzędów), plus stała dopłata, zaokrąglona w górę do końcówki.
// Zapis w karcie USTAWIENIA, klucz CENNIKI (JSON).

export interface PriceList {
  name: string;
  categories: string[]; // początki ścieżek kategorii
  attrA: string; // np. „Rodzaj koralików”
  attrB: string; // np. „Wielkość koralików” (puste = bez drugiego wymiaru)
  rowsAttr: string; // np. „Liczba rzędów” (puste = mnożnik 1)
  rates: Record<string, number>; // „Miyuki|Małe” → stawka za rząd
  base: number; // stała dopłata (zapięcie, robocizna)
  rounding: "" | "9" | "0"; // końcówka ceny: 9 → 79, 89…; 0 → pełne dziesiątki
  minMargin: number; // minimalny narzut na koszt zakupu w %, poniżej – ostrzeżenie
}

export const SETTINGS_KEY = "CENNIKI";

export const DEFAULT_LISTS: PriceList[] = [
  {
    name: "Bransoletki koralikowe",
    categories: ["Biżuteria > Bransoletki > Koralikowe"],
    attrA: "Rodzaj koralików",
    attrB: "Wielkość koralików",
    rowsAttr: "Liczba rzędów",
    rates: {},
    base: 0,
    rounding: "9",
    minMargin: 100,
  },
];

export function readLists(raw: unknown): PriceList[] {
  if (!raw) return DEFAULT_LISTS;
  try {
    const v = typeof raw === "string" ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? (v as PriceList[]) : DEFAULT_LISTS;
  } catch {
    return DEFAULT_LISTS;
  }
}

export const rateKey = (a: string, b: string) => `${a}|${b || ""}`;
const num = (v: unknown) => parseFloat(String(v ?? "").replace(",", "."));
const zl = (n: number) => `${Math.round(n * 100) / 100} zł`;

export function listFor(lists: PriceList[], category: string): PriceList | undefined {
  return lists.find((l) => l.categories.some((c) => category === c || category.startsWith(c + " > ")));
}

export function roundPrice(p: number, rounding: PriceList["rounding"]): number {
  if (!(p > 0)) return 0;
  if (rounding === "9") return Math.ceil((p - 9) / 10) * 10 + 9;
  if (rounding === "0") return Math.ceil(p / 10) * 10;
  return Math.ceil(p);
}

export interface Quote {
  list: PriceList;
  price?: number;
  explanation?: string;
  missing: string[]; // brakujące parametry produktu albo stawka
  margin?: number; // narzut na koszt w % (jak marginPercent)
  belowMin?: boolean;
}

/** Wycena produktu; undefined, gdy żaden cennik nie obejmuje kategorii. */
export function quote(lists: PriceList[], category: string, attrs: Record<string, string>, purchaseCost?: string | number): Quote | undefined {
  const list = listFor(lists, category || "");
  if (!list) return undefined;
  const a = (attrs[list.attrA] || "").trim();
  const b = list.attrB ? (attrs[list.attrB] || "").trim() : "";
  const missing: string[] = [];
  if (!a) missing.push(list.attrA);
  if (list.attrB && !b) missing.push(list.attrB);
  let rows = 1;
  if (list.rowsAttr) {
    rows = num(attrs[list.rowsAttr]);
    if (!(rows > 0)) missing.push(list.rowsAttr);
  }
  if (missing.length) return { list, missing };
  const rate = num(list.rates[rateKey(a, b)]);
  if (!(rate > 0)) return { list, missing: [`stawka „${[a, b].filter(Boolean).join(", ")}” w Ustawieniach → Wycena`] };
  const raw = rate * rows + (num(list.base) || 0);
  const price = roundPrice(raw, list.rounding);
  const parts = [`${[a, b].filter(Boolean).join(", ")}: ${zl(rate)}${list.rowsAttr ? ` × ${rows}` : ""}`];
  if (num(list.base) > 0) parts.push(`+ ${zl(num(list.base))}`);
  const cost = num(purchaseCost);
  const margin = cost > 0 ? Math.round(((price - cost) / cost) * 100) : undefined;
  return {
    list, price, missing,
    explanation: parts.join(" ") + (price !== raw ? ` = ${zl(raw)} → ${zl(price)}` : ""),
    margin,
    belowMin: margin !== undefined && list.minMargin > 0 && margin < list.minMargin,
  };
}
