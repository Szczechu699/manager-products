import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { driveLink, driveThumb } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Photo { src: string; full: string; href: string; caption?: string }

/** Wszystkie zdjęcia produktu: packshot, zbliżenia, zdjęcia z rejestracji, zdjęcia ze sklepu. */
export function productPhotos(p: any): Photo[] {
  const drive = [p.packshotId, ...(p.detailPhotos || []), ...(p.rawPhotos || [])].filter(Boolean).map((id: string) => ({
    src: driveThumb(id, 200), full: driveThumb(id, 1600), href: driveLink(id),
  }));
  const urls = (p.imageUrls || []).map((u: string) => ({ src: u, full: u, href: u }));
  return [...drive, ...urls];
}

/** Podgląd zdjęć na pełnym ekranie (strzałki / przesunięcie, Esc zamyka). */
export default function PhotoViewer({ photos, start = 0, title, onClose }: { photos: Photo[]; start?: number; title?: string; onClose: () => void }) {
  const [i, setI] = useState(start);
  const n = photos.length;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((x) => (x + 1) % n);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [n, onClose]);
  if (!n) return null;
  const p = photos[i];
  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between p-3 text-white text-sm" onClick={(e) => e.stopPropagation()}>
        <span className="truncate">{p.caption || title} {n > 1 && <span className="opacity-60">· {i + 1}/{n}</span>}</span>
        <div className="flex items-center gap-3">
          <a href={p.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">Otwórz <ExternalLink className="w-4 h-4" /></a>
          <button onClick={onClose}><X className="w-6 h-6" /></button>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center relative min-h-0">
        <img src={p.full} alt="" className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
        {n > 1 && (
          <>
            <button className="absolute left-2 p-2 rounded-full bg-white/20 text-white" onClick={(e) => { e.stopPropagation(); go(-1); }}><ChevronLeft className="w-6 h-6" /></button>
            <button className="absolute right-2 p-2 rounded-full bg-white/20 text-white" onClick={(e) => { e.stopPropagation(); go(1); }}><ChevronRight className="w-6 h-6" /></button>
          </>
        )}
      </div>
    </div>
  );
}
