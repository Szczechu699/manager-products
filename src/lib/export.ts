// Eksport CSV w formacie importera produktów WooCommerce (Produkty → Import).
// SKU = Symbol (wspólny z Subiektem). GTIN tylko z puli GS1, kod wewnętrzny nie trafia do sklepu.
/* eslint-disable @typescript-eslint/no-explicit-any */
const HEADERS = [
  "Type", "SKU", "GTIN, UPC, EAN, or ISBN", "Name", "Published", "Short description", "Description",
  "Tax status", "In stock?", "Stock", "Sold individually?", "Weight (kg)", "Length (cm)", "Width (cm)",
  "Height (cm)", "Regular price", "Categories", "Images", "Meta: _mp_entity", "Meta: _mp_shipment",
];

const imageUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;

export function buildWooCsv(products: any[]) {
  const rows = products.map((p) => {
    const dims = String(p.dimensions || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
    const imgs = [p.packshotId, ...(p.rawPhotos || [])].filter(Boolean).map(imageUrl).join(", ");
    const qty = Number(p.quantity) || 1;
    return [
      "simple", p.productId, p.gtin || "", p.name || p.productId, "0", p.usp || "",
      p.descriptionShop || p.descriptionRaw || "", "taxable", "1", String(qty), qty === 1 ? "1" : "0",
      p.weight || "", dims?.[1] || "", dims?.[2] || "", dims?.[3] || "", p.suggestedPrice || "",
      p.category || "", imgs, p.entity || "", p.shipmentId || "",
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
