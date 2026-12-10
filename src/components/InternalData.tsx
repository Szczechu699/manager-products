import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AttributeFields from "@/components/AttributeFields";
import PriceHint from "@/components/PriceHint";
import type { Dict } from "@/lib/dictionaries";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Dane wewnętrzne – tylko w aplikacji, nie idą do WooCommerce: koszt zakupu (z podpowiedzią ceny),
 * atrybuty wewnętrzne (np. kolory dominujące, parametry do wyceny), wymiary produktu, a w children – lokalizacja i opakowanie.
 */
export default function InternalData({ cost, setCost, price, setPrice, productDimensions, setProductDimensions, dicts, category, attrs, setAttrs, settings, highlight, children }: {
  cost: string; setCost: (v: string) => void; price: string; setPrice: (v: string) => void;
  productDimensions: string; setProductDimensions: (v: string) => void;
  dicts: Dict[]; category: string; attrs: Record<string, string>; setAttrs: (a: Record<string, string>) => void;
  settings: any; highlight?: Set<string>; children?: ReactNode;
}) {
  const hl = (k: string) => (highlight?.has(k) ? "ring-2 ring-emerald-400" : "");
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-3">
      <p className="text-sm font-medium flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Dane wewnętrzne <span className="text-xs font-normal text-stone-500">(nie idą do sklepu)</span></p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs text-stone-500">Koszt zakupu (zł)</Label>
          <Input className={`mt-1 bg-white ${hl("purchaseCost")}`} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" />
        </div>
        <div>
          <Label className="text-xs text-stone-500">Wymiary produktu</Label>
          <Input className={`mt-1 bg-white ${hl("productDimensions")}`} value={productDimensions} onChange={(e) => setProductDimensions(e.target.value)} placeholder="np. długość 45 cm" />
        </div>
        <div className="col-span-2 empty:hidden">
          <PriceHint settings={settings} category={category} attrs={attrs} cost={cost} price={price} onUse={setPrice} />
        </div>
      </div>
      <AttributeFields mode="wewnetrzne" dicts={dicts} category={category} value={attrs} onChange={setAttrs} highlight={highlight} />
      {children}
    </div>
  );
}
