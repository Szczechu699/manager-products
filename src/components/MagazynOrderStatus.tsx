// Karta produktu: stary Symbol INCO (przeniesienie) i zlecenia do Magazynu (PACZKI_ZLEC) z ich statusem.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Warehouse } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { incoSymbol, ZLEC_STATUS_COLOR } from "@/lib/paczki";
import MagazynOrderDialog from "@/components/MagazynOrderDialog";

export default function MagazynOrderStatus({ product, onChanged }: { product: any; onChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const stary = incoSymbol(product);
  const zl: [string, any][] = [];
  if (product.zlec) zl.push([String(product.productId), product.zlec]);
  Object.entries(product.zlecVar || {}).forEach(([sku, z]) => zl.push([sku, z]));
  const cancel = async (z: any) => {
    if (!confirm(`Anulować zlecenie ${z.id} (poz. ${z.lp})?`)) return;
    try {
      const r: any = await api("paczki.cancel", { id: z.id, lp: z.lp });
      if (r.cancelled) toast.success("Anulowano"); else toast.error("Magazyn już je przetwarza – anulować można tylko status „Nowe”.");
      onChanged?.();
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="text-xs space-y-1">
      {stary && <p className="text-stone-600">Stary nr w Subiekcie INCO: <b className="font-mono">{stary}</b>{product.productData?.inco?.transfer ? " (przeniesienie INCO→OFI)" : ""}</p>}
      {zl.map(([sym, z]) => (
        <p key={sym + z.id} className="flex flex-wrap items-center gap-1">
          <span className={`px-1 rounded ${ZLEC_STATUS_COLOR[z.st] || "bg-stone-100"}`}>Magazyn: {z.st}</span>
          <span className="font-mono">{sym}</span> · {z.ruch} · {z.id}{z.um ? ` · ${z.um}` : ""}
          {z.done !== null && z.done !== undefined ? ` · wykonano ${z.done} z ${z.q}` : ` · ${z.q} szt.`}
          {z.pak ? ` · ${z.pak}` : ""}{z.wp ? ` · do WP ${z.wp}` : ""}
          {z.uw && <span className="text-red-700">· {z.uw}</span>}
          {z.st === "Nowe" && <button className="underline text-stone-500" onClick={() => cancel(z)}>anuluj</button>}
        </p>
      ))}
      <button className="inline-flex items-center gap-1 text-[#2271b1] underline" onClick={() => setOpen(true)}>
        <Warehouse className="w-3.5 h-3.5" />Zleć do Magazynu
      </button>
      <MagazynOrderDialog products={open ? [product] : []} open={open} onClose={() => setOpen(false)} onDone={onChanged} />
    </div>
  );
}
