import { useMemo, useState } from "react";
import { Copy, Search } from "lucide-react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { driveThumb } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Co można przepisać z podobnego produktu (zgł. 35). Wszystko potem da się zmienić w formularzu. */
export const COPY_FIELDS: { key: string; label: string; def: boolean }[] = [
  { key: "descriptionRaw", label: "Opis ręczny", def: true },
  { key: "productDimensions", label: "Wymiary produktu", def: true },
  { key: "dimensions", label: "Wymiary do wysyłki", def: true },
  { key: "weight", label: "Waga", def: true },
  { key: "suggestedPrice", label: "Cena", def: true },
  { key: "purchaseCost", label: "Koszt zakupu", def: false },
  { key: "attributes", label: "Atrybuty (w tym kraj pochodzenia)", def: true },
  { key: "category", label: "Kategoria", def: false },
  { key: "tags", label: "Znaczniki", def: false },
  { key: "usp", label: "Wyróżniki (USP)", def: false },
];

export interface CopiedData { fields: Record<string, string>; attributes: Record<string, string> | null; from: any }

const str = (v: any) => (v === null || v === undefined ? "" : String(v));

/** Przycisk „Skopiuj z podobnego” + okno wyboru produktu i pól. onApply dostaje tylko zaznaczone pola. */
export default function CopyFromProduct({ excludeId, onApply, only }: {
  excludeId?: number; onApply: (d: CopiedData) => void; only?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<any>(null);
  const fields = COPY_FIELDS.filter((f) => !only || only.includes(f.key));
  const [on, setOn] = useState<Set<string>>(new Set(fields.filter((f) => f.def).map((f) => f.key)));
  const { data: products } = trpc.products.list.useQuery({}, { enabled: open });

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ((products as any[]) || [])
      .filter((p) => p.id !== excludeId)
      .filter((p) => !t || [p.productId, p.name, p.category, p.tags].join(" ").toLowerCase().includes(t))
      .slice(0, 40);
  }, [products, q, excludeId]);

  const preview = (p: any, k: string) => {
    if (k === "attributes") return Object.entries(p.attributes || {}).map(([a, v]) => `${a}: ${v}`).join(" · ");
    return str(p[k]);
  };

  const apply = () => {
    if (!picked) return;
    const out: Record<string, string> = {};
    fields.forEach((f) => { if (f.key !== "attributes" && on.has(f.key) && str(picked[f.key])) out[f.key] = str(picked[f.key]); });
    onApply({ fields: out, attributes: on.has("attributes") ? { ...(picked.attributes || {}) } : null, from: picked });
    setOpen(false); setPicked(null); setQ("");
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Copy className="w-4 h-4 mr-1" /> Skopiuj z podobnego produktu
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl lg:max-w-4xl">
          <DialogHeader><DialogTitle>Skopiuj dane z podobnego produktu</DialogTitle></DialogHeader>
          {!picked ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-stone-400" />
                <Input autoFocus className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj: nazwa, Symbol, kategoria" />
              </div>
              {!products && <p className="text-sm text-stone-500">Ładuję produkty…</p>}
              <div className="divide-y divide-stone-100 border border-stone-200 rounded-md">
                {list.map((p) => {
                  const img = p.packshotId || p.rawPhotos?.[0];
                  return (
                    <button key={p.id} type="button" onClick={() => setPicked(p)} className="w-full flex items-center gap-3 p-2 text-left hover:bg-stone-50">
                      <span className="w-12 h-12 shrink-0 rounded bg-stone-100 overflow-hidden">
                        {img && <img src={driveThumb(img, 120)} alt="" loading="lazy" className="w-full h-full object-cover" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{p.productId} · {p.name || "bez nazwy"}</span>
                        <span className="block text-xs text-stone-500 truncate">{p.category || "bez kategorii"}</span>
                      </span>
                    </button>
                  );
                })}
                {products && !list.length && <p className="p-3 text-sm text-stone-500">Nic nie znaleziono.</p>}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm">Z produktu <b>{picked.productId} · {picked.name}</b>. Zaznacz, co przepisać – potem możesz to zmienić w formularzu.</p>
              <div className="space-y-1.5">
                {fields.map((f) => {
                  const v = preview(picked, f.key);
                  return (
                    <label key={f.key} className={`flex gap-2 items-start text-sm ${v ? "" : "opacity-40"}`}>
                      <input type="checkbox" className="mt-1" disabled={!v} checked={!!v && on.has(f.key)}
                        onChange={(e) => setOn((s) => { const n = new Set(s); if (e.target.checked) n.add(f.key); else n.delete(f.key); return n; })} />
                      <span className="min-w-0">
                        <span className="font-medium">{f.label}</span>
                        <span className="block text-xs text-stone-500 line-clamp-2">{v || "brak"}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-stone-500">Nazwa, zdjęcia, Symbol, EAN, sztuki i warianty się nie kopiują. Atrybuty skopiowane nadpisują te same atrybuty w formularzu, pozostałe zostają.</p>
              <div className="flex gap-2">
                <Button type="button" className="flex-1" onClick={apply}>Przepisz zaznaczone</Button>
                <Button type="button" variant="outline" onClick={() => setPicked(null)}>Inny produkt</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
