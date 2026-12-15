// Eksport do WooCommerce: najpierw brakujące zdjęcia WebP, potem plik CSV.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { toast } from "sonner";
import { buildWooCsv, buildWooUpdateCsv, downloadText } from "@/lib/export";
import { missingWeb, prepareWebImages } from "@/lib/webImages";
import { api } from "@/lib/api";

/** Aktualizacja produktów, które już są w sklepie (dopasowanie po ID z WP, a bez niego po SKU) – tylko wybrane grupy kolumn. */
export async function exportWooUpdate(products: any[], skip: Set<string>, groups: Set<string>, filename: string) {
  let list = products;
  if (groups.has("zdjecia")) list = await webp(products);
  const r = buildWooUpdateCsv(list, skip, groups);
  if (!r.count) { toast.error("Żaden z wybranych produktów nie ma ID z WordPressa ani SKU – nie ma czego aktualizować."); return; }
  downloadText(r.csv, filename);
  toast.success(`Plik do aktualizacji: ${r.count} produktów${r.skipped ? ` (pominięto ${r.skipped} bez ID z WP i bez SKU)` : ""}. W imporcie WooCommerce zaznacz „Aktualizuj istniejące produkty”.`, { duration: 10000 });
}

async function webp(products: any[]) {
  const todo = products.reduce((a, p) => a + missingWeb(p).length, 0);
  if (!todo) return products;
  const t = toast.loading(`Przygotowuję zdjęcia WebP: 0 z ${todo}…`);
  const r = await prepareWebImages(products, (d, n) => toast.loading(`Przygotowuję zdjęcia WebP: ${d} z ${n}…`, { id: t }));
  if (r.errors.length) toast.error(`Nie udało się przygotować ${r.errors.length} zdjęć – w CSV zostaną oryginały.`, { id: t, duration: 12000 });
  else toast.success(`Zdjęcia WebP gotowe (${todo}).`, { id: t });
  return r.products;
}

export async function exportWooWithWebp(products: any[], skip: Set<string>, filename: string) {
  const todo = products.reduce((a, p) => a + missingWeb(p).length, 0);
  let list = products;
  if (todo) {
    const t = toast.loading(`Przygotowuję zdjęcia WebP: 0 z ${todo}…`);
    const r = await prepareWebImages(products, (d, n) => toast.loading(`Przygotowuję zdjęcia WebP: ${d} z ${n}…`, { id: t }));
    list = r.products;
    if (r.errors.length) toast.error(`Nie udało się przygotować ${r.errors.length} zdjęć – w CSV zostaną oryginały. ${r.errors.slice(0, 3).join("; ")}`, { id: t, duration: 12000 });
    else if (r.jpgFallback) toast.warning("Ta przeglądarka nie zapisuje WebP (stare Safari) – zdjęcia zapisano jako JPG. Do WebP użyj Chrome.", { id: t, duration: 10000 });
    else toast.success(`Zdjęcia WebP gotowe (${todo}).`, { id: t });
  }
  downloadText(buildWooCsv(list, skip), filename);
  // Znacznik „wyeksportowany do WP” + podmiot OFI (zgłoszenie 21). Błąd nie psuje pobranego pliku.
  try { await api("products.markExported", { ids: list.map((p) => p.id) }); }
  catch (e) { toast.error(`CSV pobrany, ale nie zapisałem znacznika eksportu: ${(e as Error).message}`); }
  return list;
}
