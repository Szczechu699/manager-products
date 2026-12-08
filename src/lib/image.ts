export interface PhotoData {
  contentBase64: string;
  contentType: string;
  name: string;
}

// Zmniejsza zdjęcie z telefonu (często 4–8 MB) do JPEG ~1600 px, żeby wysyłka była szybka.
export async function resizeImage(file: File, max = 1600, quality = 0.85): Promise<PhotoData> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const dataUrl = c.toDataURL("image/jpeg", quality);
    return { contentBase64: dataUrl.split(",")[1], contentType: "image/jpeg", name: (file.name || "foto").replace(/\.\w+$/, "") + ".jpg" };
  } catch {
    // Format, którego przeglądarka nie umie narysować (np. HEIC) – wysyłamy oryginał
    return { contentBase64: await blobToBase64(file), contentType: file.type || "image/jpeg", name: file.name || "foto.jpg" };
  }
}

export const photoSrc = (p: PhotoData) => `data:${p.contentType};base64,${p.contentBase64}`;

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}
