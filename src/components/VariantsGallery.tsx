import { useState } from "react";
import { ImageOff, Layers } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { driveLink, driveThumb } from "@/lib/api";
import PhotoViewer from "@/components/PhotoViewer";
import { photoLabel, usePhotoNames } from "@/lib/photoNames";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Strona produktu: warianty ze zdjęciem, SKU, EAN, sztukami, ceną i nazwą pliku źródłowego (zgł. 30, 31). */
export default function VariantsGallery({ product }: { product: any }) {
  const names = usePhotoNames(product?.id);
  const [view, setView] = useState<number | null>(null);
  const variants: any[] = product?.variants || [];
  if (!variants.length) return null;
  const attrNames = [...new Set(variants.flatMap((v) => Object.keys(v.values || {})))];
  const label = (v: any) => attrNames.map((n) => v.values?.[n]).filter(Boolean).join(", ") || "wariant";
  const withPhoto = variants.filter((v) => v.photo);
  const caption = (v: any) => [label(v), v.sku && `SKU ${v.sku}`, photoLabel(names, v.photo)].filter(Boolean).join(" · ");

  return (
    <Card className="bg-white border-stone-200">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><Layers className="w-4 h-4" /> Warianty ({variants.length})</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {variants.map((v, i) => (
            <div key={i} className="text-xs space-y-0.5 min-w-0">
              <button type="button" disabled={!v.photo} onClick={() => setView(withPhoto.indexOf(v))}
                className="w-full aspect-square rounded-md bg-stone-100 overflow-hidden flex items-center justify-center">
                {v.photo ? <img src={driveThumb(v.photo, 400)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  : <ImageOff className="w-5 h-5 text-stone-400" />}
              </button>
              <p className="font-medium text-sm leading-tight truncate" title={label(v)}>{label(v)}</p>
              <p className="font-mono text-stone-600">{v.sku ? `SKU ${v.sku}` : "SKU przy zapisie"}{v.gtin ? " · GS1" : ""}</p>
              {(v.gtin || v.ean) && <p className="font-mono text-stone-500">{v.gtin || v.ean}</p>}
              <p className="text-stone-600">{Number(v.qty) || 0} szt.{v.price ? ` · ${v.price} zł` : ""}</p>
              {v.photo && photoLabel(names, v.photo) && <p className="text-stone-400 truncate" title={photoLabel(names, v.photo)}>{photoLabel(names, v.photo)}</p>}
            </div>
          ))}
        </div>
        {view !== null && view >= 0 && (
          <PhotoViewer start={view} onClose={() => setView(null)}
            photos={withPhoto.map((v) => ({ src: driveThumb(v.photo, 200), full: driveThumb(v.photo, 1600), href: driveLink(v.photo), caption: caption(v) }))} />
        )}
      </CardContent>
    </Card>
  );
}
