import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/providers/trpc";
import { parentWithoutCodes } from "@/lib/productData";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Stary produkt nadrzędny z numerem (np. 1489) zamiast znacznika R<id>: przycisk zamiany.
 * Rodzic z wariantami nie ma SKU ani EAN (decyzja 14.12), warianty bez SKU dostają Symbole z puli.
 */
export default function ParentMarkerFix({ product, onSaved }: { product: any; onSaved?: () => void }) {
  const change = trpc.products.changeSymbol.useMutation();
  if (!parentWithoutCodes(product) || /^R\d+$/.test(String(product.productId || ""))) return null;
  const marker = `R${product.id}`;
  const run = async () => {
    if (!confirm(`Zamienić ${product.productId} na ${marker}?\n\nProdukt nadrzędny straci SKU ${product.productId} i EAN, jak nowe produkty z wariantami. Warianty bez SKU dostaną Symbole z puli.\n\nW WordPressie i Subiekcie usuń SKU ${product.productId} z produktu nadrzędnego ręcznie.`)) return;
    await change.mutateAsync({ id: product.id, symbol: marker });
    onSaved?.();
  };
  return (
    <div className="w-full text-sm text-amber-900 bg-amber-50 rounded-md px-3 py-2 space-y-1">
      <p>Ten produkt nadrzędny ma jeszcze stary numer <b className="font-mono">{product.productId}</b>. Produkty z wariantami nie mają SKU ani EAN – SKU mają warianty.</p>
      <Button size="sm" variant="outline" onClick={run} disabled={change.isPending}>
        {change.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : `Zamień na ${marker}`}
      </Button>
      {change.error && <p className="text-xs text-red-600">{String(change.error.message)}</p>}
    </div>
  );
}
