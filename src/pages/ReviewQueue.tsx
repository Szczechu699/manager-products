import { useState } from "react";
import { Link } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { ArrowLeft, CheckCircle2, Edit2, Save } from "lucide-react";
import { DEFAULT_CATEGORIES, REVIEW_FIELDS } from "@contracts/index";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Product = any;

const fieldLabels: Record<string, string> = {
  name: "Nazwa",
  category: "Kategoria",
  dimensions: "Wymiary",
  purchaseCost: "Koszt zakupu",
  suggestedPrice: "Cena sprzedaży",
};

export default function ReviewQueue() {
  const [filter, setFilter] = useState<string>("all");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    category: "",
    dimensions: "",
    purchaseCost: "",
    suggestedPrice: "",
    quantity: "1",
  });

  const { data: products, refetch } = trpc.products.list.useQuery(
    filter === "all" ? { needsReview: true } : { needsReview: true, missingField: filter }
  );

  const updateMutation = trpc.products.update.useMutation();
  const processMutation = trpc.products.processAI.useMutation();

  const openEdit = (product: Product) => {
    setEditingProduct(product);
    setEditForm({
      name: product.name || "",
      category: product.category || "",
      dimensions: product.dimensions || "",
      purchaseCost: product.purchaseCost || "",
      suggestedPrice: product.suggestedPrice || "",
      quantity: product.quantity?.toString() || "1",
    });
  };

  const handleSave = async () => {
    if (!editingProduct) return;
    await updateMutation.mutateAsync({
      id: editingProduct.id,
      name: editForm.name || undefined,
      category: editForm.category || undefined,
      dimensions: editForm.dimensions || undefined,
      purchaseCost: editForm.purchaseCost ? parseFloat(editForm.purchaseCost) : undefined,
      suggestedPrice: editForm.suggestedPrice ? parseFloat(editForm.suggestedPrice) : undefined,
      quantity: parseInt(editForm.quantity) || 1,
    });
    setEditingProduct(null);
    refetch();
  };

  const handleProcessAI = async (id: number) => {
    await processMutation.mutateAsync({ productId: id });
    refetch();
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <header className="bg-stone-900 text-stone-50 px-4 py-4">
        <div className="max-w-4xl mx-auto flex items-center gap-3">
          <Link to="/" className="p-1">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <h1 className="text-lg font-semibold">Kolejka uzupełnień</h1>
          <Badge variant="secondary" className="bg-amber-100 text-amber-800 ml-auto">
            {products?.length ?? 0}
          </Badge>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4">
        {/* Filtry */}
        <div className="flex gap-2 overflow-x-auto pb-3 mb-4 -mx-4 px-4">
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
        <div className="space-y-3">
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

      {/* Dialog edycji */}
      <Dialog open={!!editingProduct} onOpenChange={() => setEditingProduct(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Uzupełnij dane produktu</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-4">
            <div>
              <Label>Nazwa</Label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Kategoria</Label>
              <Select
                value={editForm.category}
                onValueChange={(v) => setEditForm((p) => ({ ...p, category: v }))}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Wybierz" />
                </SelectTrigger>
                <SelectContent>
                  {DEFAULT_CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Wymiary</Label>
              <Input
                value={editForm.dimensions}
                onChange={(e) => setEditForm((p) => ({ ...p, dimensions: e.target.value }))}
                placeholder="np. 10 x 5 x 3 cm"
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Koszt zakupu</Label>
                <Input
                  type="number"
                  value={editForm.purchaseCost}
                  onChange={(e) => setEditForm((p) => ({ ...p, purchaseCost: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Cena sprzedaży</Label>
                <Input
                  type="number"
                  value={editForm.suggestedPrice}
                  onChange={(e) => setEditForm((p) => ({ ...p, suggestedPrice: e.target.value }))}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label>Ilość sztuk</Label>
              <Input
                type="number"
                min="1"
                value={editForm.quantity}
                onChange={(e) => setEditForm((p) => ({ ...p, quantity: e.target.value }))}
                className="mt-1"
              />
            </div>
            <Button
              className="w-full bg-stone-900 hover:bg-stone-800"
              onClick={handleSave}
              disabled={updateMutation.isPending}
            >
              <Save className="w-4 h-4 mr-2" />
              {updateMutation.isPending ? "Zapisywanie..." : "Zapisz i oznacz jako gotowe"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
