import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/providers/trpc";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Ręczna zmiana Symbolu (SKU) z podpowiedzią wolnych numerów – jak w generatorze etykiet. */
export default function SymbolPicker({ product, open, onClose, onSaved }: {
  product: any; open: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [v, setV] = useState("");
  const free = trpc.symbols.free.useQuery({ limit: 300 }, { enabled: open, staleTime: 0 });
  const change = trpc.products.changeSymbol.useMutation();
  const f: any = free.data;
  const save = async () => {
    await change.mutateAsync({ id: product.id, symbol: v.trim() });
    onSaved();
    onClose();
  };
  const Chip = ({ n }: { n: number }) => (
    <button type="button" onClick={() => setV(String(n))}
      className={`px-2 py-1 rounded border text-xs font-mono ${v === String(n) ? "bg-stone-800 text-white border-stone-800" : "bg-white hover:bg-stone-100"}`}>
      {n}
    </button>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Zmień Symbol (SKU) – teraz {product.productId}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="flex gap-2">
            <Input inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} placeholder="Wpisz numer albo wybierz niżej" />
            <Button onClick={save} disabled={!v || change.isPending}>{change.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Zapisz"}</Button>
          </div>
          {change.error && <p className="text-xs text-red-600">{String(change.error.message)}</p>}
          {product.printedAt && <p className="text-xs text-amber-700">Etykieta tego produktu była już drukowana – po zmianie wydrukuj nową.</p>}
          {free.isLoading && <p className="text-stone-500 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Sprawdzam zajęte numery…</p>}
          {free.error && <p className="text-xs text-red-600">{String(free.error.message)}</p>}
          {f && (
            <>
              <div>
                <p className="text-xs text-stone-500 mb-1">Następne wolne (najwyższy zajęty: {f.max})</p>
                <div className="flex flex-wrap gap-1">{f.following.map((n: number) => <Chip key={n} n={n} />)}</div>
              </div>
              <div>
                <p className="text-xs text-stone-500 mb-1">Wolne luki poniżej {f.max} ({f.gaps.length}{f.gaps.length >= 300 ? "+" : ""})</p>
                {f.gaps.length
                  ? <div className="flex flex-wrap gap-1 max-h-48 overflow-y-auto">{f.gaps.map((n: number) => <Chip key={n} n={n} />)}</div>
                  : <p className="text-xs text-stone-400">Brak luk.</p>}
              </div>
              <p className="text-[11px] text-stone-400">Zajęte = Symbole i kody w ST_OFI, kolejka druku i produkty w aplikacji. EAN wewnętrzny zmieni się razem z Symbolem, a folder na Dysku dostanie nową nazwę.</p>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
