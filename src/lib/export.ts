// Eksport CSV w formacie sklepu oneriver.pl (kolumny jak w eksporcie WooCommerce po polsku),
// do importu w WooCommerce → Produkty → Import. Produkty trafiają jako szkice (Opublikowano = -1, szkic).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { countryCode, productType } from "@/lib/productData";

const HEADERS = [
  // „Type” i GTIN po angielsku: polskie nagłówki tych dwóch kolumn importer nie zawsze rozpoznaje
  "ID", "Type", "SKU", "GTIN, UPC, EAN, or ISBN", "Nazwa", "Opublikowano", "Wyróżniony produkt?",
  "Widoczność w katalogu", "Krótki opis", "Opis", "Status podatku", "W magazynie?", "Stan magazynowy",
  "Sprzedawany pojedynczo?", "Waga (kg)", "Długość (cm)", "Szerokość (cm)", "Wysokość (cm)",
  "Włącz opinie klientów?", "Cena", "Kategorie", "Znaczniki", "Obrazki", "Kraj pochodzenia", "Nadrzędny",
  // „Dane produktu” – nazwy kolumn z importera WooCommerce (angielskie nazwy importer rozpoznaje zawsze)
  "Sale price", "Date sale price starts", "Date sale price ends", "Backorders allowed?", "Low stock amount",
  "Shipping class", "Upsells", "Cross-sells", "Grouped products", "Commodity code (HS code)", "Customs description",
];

export interface Variant {
  values: Record<string, string>; photo?: string; qty?: number; price?: string | number; salePrice?: string | number;
  wooId?: string; // ID wariantu w WooCommerce (import z WP) – do aktualizacji w sklepie
  sku?: string; ean?: string; gtin?: string; // od 14.12 wariant ma własny Symbol (SKU) i EAN wewnętrzny, GS1 opcjonalnie
  productDimensions?: string; // wymiary wariantu do opisu (np. dł. 220 cm) – opis wariantu w sklepie
  weight?: string | number; dimensions?: string; // do wysyłki – puste = jak rodzic
}

/** Nazwy atrybutów, z których klient wybiera wariant (kolejność z pierwszego wariantu). */
export function variantAttrNames(variants: Variant[] | undefined): string[] {
  const names: string[] = [];
  (variants || []).forEach((v) => Object.keys(v.values || {}).forEach((k) => { if (!names.includes(k)) names.push(k); }));
  return names;
}

/** Publiczny adres zdjęcia z Dysku (plik udostępniony „każdy z linkiem”). */
export const publicImageUrl = (id: string) => `https://drive.google.com/uc?export=download&id=${id}`;

const slugify = (t: string) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "zdjecie";

/**
 * Adres zdjęcia z Dysku dla importera WooCommerce. Importer bierze nazwę pliku z końcówki adresu
 * i odrzuca adres bez rozszerzenia („Brak uprawnienia do przesyłania plików tego typu”).
 * Dlatego: serwer obrazów Google (lh3, plik w pełnym rozmiarze =s0) + nazwa z rozszerzeniem po „#/”.
 * Część po # nie jest wysyłana do serwera – służy tylko jako nazwa pliku w WordPressie.
 */
export const wooImageUrl = (id: string, name: string, ext: "jpg" | "webp") =>
  `https://lh3.googleusercontent.com/d/${id}=s0#/${slugify(name)}.${ext}`;

const html = (t: string) =>
  /<(p|ul|ol|h\d|br)\b/i.test(String(t || "")) ? String(t) : String(t || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("\n");

/** Adres zdjęcia do sklepu: wersja WebP (productData.webImages), a gdy jej nie ma – oryginał z Dysku. */
const shopUrl = (p: any, id: string, label = "") => {
  const web = p?.productData?.webImages?.[id];
  const name = String(p?.name || "produkt");
  const sym = p?.productId && !name.includes(String(p.productId)) ? `-${p.productId}` : "";
  return wooImageUrl(web || id, `${name}${sym}${label ? "-" + label : ""}`, web ? "webp" : "jpg");
};

/**
 * Zdjęcia rodzica: produkt z wariantami NIE dostaje zdjęć wariantów do galerii –
 * każde z nich jest tylko przy swoim wariancie i pokazuje się po wyborze w sklepie.
 * Gdy poza zdjęciami wariantów nic nie ma, rodzic bierze pierwsze z nich jako główne.
 * productData.parentPhotos (wybrane w Edytuj) zastępuje to automatyczne dobieranie.
 */
// Woo przypisuje tylko ostatni poziom ścieżki „A > B > C”, więc podajemy wszystkie poziomy drzewa.
export function categoryCell(category: string): string {
  const parts = String(category || "").split(">").map((x) => x.trim()).filter(Boolean);
  return parts.map((_, i) => parts.slice(0, i + 1).map((x) => x.replace(/,/g, "\\,")).join(" > ")).join(", ");
}

export function productImages(p: any): string[] {
  let n = 0;
  const url = (id: string) => shopUrl(p, id, String(++n).padStart(2, "0"));
  const variantPhotos = new Set<string>(
    productType(p) === "variable" ? (p.variants || []).map((v: any) => v?.photo).filter(Boolean).map(String) : [],
  );
  // Zdjęcia rodzica wybrane ręcznie (zgł. 36) – mogą być też zdjęciami wariantów
  const chosen: string[] = productType(p) === "variable" && Array.isArray(p.productData?.parentPhotos) ? p.productData.parentPhotos.filter(Boolean).map(String) : [];
  let own = chosen.length ? chosen
    : [p.packshotId, ...(p.detailPhotos || []), ...(p.rawPhotos || [])].filter(Boolean).map(String).filter((id) => !variantPhotos.has(id));
  if (!own.length && variantPhotos.size) own = [[...variantPhotos][0]];
  return [
    ...own.map(url),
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

/**
 * Atrybuty do CSV: najpierw wariantowe (wszystkie wartości po przecinku), potem pozostałe.
 * Wiersze wariantów używają tych samych numerów atrybutów co produkt nadrzędny.
 */
function exportAttrs(p: any, skip: Set<string>): { pairs: [string, string][]; variantNames: string[] } {
  const variants: Variant[] = productType(p) === "variable" ? (p.variants || []).filter((v: Variant) => v && Object.keys(v.values || {}).length) : [];
  const used = variantAttrNames(variants);
  // Kolejność jak w „do wariantów” (Dane produktu → Atrybuty), potem pozostałe
  const variantNames = [...(p.productData?.variantAttrs || []).filter((n: string) => used.includes(n)), ...used.filter((n) => !(p.productData?.variantAttrs || []).includes(n))];
  const vPairs: [string, string][] = variantNames.map((n) => [n, [...new Set(variants.map((v) => v.values[n]).filter(Boolean))].join(", ")]);
  const rest = attrPairs(p, skip).filter(([k]) => !variantNames.includes(k));
  return { pairs: [...vPairs, ...rest], variantNames };
}

/** Opis celny: WooCommerce przyjmuje zwykły tekst do 35 znaków (bez emoji i znaków specjalnych) – skracamy na granicy słowa. */
export function customsText(t: unknown): string {
  const s = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L")
    .replace(/[^A-Za-z0-9 ,.-]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length <= 35) return s;
  const cut = s.slice(0, 36), sp = cut.lastIndexOf(" ");
  return (sp > 10 ? cut.slice(0, sp) : s.slice(0, 35)).replace(/[ ,.-]+$/, "");
}

/** Znacznik rodzica z wariantami w aplikacji („R” + id) – to nie jest SKU. */
export const isParentMarker = (s: unknown) => /^R\d+$/.test(String(s || ""));
/** ID rodzica do CSV: prawdziwe ID z WooCommerce albo stały numer zastępczy (970000000 + id w aplikacji). */
const parentWooId = (p: any) => (/^\d+$/.test(String(p.wooId || "")) ? Number(p.wooId) : 970000000 + Number(p.id));

const variantLabel = (v: Variant, names: string[]) => names.map((n) => v.values[n]).filter(Boolean).join(", ");

/** skip = nazwy atrybutów wewnętrznych (internalNames z dictionaries.ts), które nie idą do sklepu. */
export function buildWooCsv(products: any[], skip: Set<string> = new Set()) {
  const { head, rows } = wooTable(products, skip);
  return toCsv(head, rows);
}

const q = (c: unknown) => `"${String(c ?? "").replace(/"/g, '""')}"`;
// Nagłówki bez cudzysłowów (chyba że mają przecinek): po znaku BOM importer czytał pierwszy nagłówek razem z cudzysłowem
const toCsv = (head: string[], rows: string[][]) =>
  [head.map((h) => (/[",]/.test(h) ? q(h) : h)).join(","), ...rows.map((r) => r.map(q).join(","))].join("\n");

/**
 * Grupy kolumn do aktualizacji istniejących produktów (importer WooCommerce: „Aktualizuj istniejące produkty”).
 * Dopasowanie po ID z WooCommerce (produkt i wariant z importu WP), a bez ID – po SKU.
 */
export const UPDATE_GROUPS: { key: string; label: string; match: (h: string) => boolean }[] = [
  { key: "nazwa", label: "Nazwa", match: (h) => h === "Nazwa" },
  { key: "opisy", label: "Opisy (krótki i pełny)", match: (h) => h === "Krótki opis" || h === "Opis" },
  { key: "atrybuty", label: "Atrybuty", match: (h) => /^(Nazwa atrybutu|Wartości atrybutu|Atrybut \d|Attribute \d)/.test(h) },
  { key: "zdjecia", label: "Zdjęcia", match: (h) => h === "Obrazki" },
  { key: "ceny", label: "Ceny i promocje", match: (h) => ["Cena", "Sale price", "Date sale price starts", "Date sale price ends"].includes(h) },
  { key: "kategorie", label: "Kategorie i znaczniki", match: (h) => h === "Kategorie" || h === "Znaczniki" },
  { key: "wysylka", label: "Waga, wymiary, klasa wysyłkowa", match: (h) => ["Waga (kg)", "Długość (cm)", "Szerokość (cm)", "Wysokość (cm)", "Shipping class"].includes(h) },
  { key: "ean", label: "EAN (GTIN)", match: (h) => h === "GTIN, UPC, EAN, or ISBN" },
  { key: "celne", label: "Dane celne", match: (h) => ["Kraj pochodzenia", "Commodity code (HS code)", "Customs description"].includes(h) },
];

/**
 * CSV do aktualizacji produktów, które już są w sklepie: ID z WooCommerce i SKU + tylko wybrane kolumny.
 * Bez stanów, statusu publikacji i typu (stany prowadzi Subiekt/OmniSync). Wiersz z ID z WP importer dopasowuje po ID,
 * więc SKU z aplikacji ZASTĘPUJE stare SKU w sklepie (np. wariant dodany tylko w WP dostaje Symbol z Subiekta).
 * Wiersz bez ID dopasowuje po SKU; bez ID i bez SKU – pomijany.
 */
export function buildWooUpdateCsv(products: any[], skip: Set<string>, groups: Set<string>) {
  const { head, rows } = wooTable(products, skip, true);
  const sku = head.indexOf("SKU"), idc = head.indexOf("ID");
  // ID tylko prawdziwe (z importu WP), nie numer zastępczy 970000000+ z eksportu nowych produktów
  const realId = (r: string[]) => /^\d+$/.test(r[idc] || "") && Number(r[idc]) < 970000000;
  const keep = head.map((h, i) => i === sku || i === idc || UPDATE_GROUPS.some((g) => groups.has(g.key) && g.match(h)) ? i : -1).filter((i) => i >= 0);
  // Warianty: po ID z WP, a bez niego po własnym SKU; bez obu – pomijane
  const out = rows.filter((r) => String(r[sku] || "").trim() || realId(r)).map((r) => keep.map((i) => (i === idc && !realId(r) ? "" : r[i])));
  return { csv: toCsv(keep.map((i) => head[i]), out), count: out.length, skipped: products.length - out.length };
}

/** update = CSV do aktualizacji: w kolumnie ID prawdziwe ID z WooCommerce produktu i wariantów (gdy są znane). */
function wooTable(products: any[], skip: Set<string>, update = false): { head: string[]; rows: string[][] } {
  const nAttr = Math.max(0, ...products.map((p) => exportAttrs(p, skip).pairs.length));
  const attrHeaders: string[] = [];
  for (let i = 1; i <= nAttr; i++) attrHeaders.push(`Nazwa atrybutu ${i}`, `Wartości atrybutu ${i}`, `Atrybut ${i} widoczny`, `Atrybut ${i}: globalny`, `Attribute ${i} default`);
  const rows: string[][] = [];
  products.forEach((p) => {
    const { pairs, variantNames } = exportAttrs(p, skip);
    const pd = p.productData || {};
    const type = productType(p);
    const variants: Variant[] = variantNames.length ? (p.variants || []).filter((v: Variant) => Object.keys(v.values || {}).length) : [];
    const isVariable = variants.length > 0;
    const def: Record<string, string> = pd.defaultVariant || {};
    const attrCells: string[] = [];
    for (let i = 0; i < nAttr; i++) {
      const pr = pairs[i];
      attrCells.push(pr ? pr[0] : "", pr ? pr[1] : "", pr ? "1" : "", pr ? "1" : "", pr && isVariable && variantNames.includes(pr[0]) ? def[pr[0]] || "" : "");
    }
    const manage = pd.manageStock !== false;
    const backorders = pd.backorders === "yes" ? "1" : pd.backorders === "notify" ? "notify" : "0";
    const list = (a: string[] | undefined) => (a || []).join(", ");
    const extra = (sale: string, from: string, to: string) => [
      sale, sale ? from : "", sale ? to : "", manage ? backorders : "", manage ? pd.lowStock || "" : "",
      pd.shippingClass || "", list(pd.upsells), list(pd.crossSells), type === "grouped" ? list(pd.grouped) : "",
      pd.hsCode || "", customsText(pd.customsDescription),
    ];
    const dims = String(p.dimensions || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
    const qty = isVariable ? variants.reduce((a, v) => a + (Number(v.qty) || 0), 0) : Number(p.quantity) || 1;
    const soldInd = pd.soldIndividually !== undefined ? (pd.soldIndividually ? "1" : "0") : qty === 1 && !isVariable ? "1" : "0";
    // Rodzic z wariantami (zgł. 30, decyzja 14.12): bez SKU i EAN, jak stare produkty w WP. Warianty łączą się z nim przez
    // „Nadrzędny” = id:<ID>, a ID rodzica to jego ID w WooCommerce (po imporcie z WP) albo stały numer zastępczy –
    // importer WooCommerce tworzy z niego nowy produkt i pamięta numer (_original_id), więc ponowny import nie dubluje.
    const noSku = isVariable && isParentMarker(p.productId);
    const parentRef = noSku ? `id:${parentWooId(p)}` : String(p.productId);
    const realWoo = /^\d+$/.test(String(p.wooId || "")) ? String(p.wooId) : "";
    rows.push([
      update && realWoo ? realWoo : noSku ? String(parentWooId(p)) : "",
      type === "grouped" ? "grouped" : isVariable ? "variable" : "simple", noSku ? "" : p.productId,
      isVariable && pd.codes !== "parent" ? "" : p.gtin || p.ean || "", // rodzic z wariantami bez kodu (zgł. 30), chyba że kody są na rodzicu (21.12); GS1, a gdy go nie ma – EAN wewnętrzny (Sellassist/OmniSync mogą po nim łączyć; do Google nie wysyłać jako GTIN – ustawienie feedu)
      p.name || "", "-1", "0", "visible", // -1 = szkic
      p.descriptionShort || p.usp || "", html(p.descriptionShop || p.descriptionRaw || ""), "taxable", "1", type === "grouped" || !manage ? "" : String(qty),
      soldInd, p.weight || "", dims?.[1] || "", dims?.[2] || "", dims?.[3] || "", "0",
      type === "grouped" ? "" : p.suggestedPrice || "", categoryCell(p.category), p.tags || "", productImages(p).join(", "),
      pd.customsCountry || countryCode(p.origin), // Kraj pochodzenia (dane celne) – kod kraju
      "", ...extra(type === "grouped" ? "" : pd.salePrice || "", pd.saleFrom || "", pd.saleTo || ""), ...attrCells,
    ]);
    // Warianty: od 14.12 własny Symbol (SKU) i EAN wewnętrzny – osobne towary w Subiekcie, OmniSync łączy je po SKU.
    // Powiązanie z rodzicem przez „Nadrzędny” = id:<ID rodzica> (rodzic bez SKU) albo SKU starego rodzica.
    // Każdy wariant ma własny stan – sklep sam go zmniejsza po zamówieniu i ukrywa wyczerpany wariant.
    // Rodzic dostaje sumę sztuk – tę liczbę aktualizuje OmniSync z Subiekta (kontrola całości koloru).
    variants.forEach((v) => {
      const vd = String(v.dimensions || "").match(/(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)\s*x\s*(\d+(?:[.,]\d+)?)/);
      const cells: string[] = [];
      for (let i = 0; i < nAttr; i++) {
        const n = variantNames[i];
        cells.push(n ? n : "", n ? v.values[n] || "" : "", "", n ? "1" : "", "");
      }
      rows.push([
        update && /^\d+$/.test(String(v.wooId || "")) ? String(v.wooId) : "", "variation", v.sku || "", v.gtin || v.ean || "", `${p.name || p.productId} – ${variantLabel(v, variantNames)}`, (Number(v.qty) || 0) > 0 ? "1" : "0", "0", "visible",
        "", v.productDimensions ? `Wymiary: ${v.productDimensions}` : "", "taxable", (Number(v.qty) || 0) > 0 ? "1" : "0", String(Number(v.qty) || 0),
        "", String(v.weight || ""), vd?.[1] || "", vd?.[2] || "", vd?.[3] || "", "",
        String(v.price || p.suggestedPrice || ""), "", "", v.photo ? shopUrl(p, v.photo, Object.values(v.values || {}).join("-")) : "", "",
        parentRef, String(v.salePrice || ""), "", "", "", "", "", "", "", "", "", "", ...cells,
      ]);
    });
  });
  return { head: [...HEADERS, ...attrHeaders], rows };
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
