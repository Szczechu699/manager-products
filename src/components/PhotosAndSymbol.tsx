import { useRef, useState } from "react";
import { Trash2, ChevronLeft, ChevronRight, Star, ImagePlus, Loader2 } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { driveLink, driveThumb } from "@/lib/api";
import { resizeImage } from "@/lib/image";
import SymbolPicker from "@/components/SymbolPicker";
import ParentMarkerFix from "@/components/ParentMarkerFix";
import { parentWithoutCodes } from "@/lib/productData";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Zdjęcia (usuń, główne, kolejność, dodaj) i Symbol – w oknie „Edytuj produkt”. Zmiany zapisują się od razu, także na Dysku. */
export default function PhotosAndSymbol({ id }: { id: number }) {
  const { data: p, refetch } = trpc.products.get.useQuery({ id });
  const photoEdit = trpc.products.photos.useMutation();
  const addPhotos = trpc.products.addPhotos.useMutation();
  const [symbolOpen, setSymbolOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (!p) return <p className="text-xs text-stone-400">Wczytuję zdjęcia…</p>;
  const raw: string[] = p.rawPhotos || [];
  const all: string[] = [p.packshotId, ...(p.detailPhotos || []), ...raw].filter(Boolean);
  const edit = (fileId: string, action: "delete" | "main" | "left" | "right") => {
    if (action === "delete" && !confirm("Usunąć to zdjęcie? Plik trafi do kosza na Dysku (można go przywrócić przez 30 dni).")) return;
    photoEdit.mutateAsync({ id, fileId, action }).then(() => refetch()).catch((e: Error) => alert(e.message));
  };
  const onFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      const photos: Awaited<ReturnType<typeof resizeImage>>[] = [];
      for (const f of files) photos.push(await resizeImage(f));
      await addPhotos.mutateAsync({ id, photos });
      await refetch();
    } catch (err) {
      alert("Nie udało się dodać zdjęć: " + (err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const btn = "bg-white/90 rounded p-0.5 shadow";
  return (
    <div className="rounded-lg border border-stone-200 p-3 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span>Symbol (SKU): <b className="font-mono">{p.productId}</b></span>
        {!parentWithoutCodes(p) && <button type="button" onClick={() => setSymbolOpen(true)} className="text-xs underline text-stone-600">zmień Symbol</button>}
      </div>
      <SymbolPicker product={p} open={symbolOpen} onClose={() => setSymbolOpen(false)} onSaved={() => refetch()} />
      <ParentMarkerFix product={p} onSaved={() => refetch()} />
      <p className="text-xs text-stone-500">Zdjęcia – zmiany od razu trafiają na Dysk:</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {all.map((fid) => {
          const i = raw.indexOf(fid);
          return (
            <div key={fid} className={`shrink-0 relative ${photoEdit.isPending && photoEdit.variables?.fileId === fid ? "opacity-40" : ""}`}>
              <a href={driveLink(fid)} target="_blank" rel="noreferrer">
                <img src={driveThumb(fid, 300)} alt="" loading="lazy" decoding="async" className="w-24 h-24 object-cover rounded-lg bg-stone-200" />
              </a>
              <div className="absolute top-1 right-1 flex gap-0.5">
                {i > 0 && <button type="button" title="Ustaw jako główne" onClick={() => edit(fid, "main")} className={btn}><Star className="w-3.5 h-3.5" /></button>}
                {i > 0 && <button type="button" title="W lewo" onClick={() => edit(fid, "left")} className={btn}><ChevronLeft className="w-3.5 h-3.5" /></button>}
                {i >= 0 && i < raw.length - 1 && <button type="button" title="W prawo" onClick={() => edit(fid, "right")} className={btn}><ChevronRight className="w-3.5 h-3.5" /></button>}
                <button type="button" title="Usuń zdjęcie" onClick={() => edit(fid, "delete")} className={`${btn} text-red-600`}><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
              {fid === p.packshotId && <span className="absolute bottom-1 left-1 text-[10px] bg-emerald-600 text-white rounded px-1">packshot</span>}
              {(p.detailPhotos || []).includes(fid) && <span className="absolute bottom-1 left-1 text-[10px] bg-amber-600 text-white rounded px-1">zbliżenie</span>}
              {i === 0 && <span className="absolute bottom-1 left-1 text-[10px] bg-stone-800 text-white rounded px-1">główne</span>}
            </div>
          );
        })}
        <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={onFiles} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy}
          className="shrink-0 w-24 h-24 rounded-lg border-2 border-dashed border-stone-300 flex flex-col items-center justify-center gap-1 text-stone-500 text-xs">
          {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <ImagePlus className="w-5 h-5" />}
          {busy ? "Wysyłam…" : "Dodaj"}
        </button>
      </div>
    </div>
  );
}
