// Eksport CSV w formacie sklepu oneriver.pl (kolumny jak w eksporcie WooCommerce po polsku),
// do importu w WooCommerce → Produkty → Import. Produkty trafiają jako szkice (Opublikowano = 0).
/* eslint-disable @typescript-eslint/no-explicit-any */
const HEADERS = [
  "Rodzaj", "SKU", "GTIN, UPC, EAN lub ISBN", "Nazwa", "Opublikowano", "Wyróżniony produkt?",
  "Widoczność w katalogu", "Krótki opis", "Opis", "Status podatku", "W magazynie?", "Stan magazynowy",
  "Sprzedawany pojedynczo?", "Waga (kg)", "Długość (cm)", "Szerokość (cm)", "Wysokość (cm)",
  "Włącz opinie klientów?", "Cena", "Kategorie", "Znaczniki", "Obrazki", "Kraj pochodzenia",
];

/** Publiczny adres zdjęcia z Dysku (plik udostępniony „każdy z linkiem”). */
export const publicImageUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;

const html = (t: string) =>
  /<(p|ul|ol|h\d|br)\b/i.test(String(t || "")) ? String(t) : String(t || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("\n");

export function productImages(p: any): string[] {
  return [
    ...(p.packshotId ? [publicImageUrl(p.packshotId)] : []),
    ...(p.detailPhotos || []).map(publicImageUrl),
    ...(p.rawPhotos || []).map(publicImageUrl),
    ...(p.imageUrls || []),
  ];
}

/** Atrybuty produktu (z Ustawień → Słowniki) jako pary nazwa/wartości; Kraj pochodzenia i Materiał także z pól. */
function attrPairs(p: any, skip: Set<string>): [string, string][] {
  const a: Record<string, string> = { ...(p.attributes || {}) };
  skip.forEach((n) => delete a[n]);
  if (!a["Kraj pochodzenia"] && p.origin) a["Kraj pochodzenia"] = p.origin;
  if (!a["Materiał"] && p.material) a["Materiał"] = p.material;
  return Object.entries(a).filter(([, v]) => v && String(v).trim()).map(([k, v]) => [k, String(v)]);
}

/** skip = nazwy atrybutów wewnętrznych (internalNames z dictionaries.ts), które nie idą do sklepu. */
export function buildWooCsv(products: any[], skip: Set<string> = new Set()) {
  const nAttr = Math.max(0, ...products.map((p) => attrPairs(p, skip).length));
  const attrHeaders: string[] = [];
  for (let i = 1; i <= nAttr; i++) attrHeaders.push(`Nazwa atrybutu ${i}`, `Wartości atrybutu ${i}`, `Atrybut ${i} widoczny`, `Atrybut ${i}: globalny`);
  const rows = products.map((p) => {
    const pairs = attrPairs(p, skip);
    const attrCells: string[] = [];
    for (let i = 0; i < nAttr; i++) {
      const pr = pairs[i];
      attrCells.push(pr ? pr[0] : "", pr ? pr[1] : "", pr ? "1" : "", pr ? "1" : "");
    }
    const dims = String(p.dimensions || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
    const qty = Number(p.quantity) || 1;
    return [
      "simple", p.productId, p.gtin || p.ean || "", p.name || p.productId, "0", "0", "visible",
      p.descriptionShort || p.usp || "", html(p.descriptionShop || p.descriptionRaw || ""), "taxable", "1", String(qty),
      qty === 1 ? "1" : "0", p.weight || "", dims?.[1] || "", dims?.[2] || "", dims?.[3] || "", "0",
      p.suggestedPrice || "", p.category || "", p.tags || "", productImages(p).join(", "), "", // Kraj pochodzenia (celny) – kod kraju, uzupełnia się w sklepie
      ...attrCells,
    ];
  });
  return [[...HEADERS, ...attrHeaders], ...rows].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
}

export function downloadText(text: string, filename: string, type = "text/csv") {
  const blob = new Blob(["﻿" + text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
