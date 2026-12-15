// Zlecenia do aplikacji Magazyn (16.12.2026): MP zapisuje zlecenie w karcie PACZKI_ZLEC arkusza Magazynu,
// a Magazyn robi z niego pliki .epp (PZ w OFI pod umowę, PW w INCO, RW w INCO) i wpisuje Status.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type Ruch = "PZ_OFI" | "PW_INCO" | "INCO_OFI";
export type Cel = "OFI" | "INCO";

export const RUCH_LABEL: Record<Ruch, string> = {
  PZ_OFI: "Nowy z paczki → PZ w OFI",
  PW_INCO: "Zostaje w INCO → PW w INCO",
  INCO_OFI: "Z Subiektu INCO → RW w INCO + PZ w OFI",
};

export const ZLEC_STATUS_COLOR: Record<string, string> = {
  Nowe: "bg-stone-100 text-stone-700",
  "W partii": "bg-blue-100 text-blue-700",
  "W Subiekcie": "bg-emerald-100 text-emerald-800",
  Odrzucone: "bg-red-100 text-red-700",
};

/** Stary Symbol z Subiekta INCO (import INCO albo „Przeniesienie produktu INCO→OFI” przy dodawaniu). */
export function incoSymbol(p: any): string {
  return String(p?.productData?.inco?.symbol || "");
}

/** Pozycje do zlecenia: produkt prosty = 1 pozycja, produkt z wariantami = każdy wariant z własnym SKU. */
export function orderLines(p: any): { key: string; p: any; v: any | null; symbol: string; name: string; qty: number }[] {
  const vs = Array.isArray(p.variants) ? p.variants.filter((v: any) => v && v.sku) : [];
  if (vs.length) {
    return vs.map((v: any) => ({
      key: `${p.id}:${v.sku}`, p, v, symbol: String(v.sku),
      name: `${p.name || ""} ${Object.values(v.values || {}).join(" ")}`.trim(), qty: Number(v.qty) || 1,
    }));
  }
  return [{ key: String(p.id), p, v: null, symbol: String(p.productId || ""), name: String(p.name || ""), qty: Number(p.quantity) || 1 }];
}

/**
 * Jaki ruch wynika z produktu i celu. Zwraca też powód, gdy zlecić się nie da.
 * - do OFI: ma stary Symbol N… albo stan w Subiekcie INCO → INCO_OFI; inaczej PZ_OFI (nowy z paczki);
 * - zostaje w INCO: PW_INCO, o ile go jeszcze nie ma w Subiekcie INCO.
 */
export function deriveRuch(p: any, v: any | null, cel: Cel): { ruch?: Ruch; error?: string; symbolInco?: string } {
  const symbol = String(v ? v.sku : p.productId || "");
  const stary = incoSymbol(p);
  if (!symbol || /^R\d+$/.test(symbol)) return { error: "brak Symbolu" };
  if (cel === "INCO") {
    if (p.inco && (p.inco.q ?? 0) > 0 && !v) return { error: "już jest w Subiekcie INCO ze stanem" };
    return { ruch: "PW_INCO", symbolInco: symbol };
  }
  if (/^N/i.test(symbol)) return { error: `Symbol ${symbol} z N zostaje w INCO – nadaj nowy Symbol (Import INCO → Ujednolicenie albo Zmień Symbol)` };
  if (p.ofi && !v) return { error: "już jest w Subiekcie OFI" };
  if (stary && stary.toUpperCase() !== symbol.toUpperCase()) return { ruch: "INCO_OFI", symbolInco: stary };
  if (p.inco && (p.inco.q ?? 0) > 0) return { ruch: "INCO_OFI", symbolInco: symbol };
  return { ruch: "PZ_OFI" };
}

/** Czy produkt może iść do WordPressa: jest w Subiekcie OFI albo jego zlecenie ma Status „W Subiekcie”. */
export function readyForShop(p: any): boolean {
  if (p.ofi) return true;
  if (p.zlec?.st === "W Subiekcie" && p.zlec.ofi) return true;
  const zv = p.zlecVar ? Object.values(p.zlecVar) : [];
  return zv.length > 0 && zv.every((z: any) => z.st === "W Subiekcie" && z.ofi);
}

export function fmtMoney(n: number | null | undefined, cur = "EUR") {
  if (n === null || n === undefined || isNaN(n)) return "—";
  return `${n.toLocaleString("pl-PL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
}
