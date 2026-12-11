import { useState } from "react";
import { ImageOff, Loader2, Sparkles } from "lucide-react";
import { api, driveThumb } from "@/lib/api";
import type { Variant } from "@/lib/export";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Zdjęcia wariantów – na górze formularza, przy zdjęciach produktu.
 * photos: zdjęcia do wyboru. Przy Edytuj to pliki z Dysku (key = id pliku), przy Dodaj produkt podglądy
 * jeszcze niewysłanych zdjęć (key = "#n" – skrypt podmieni na plik po wysłaniu).
 * productId (Edytuj): przycisk „Packshot” robi obróbkę zdjęcia wariantu (Photoroom, jak główne), nie ruszając głównego.
 */
export default function VariantPhotos({ variants, setVariants, photos, productId, thumb }: {
  variants: Variant[]; setVariants: (v: Variant[]) => void;
  photos: { key: string; src: string }[]; productId?: number; thumb?: (key: string) => string;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  if (!variants.length) return null;
  const names = [...new Set(variants.flatMap((v) => Object.keys(v.values || {})))];
  const label = (v: Variant) => names.map((n) => v.values[n]).filter(Boolean).join(", ") || "wariant";
  const src = (k: string) => photos.find((p) => p.key === k)?.src || (thumb ? thumb(k) : driveThumb(k, 200));
  const set = (i: number, photo: string) => setVariants(variants.map((v, j) => (j === i ? { ...v, photo } : v)));

  const process = async (i: number) => {
    const v = variants[i];
    if (!productId || !v.photo || v.photo.startsWith("#")) return;
    setBusy(i); setErr("");
    try {
      const r: any = await api("products.variantPackshot", { id: productId, photoId: v.photo });
      set(i, r.fileId);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };

  return (
    <div className="rounded-lg border border-stone-200 p-3 space-y-2">
      <p className="text-sm font-medium">Zdjęcia wariantów</p>
      <p className="text-xs text-stone-500">Kliknij wariant i wybierz jego zdjęcie. {productId ? "„Packshot” zrobi obróbkę jak przy głównym zdjęciu (po zapisie produktu)." : "Obróbkę (packshot) zrobisz w Edytuj."}</p>
      <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {variants.map((v, i) => (
          <div key={i} className="space-y-1">
            <button type="button" onClick={() => setPick(pick === i ? null : i)}
              className={`w-full aspect-square rounded-md bg-stone-100 overflow-hidden flex items-center justify-center ${pick === i ? "ring-2 ring-stone-900" : ""}`}>
              {v.photo ? <img src={src(v.photo)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : <ImageOff className="w-5 h-5 text-stone-400" />}
            </button>
            <p className="text-[11px] leading-tight truncate" title={label(v)}>{label(v)}</p>
            {productId && v.photo && !v.photo.startsWith("#") && (
              <button type="button" disabled={busy !== null} onClick={() => process(i)} className="text-[11px] underline text-sky-800 flex items-center gap-0.5">
                {busy === i ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />} Packshot
              </button>
            )}
          </div>
        ))}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {pick !== null && variants[pick] && (
        <div className="rounded-md bg-stone-50 p-2">
          <p className="text-xs mb-1">Zdjęcie dla: <b>{label(variants[pick])}</b></p>
          <div className="flex gap-1.5 overflow-x-auto">
            <button type="button" onClick={() => { set(pick, ""); setPick(null); }}
              className="shrink-0 w-16 h-16 rounded-md border border-dashed border-stone-300 text-[10px] text-stone-500">bez zdjęcia</button>
            {photos.map((p) => (
              <button key={p.key} type="button" onClick={() => { set(pick, p.key); setPick(null); }}
                className={`shrink-0 w-16 h-16 rounded-md overflow-hidden ${variants[pick].photo === p.key ? "ring-2 ring-emerald-500" : ""}`}>
                <img src={p.src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
          {!photos.length && <p className="text-[11px] text-stone-500">Najpierw dodaj zdjęcia.</p>}
        </div>
      )}
    </div>
  );
}
