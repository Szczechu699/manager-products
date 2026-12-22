import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, CheckCircle2, Edit2 } from "lucide-react";
import { REVIEW_FIELDS } from "@contracts/index";
import { FillTabs } from "@/components/SectionTabs";
import ProductEditDialog from "@/components/ProductEditDialog";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Product = any;

const fieldLabels: Record<string, string> = {
  name: "Nazwa",
  category: "Kategoria",
  dimensions: "Wymiary do wysyłki",
  purchaseCost: "Koszt zakupu",
  suggestedPrice: "Cena sprzedaży",
};

export default function ReviewQueue() {
  const [filter, setFilter] = useState<string>("all");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);


  const { data: products, refetch } = trpc.products.list.useQuery(
    filter === "all" ? { needsReview: true } : { needsReview: true, missingField: filter }
  );

  const processMutation = trpc.products.processAI.useMutation();

  const openEdit = (product: Product) => setEditingProduct(product);

  const handleProcessAI = async (id: number) => {
    await processMutation.mutateAsync({ productId: id });
    refetch();
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4">
        <div className="max-w-4xl lg:max-w-none mx-auto flex items-center gap-3">
          <Link to="/" className="mp-back p-1">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-lg font-semibold">Do uzupełnienia</h1>
          <Badge variant="secondary" className="bg-amber-100 text-amber-800 ml-auto">
            {products?.length ?? 0}
          </Badge>
        </div>
      </header>

      <main className="max-w-4xl lg:max-w-none mx-auto p-4">
        <FillTabs />
        {/* Filtry */}
        <div className="mt-4 flex gap-2 lg:flex-wrap overflow-x-auto pb-3 mb-4 -mx-4 px-4">
          <Button
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
            className="shrink-0"
          >
            Wszystkie
          </Button>
          {REVIEW_FIELDS.slice(1).map((field) => (
            <Button
              key={field}
              variant={filter === field ? "default" : "outline"}
              size="sm"
              onClick={() => setFilter(field)}
              className="shrink-0"
            >
              Brak: {fieldLabels[field] || field}
            </Button>
          ))}
        </div>

        {/* Lista */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
          {products?.length === 0 && (
            <Card className="bg-white border-stone-200">
              <CardContent className="p-8 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
                <p className="text-stone-600">Wszystko uzupełnione. Świetna robota.</p>
              </CardContent>
            </Card>
          )}

          {products?.map((product) => {
            const missing = (product.reviewFields as string[] | null) || [];
            return (
              <Card key={product.id} className="bg-white border-stone-200">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs text-stone-400">{product.productId}</span>
                        {missing.map((f) => (
                          <Badge key={f} variant="secondary" className="bg-amber-100 text-amber-800 text-xs">
                            brak: {fieldLabels[f] || f}
                          </Badge>
                        ))}
                      </div>
                      <h3 className="font-medium text-stone-900 mt-1 truncate">
                        {product.name || "Bez nazwy"}
                      </h3>
                      <div className="text-sm text-stone-500 mt-1 space-y-0.5">
                        {product.category && <p>Kategoria: {product.category}</p>}
                        {product.purchaseCost && (
                          <p>
                            Koszt: {product.purchaseCost} zł
                            {product.suggestedPrice && ` → ${product.suggestedPrice} zł`}
                            {product.marginPercent && (
                              <span className="text-emerald-600 ml-1">(+{product.marginPercent}%)</span>
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 shrink-0">
                      <Button size="sm" variant="outline" onClick={() => openEdit(product)}>
                        <Edit2 className="w-3 h-3 mr-1" />
                        Uzupełnij
                      </Button>
                      {product.status === "w_trakcie_obrobki" && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleProcessAI(product.id)}
                          disabled={processMutation.isPending}
                        >
                          {processMutation.isPending ? "..." : "Przetwórz AI"}
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </main>

      <ProductEditDialog product={editingProduct} title="Uzupełnij dane" onClose={() => setEditingProduct(null)} onSaved={() => refetch()} />
    </div>
  );
}
