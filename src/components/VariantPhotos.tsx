import { useState } from "react";
import { ImageOff, Loader2, Sparkles, ZoomIn } from "lucide-react";
import { api, driveLink, driveThumb } from "@/lib/api";
import PhotoViewer from "@/components/PhotoViewer";
import { photoLabel, type PhotoNames } from "@/lib/photoNames";
import type { Variant } from "@/lib/export";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Zdjęcia wariantów – na górze formularza, przy zdjęciach produktu.
 * photos: zdjęcia do wyboru. Przy Edytuj to pliki z Dysku (key = id pliku), przy Dodaj produkt podglądy
 * jeszcze niewysłanych zdjęć (key = "#n" – skrypt podmieni na plik po wysłaniu).
 * productId (Edytuj): przycisk „Packshot” robi obróbkę zdjęcia wariantu (Photoroom, jak główne), nie ruszając głównego.
 */
export default function VariantPhotos({ variants, setVariants, photos, productId, thumb, names = {}, parentPhotos, setParentPhotos }: {
  variants: Variant[]; setVariants: (v: Variant[]) => void;
  photos: { key: string; src: string; name?: string }[]; productId?: number; thumb?: (key: string) => string;
  names?: PhotoNames;
  /** Zdjęcia produktu nadrzędnego wybrane ręcznie (kolejność = kolejność w sklepie). Puste = automatycznie. */
  parentPhotos?: string[]; setParentPhotos?: (v: string[]) => void;
}) {
  const [pick, setPick] = useState<number | null>(null);
  const [pickParent, setPickParent] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  if (!variants.length) return null;
  const attrNames = [...new Set(variants.flatMap((v) => Object.keys(v.values || {})))];
  const label = (v: Variant) => attrNames.map((n) => v.values[n]).filter(Boolean).join(", ") || "wariant";
  const src = (k: string) => photos.find((p) => p.key === k)?.src || (thumb ? thumb(k) : driveThumb(k, 200));
  const fileName = (k?: string) => (k ? photoLabel(names, k) || photos.find((p) => p.key === k)?.name || "" : "");
  const big = (k: string) => (k.startsWith("#") ? src(k) : driveThumb(k, 1600));
  const withPhoto = variants.map((v, i) => ({ v, i })).filter((x) => x.v.photo);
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
      {setParentPhotos && (
        <div className="rounded-md bg-amber-50/60 border border-amber-200 p-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">Zdjęcia produktu nadrzędnego{parentPhotos?.length ? ` (${parentPhotos.length})` : ""}</p>
            <button type="button" onClick={() => setPickParent(!pickParent)} className="text-[11px] underline text-stone-700">{pickParent ? "Gotowe" : "Wybierz"}</button>
          </div>
          {parentPhotos?.length ? (
            <div className="flex gap-1.5 overflow-x-auto">
              {parentPhotos.map((k, n) => (
                <span key={k} className="relative shrink-0 w-14 h-14 lg:w-20 lg:h-20 rounded-md overflow-hidden bg-stone-100" title={fileName(k)}>
                  <img src={src(k)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <span className="absolute top-0.5 left-0.5 rounded bg-black/60 text-white text-[10px] px-1">{n === 0 ? "główne" : n + 1}</span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-stone-500">Nie wybrano – sklep dostanie zdjęcia spoza wariantów (a gdy ich nie ma, pierwsze zdjęcie wariantu).</p>
          )}
          {pickParent && (
            <div>
              <p className="text-[11px] text-stone-500 mb-1">Klikaj w kolejności: pierwsze = główne. Kliknij ponownie, żeby usunąć.</p>
              <div className="flex gap-1.5 overflow-x-auto">
                {photos.map((p) => {
                  const idx = (parentPhotos || []).indexOf(p.key);
                  return (
                    <button key={p.key} type="button" title={fileName(p.key)}
                      onClick={() => setParentPhotos(idx >= 0 ? (parentPhotos || []).filter((k) => k !== p.key) : [...(parentPhotos || []), p.key])}
                      className={`relative shrink-0 w-16 h-16 lg:w-24 lg:h-24 rounded-md overflow-hidden ${idx >= 0 ? "ring-2 ring-emerald-500" : ""}`}>
                      <img src={p.src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                      {idx >= 0 && <span className="absolute top-0.5 left-0.5 rounded bg-emerald-600 text-white text-[10px] px-1">{idx + 1}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 gap-2 lg:gap-3">
        {variants.map((v, i) => (
          <div key={i} className="space-y-1">
            <button type="button" onClick={() => setPick(pick === i ? null : i)}
              className={`w-full aspect-square rounded-md bg-stone-100 overflow-hidden flex items-center justify-center ${pick === i ? "ring-2 ring-stone-900" : ""}`}>
              {v.photo ? <img src={src(v.photo)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" /> : <ImageOff className="w-5 h-5 text-stone-400" />}
            </button>
            <p className="text-[11px] lg:text-xs leading-tight truncate font-medium" title={label(v)}>{label(v)}</p>
            <p className="text-[10px] lg:text-[11px] leading-tight text-stone-500 truncate">{v.sku ? `SKU ${v.sku}` : "SKU przy zapisie"}</p>
            {v.photo && fileName(v.photo) && <p className="text-[10px] lg:text-[11px] leading-tight text-stone-400 truncate" title={fileName(v.photo)}>{fileName(v.photo)}</p>}
            {v.photo && (
              <button type="button" onClick={() => setView(withPhoto.findIndex((x) => x.i === i))} className="text-[11px] underline text-stone-600 flex items-center gap-0.5">
                <ZoomIn className="w-3 h-3" /> Powiększ
              </button>
            )}
            {productId && v.photo && !v.photo.startsWith("#") && (
              <button type="button" disabled={busy !== null} onClick={() => process(i)} className="text-[11px] underline text-sky-800 flex items-center gap-0.5">
                {busy === i ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />} Packshot
              </button>
            )}
          </div>
        ))}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      {view !== null && view >= 0 && (
        <PhotoViewer start={view} onClose={() => setView(null)}
          photos={withPhoto.map(({ v }) => ({
            src: src(v.photo!), full: big(v.photo!), href: v.photo!.startsWith("#") ? src(v.photo!) : driveLink(v.photo!),
            caption: [label(v), v.sku && `SKU ${v.sku}`, fileName(v.photo)].filter(Boolean).join(" · "),
          }))} />
      )}
      {pick !== null && variants[pick] && (
        <div className="rounded-md bg-stone-50 p-2">
          <p className="text-xs mb-1">Zdjęcie dla: <b>{label(variants[pick])}</b></p>
          <div className="flex gap-1.5 overflow-x-auto">
            <button type="button" onClick={() => { set(pick, ""); setPick(null); }}
              className="shrink-0 w-16 h-16 rounded-md border border-dashed border-stone-300 text-[10px] text-stone-500">bez zdjęcia</button>
            {photos.map((p) => (
              <button key={p.key} type="button" onClick={() => { set(pick, p.key); setPick(null); }} title={fileName(p.key)}
                className={`shrink-0 w-16 lg:w-24 text-left ${variants[pick].photo === p.key ? "ring-2 ring-emerald-500 rounded-md" : ""}`}>
                <span className="block w-16 h-16 lg:w-24 lg:h-24 rounded-md overflow-hidden">
                  <img src={p.src} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                </span>
                {fileName(p.key) && <span className="block text-[10px] text-stone-500 truncate">{fileName(p.key)}</span>}
              </button>
            ))}
          </div>
          {!photos.length && <p className="text-[11px] text-stone-500">Najpierw dodaj zdjęcia.</p>}
        </div>
      )}
    </div>
  );
}
