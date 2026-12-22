import { useState } from "react";
import { Link, useParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { exportWooWithWebp } from "@/lib/exportWoo";
import { internalNames } from "@/lib/dictionaries";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ArrowLeft,
  Download,
  Package,
  AlertTriangle,
  DollarSign,
} from "lucide-react";

const statusLabels: Record<string, string> = {
  zarejestrowany: "Zarejestrowany",
  w_trakcie_obrobki: "W trakcie obróbki",
  do_uzupelnienia: "Do uzupełnienia",
  gotowy: "Gotowy",
  opublikowany: "Opublikowany",
  sprzedany: "Sprzedany",
  zarchiwizowany: "Zarchiwizowany",
};

const statusColors: Record<string, string> = {
  zarejestrowany: "bg-stone-100 text-stone-700",
  w_trakcie_obrobki: "bg-blue-100 text-blue-700",
  do_uzupelnienia: "bg-amber-100 text-amber-700",
  gotowy: "bg-emerald-100 text-emerald-700",
  opublikowany: "bg-purple-100 text-purple-700",
  sprzedany: "bg-stone-300 text-stone-600",
  zarchiwizowany: "bg-stone-200 text-stone-500",
};

export default function ShipmentView() {
  const { id } = useParams<{ id: string }>();
  const [selected, setSelected] = useState<number[]>([]);

  const { data: shipment } = trpc.shipments.get.useQuery({ id: parseInt(id || "0") });
  const { data: settings } = trpc.settings.get.useQuery();

  const toggleSelect = (productId: number) => {
    setSelected((prev) =>
      prev.includes(productId) ? prev.filter((i) => i !== productId) : [...prev, productId]
    );
  };

  const readyProducts = shipment?.products.filter((p) => p.status === "gotowy") || [];
  const allReadySelected = readyProducts.length > 0 && readyProducts.every((p) => selected.includes(p.id));

  const toggleSelectAllReady = () => {
    if (allReadySelected) {
      setSelected((prev) => prev.filter((id) => !readyProducts.find((p) => p.id === id)));
    } else {
      setSelected((prev) => [...new Set([...prev, ...readyProducts.map((p) => p.id)])]);
    }
  };

  const handleExport = () => {
    const items = (shipment?.products || []).filter((p: any) => selected.includes(p.id));
    exportWooWithWebp(items, internalNames(settings?.dictionaries), `woocommerce-${shipment?.entity || ""}-D${shipment?.id}-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const totalPurchase = shipment?.products.reduce(
    (sum, p) => sum + (p.purchaseCost ? parseFloat(p.purchaseCost) * (p.quantity || 1) : 0),
    0
  ) || 0;

  const totalValue = shipment?.products.reduce(
    (sum, p) => sum + (p.suggestedPrice ? parseFloat(p.suggestedPrice) * (p.quantity || 1) : 0),
    0
  ) || 0;

  return (
    <div className="min-h-screen bg-stone-50 pb-24">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4">
        <div className="max-w-4xl lg:max-w-none mx-auto">
          <div className="flex items-center gap-3">
            <Link to="/dostawy" className="mp-back p-1">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-lg font-semibold">{shipment?.name || "Dostawa"}{shipment?.entity ? ` · ${shipment.entity}` : ""}</h1>
          </div>
        </div>
      </header>

      <main className="max-w-4xl lg:max-w-none mx-auto p-4">
        {/* Podsumowanie */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <Card className="bg-white">
            <CardContent className="p-3 text-center">
              <Package className="w-4 h-4 text-stone-400 mx-auto mb-1" />
              <div className="text-lg font-bold">{shipment?.products.length || 0}</div>
              <div className="text-xs text-stone-500">Produktów</div>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="p-3 text-center">
              <AlertTriangle className="w-4 h-4 text-amber-500 mx-auto mb-1" />
              <div className="text-lg font-bold text-amber-600">
                {shipment?.products.filter((p) => p.needsReview).length || 0}
              </div>
              <div className="text-xs text-stone-500">Do uzupełnienia</div>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="p-3 text-center">
              <DollarSign className="w-4 h-4 text-stone-400 mx-auto mb-1" />
              <div className="text-lg font-bold">{Math.round(totalPurchase)} zł</div>
              <div className="text-xs text-stone-500">Wartość zakupu</div>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="p-3 text-center">
              <DollarSign className="w-4 h-4 text-emerald-500 mx-auto mb-1" />
              <div className="text-lg font-bold text-emerald-600">{Math.round(totalValue)} zł</div>
              <div className="text-xs text-stone-500">Wartość sprzedaży</div>
            </CardContent>
          </Card>
        </div>

        {/* Eksport */}
        {readyProducts.length > 0 && (
          <Card className="mb-6 border-emerald-200 bg-emerald-50">
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Checkbox
                    checked={allReadySelected}
                    onCheckedChange={toggleSelectAllReady}
                    id="select-all-ready"
                  />
                  <label htmlFor="select-all-ready" className="text-sm font-medium text-emerald-900">
                    Zaznacz wszystkie gotowe ({readyProducts.length})
                  </label>
                </div>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700"
                  onClick={handleExport}
                  disabled={selected.length === 0 || false}
                >
                  <Download className="w-4 h-4 mr-2" />
                  Eksport WooCommerce ({selected.length})
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Lista produktów */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 2xl:grid-cols-3">
          {shipment?.products.map((product) => {
            const isReady = product.status === "gotowy";
            const isSelected = selected.includes(product.id);
            return (
              <Card
                key={product.id}
                className={`bg-white border transition-colors ${
                  isSelected ? "border-emerald-300 bg-emerald-50/50" : "border-stone-200"
                }`}
              >
                <CardContent className="p-3">
                  <div className="flex items-center gap-3">
                    {isReady && (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(product.id)}
                      />
                    )}
                    <div className="w-12 h-12 bg-stone-200 rounded-lg flex items-center justify-center shrink-0">
                      {product.thumbnailUrl ? (
                        <img src={product.thumbnailUrl} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover rounded-lg" />
                      ) : (
                        <Package className="w-5 h-5 text-stone-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-stone-400">{product.productId}</span>
                        <Badge className={`text-xs ${statusColors[product.status]}`}>
                          {statusLabels[product.status]}
                        </Badge>
                        {product.needsReview && (
                          <Badge variant="secondary" className="bg-amber-100 text-amber-800 text-xs">
                            <AlertTriangle className="w-3 h-3 mr-1" />
                            Weryfikacja
                          </Badge>
                        )}
                      </div>
                      <h3 className="font-medium text-stone-900 text-sm mt-1 truncate">
                        {product.name || "Bez nazwy"}
                      </h3>
                      <div className="text-xs text-stone-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        {product.category && <span>{product.category}</span>}
                        {product.purchaseCost && (
                          <span>
                            {product.purchaseCost} zł
                            {product.marginPercent && (
                              <span className="text-emerald-600"> (+{product.marginPercent}%)</span>
                            )}
                          </span>
                        )}
                        {product.quantity && product.quantity > 1 && <span>× {product.quantity}</span>}
                      </div>
                    </div>
                    <Link to={`/produkt/${product.id}`}>
                      <Button variant="ghost" size="icon" className="shrink-0">
                        <ArrowLeft className="w-4 h-4 rotate-180" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </main>
    </div>
  );
}
