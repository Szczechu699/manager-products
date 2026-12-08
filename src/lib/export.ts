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
  String(t || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("\n");

export function productImages(p: any): string[] {
  return [
    ...(p.packshotId ? [publicImageUrl(p.packshotId)] : []),
    ...(p.rawPhotos || []).map(publicImageUrl),
    ...(p.imageUrls || []),
  ];
}

export function buildWooCsv(products: any[]) {
  const rows = products.map((p) => {
    const dims = String(p.dimensions || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
    const qty = Number(p.quantity) || 1;
    return [
      "simple", p.productId, p.gtin || p.ean || "", p.name || p.productId, "0", "0", "visible",
      p.usp || "", html(p.descriptionShop || p.descriptionRaw || ""), "taxable", "1", String(qty),
      qty === 1 ? "1" : "0", p.weight || "", dims?.[1] || "", dims?.[2] || "", dims?.[3] || "", "0",
      p.suggestedPrice || "", p.category || "", p.tags || "", productImages(p).join(", "), p.origin || "",
    ];
  });
  return [HEADERS, ...rows].map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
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
