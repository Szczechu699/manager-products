import { useState } from "react";
import { useNavigate } from "react-router";
import { Loader2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Powiązanie produktu z WordPressem (ID produktu i wariantów w WooCommerce).
 * - Brakujące ID wariantów: aktualizacja w sklepie ich nie znajdzie (np. gdy wariant dostał nowe SKU w aplikacji).
 * - Duplikat z importu WP: produkt, który już był w aplikacji (wyeksportowany stąd) – „Połącz” przenosi ID z WP
 *   do produktu z aplikacji i usuwa duplikat.
 */
export default function WooLinkPanel({ product, onSaved }: { product: any; onSaved?: () => void }) {
  const navigate = useNavigate();
  const [into, setInto] = useState("");
  const [busy, setBusy] = useState(false);
  const variants: any[] = Array.isArray(product.variants) ? product.variants : [];
  const noId = product.wooId ? variants.filter((v) => !v.wooId).length : 0;
  const fromWoo = product.source === "woo" && product.wooId;
  if (!noId && !fromWoo) return null;

  const merge = async () => {
    const cel = into.trim();
    if (!cel) return;
    if (!confirm(`Połączyć z ${cel}?\n\n${cel} dostanie ID z WordPressa (${product.wooId}) i ID wariantów, a ten produkt (${product.productId}) zniknie z aplikacji. W sklepie i Subiekcie nic się nie zmienia.`)) return;
    setBusy(true);
    try {
      const r: any = await api("products.mergeWoo", { from: product.id, into: cel });
      toast.success(`Połączono z ${r.productId}: ID z WP ${r.wooId}, warianty ${r.variantIds}${r.missing ? `, bez ID zostało ${r.missing}` : ""}.`, { duration: 10000 });
      onSaved?.();
      navigate(`/produkt/${r.into}`);
    } catch (e) {
      toast.error((e as Error).message, { duration: 10000 });
    } finally { setBusy(false); }
  };

  return (
    <div className="w-full text-sm text-amber-900 bg-amber-50 rounded-md px-3 py-2 space-y-2">
      {noId > 0 && (
        <p>
          {noId} z {variants.length} wariantów nie ma ID z WordPressa – „Aktualizuj w sklepie” ich nie znajdzie, jeśli w sklepie mają inne SKU.
          Uzupełnisz je, importując ponownie CSV z WordPressa (Import → WooCommerce): warianty zostaną z aplikacji, dojdą tylko ID.
        </p>
      )}
      {fromWoo && (
        <div className="space-y-1">
          <p>Produkt z importu WordPressa (ID {product.wooId}). Jeśli to duplikat produktu, który już jest w aplikacji, połącz je:</p>
          <div className="flex gap-2 items-center">
            <input className="h-8 w-32 rounded border border-amber-300 bg-white px-2 font-mono" placeholder="np. R3" value={into} onChange={(e) => setInto(e.target.value)} />
            <Button size="sm" variant="outline" onClick={merge} disabled={busy || !into.trim()}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Link2 className="w-4 h-4 mr-1" />Połącz</>}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
