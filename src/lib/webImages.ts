// Zdjęcia do sklepu w WebP: przed eksportem CSV aplikacja zamienia zdjęcia produktu na WebP
// (dłuższy bok 2000 px, jakość 82%) i zapisuje je na Dysku w podfolderze „Sklep WebP”.
// Eksport podaje WordPressowi adresy plików WebP. Zrobione raz zdjęcie nie jest konwertowane ponownie.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from "@/lib/api";

export const WEB_MAX = 2000;
export const WEB_QUALITY = 0.82;

/** Zdjęcia produktu, które trafiają do sklepu (te same co w eksporcie CSV). */
export function shopPhotoIds(p: any): string[] {
  const ids = [p.packshotId, ...(p.detailPhotos || []), ...(p.rawPhotos || []), ...(p.variants || []).map((v: any) => v?.photo)];
  return [...new Set(ids.filter(Boolean).map(String))];
}

/** Brakujące WebP (zdjęcie bez wersji do sklepu). */
export const missingWeb = (p: any) => shopPhotoIds(p).filter((id) => !p.productData?.webImages?.[id]);

const slug = (t: string) =>
  String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

async function toWebp(base64: string, type: string): Promise<{ contentBase64: string; contentType: string }> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type }));
  const scale = Math.min(1, WEB_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  // Starsze Safari nie zapisuje WebP (oddaje PNG) – wtedy JPG, żeby plik nie był ciężki
  let url = c.toDataURL("image/webp", WEB_QUALITY);
  let contentType = "image/webp";
  if (!url.startsWith("data:image/webp")) {
    url = c.toDataURL("image/jpeg", WEB_QUALITY);
    contentType = "image/jpeg";
  }
  return { contentBase64: url.split(",")[1], contentType };
}

/**
 * Tworzy brakujące WebP dla produktów i zwraca produkty z uzupełnioną mapą productData.webImages.
 * onProgress(zrobione, wszystkie) – do paska postępu.
 */
export async function prepareWebImages(products: any[], onProgress?: (done: number, total: number) => void): Promise<{ products: any[]; jpgFallback: boolean; errors: string[] }> {
  const total = products.reduce((a, p) => a + missingWeb(p).length, 0);
  let done = 0, jpgFallback = false;
  const errors: string[] = [];
  onProgress?.(0, total);
  const out: any[] = [];
  for (const p of products) {
    const todo = missingWeb(p);
    let webImages = { ...(p.productData?.webImages || {}) };
    const all = shopPhotoIds(p);
    for (const id of todo) {
      try {
        const src: any = await api("photos.source", { id: p.id, fileId: id });
        const img = await toWebp(src.contentBase64, src.contentType);
        if (img.contentType !== "image/webp") jpgFallback = true;
        const variant = (p.variants || []).find((v: any) => v?.photo === id);
        const suffix = variant ? Object.values(variant.values || {}).join("-") : String(all.indexOf(id) + 1).padStart(2, "0");
        const r: any = await api("photos.saveWeb", { id: p.id, sourceId: id, ...img, name: variant?.sku ? `${variant.sku}-${slug(p.name || "produkt")}-${slug(suffix)}` : `${slug(p.name || "produkt")}-${p.productId}-${slug(suffix)}` });
        webImages = r.webImages || { ...webImages, [id]: r.fileId };
      } catch (e) {
        errors.push(`${p.productId}: ${(e as Error).message}`);
      }
      onProgress?.(++done, total);
    }
    out.push({ ...p, productData: { ...(p.productData || {}), webImages } });
  }
  return { products: out, jpgFallback, errors };
}
