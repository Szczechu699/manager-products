// „Dane produktu” jak w WooCommerce: typ produktu i pola z zakładek Ogólne / Magazyn / Wysyłka / Powiązane.
// Zapisywane w jednej kolumnie JSON productData (cena, ilość, waga i wymiary zostają w swoich kolumnach).
/* eslint-disable @typescript-eslint/no-explicit-any */

export type ProductType = "simple" | "variable" | "grouped";

export interface ProductData {
  type?: ProductType;
  /** Zdjęcia produktu nadrzędnego wybrane ręcznie (id plików, pierwsze = główne). */
  parentPhotos?: string[];
  /** Koszt zakupu w walucie z kursem, np. „5 EUR × 4.4026 (NBP …)” – z linku do uzupełnień. */
  purchaseEur?: string;
  /** Uwagi wewnętrzne (nie idą do sklepu). */
  notes?: string;
  salePrice?: string;
  saleFrom?: string; // RRRR-MM-DD
  saleTo?: string;
  manageStock?: boolean; // domyślnie tak
  backorders?: "no" | "notify" | "yes";
  lowStock?: string;
  soldIndividually?: boolean;
  shippingClass?: string;
  hsCode?: string; // kod towarowy (CN/HS)
  customsCountry?: string; // kod kraju, np. PE
  customsDescription?: string;
  upsells?: string[]; // Symbole
  crossSells?: string[];
  grouped?: string[];
  variantAttrs?: string[]; // atrybuty używane do wariantów (jak „Używany do wariantów” w Woo)
  defaultVariant?: Record<string, string>;
  /** "parent" = SKU i EAN ma produkt nadrzędny, warianty bez kodów (21.12). Brak = kody mają warianty (decyzja 14.12). */
  codes?: "parent";
}

export const TYPE_LABELS: Record<ProductType, string> = {
  simple: "Prosty produkt",
  variable: "Produkt z wariantami",
  grouped: "Produkt grupowy",
};

/** Typ produktu: zapisany albo wyliczony (starsze produkty z wariantami = z wariantami). */
export function productType(p: any): ProductType {
  const t = p?.productData?.type;
  if (t === "simple" || t === "variable" || t === "grouped") return t;
  return Array.isArray(p?.variants) && p.variants.length ? "variable" : "simple";
}

/** Kraje pochodzenia (kod ISO do danych celnych WooCommerce). Najpierw kraje, z których zwykle są produkty. */
export const COUNTRIES: [string, string][] = [
  ["PE", "Peru"], ["CO", "Kolumbia"], ["BR", "Brazylia"], ["MX", "Meksyk"], ["EC", "Ekwador"], ["BO", "Boliwia"],
  ["GT", "Gwatemala"], ["VE", "Wenezuela"], ["AR", "Argentyna"], ["CL", "Chile"], ["PY", "Paragwaj"], ["UY", "Urugwaj"],
  ["PA", "Panama"], ["CR", "Kostaryka"], ["HN", "Honduras"], ["NI", "Nikaragua"], ["SV", "Salwador"], ["CU", "Kuba"],
  ["PL", "Polska"], ["ES", "Hiszpania"], ["PT", "Portugalia"], ["DE", "Niemcy"], ["FR", "Francja"], ["GB", "Wielka Brytania"],
  ["US", "Stany Zjednoczone"], ["IN", "Indie"], ["NP", "Nepal"], ["CN", "Chiny"], ["ID", "Indonezja"], ["TH", "Tajlandia"],
];

const byName = new Map(COUNTRIES.map(([c, n]) => [n.toLowerCase(), c]));
/** Kod kraju z nazwy w polu „Pochodzenie” (Meksyk → MX), gdy nie wybrano kraju celnego. */
export const countryCode = (name: string | undefined) => byName.get(String(name || "").trim().toLowerCase()) || "";

/** „10 x 5 x 3 cm” ↔ [10, 5, 3] (długość, szerokość, wysokość). */
export function splitDims(s: string | undefined): [string, string, string] {
  const m = String(s || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)(?:\s*x\s*(\d+(?:[.,]\d+)?))?/i);
  return m ? [m[1], m[2], m[3] || ""] : ["", "", ""];
}
export function joinDims(d: [string, string, string]): string {
  return d.some((x) => String(x).trim()) ? `${d.map((x) => String(x).trim() || "0").join(" x ")} cm` : "";
}

/** Produkt nadrzędny z wariantami: Symbol tylko jako techniczne SKU w WP, bez EAN – kody i etykiety mają warianty (zgł. 30). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const isVariableParent = (p: any) => !!p && p.productData?.type === "variable" && Array.isArray(p.variants) && p.variants.length > 0;
/** Rodzic z wariantami, który sam nie ma SKU ani EAN (kody mają warianty). */
export const parentWithoutCodes = (p: any) => isVariableParent(p) && p.productData?.codes !== "parent";
