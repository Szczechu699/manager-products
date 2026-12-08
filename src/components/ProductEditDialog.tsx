import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CategoryPicker from "@/components/CategoryPicker";
import AttributeFields from "@/components/AttributeFields";
import { trpc } from "@/providers/trpc";
import { dictByField, productAttributes, type Dict } from "@/lib/dictionaries";

/* eslint-disable @typescript-eslint/no-explicit-any */
const empty = {
  name: "", category: "", origin: "", material: "", dimensions: "", weight: "",
  purchaseCost: "", suggestedPrice: "", quantity: "1", descriptionRaw: "", usp: "", tags: "", location: "", packageNo: "",
};

/** Lista podpowiedzi ze słownika (Ustawienia → Słowniki). Można wpisać też inną wartość. */
export function DictList({ id, values }: { id: string; values?: string[] }) {
  return (
    <datalist id={id}>
      {(values || []).map((v) => <option key={v} value={v} />)}
    </datalist>
  );
}

export default function ProductEditDialog({ product, onClose, onSaved, title = "Edytuj produkt" }: {
  product: any | null; onClose: () => void; onSaved?: () => void; title?: string;
}) {
  const [f, setF] = useState(empty);
  const [attrs, setAttrs] = useState<Record<string, string>>({});
  const { data: settings } = trpc.settings.get.useQuery();
  const update = trpc.products.update.useMutation();
  const dicts: Dict[] = settings?.dictionaries || [];
  const tagsDict = dictByField(dicts, "tags");

  useEffect(() => {
    if (!product) return;
    const o: any = { ...empty };
    Object.keys(empty).forEach((k) => { if (product[k] !== undefined && product[k] !== null) o[k] = String(product[k]); });
    setF(o);
    setAttrs(productAttributes(product, dicts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, settings]);

  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = async () => {
    await update.mutateAsync({
      id: product.id, ...f, attributes: attrs,
      purchaseCost: f.purchaseCost, suggestedPrice: f.suggestedPrice, quantity: parseInt(f.quantity) || 1,
    });
    onSaved?.();
    onClose();
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}{product?.productId ? ` · ${product.productId}` : ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 mt-2">
          <div>
            <Label>Nazwa</Label>
            <Input className="mt-1" value={f.name} onChange={set("name")} />
          </div>
          <CategoryPicker paths={settings?.categories || []} value={f.category} onChange={(v) => setF((p) => ({ ...p, category: v }))} />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Wymiary</Label>
              <Input className="mt-1" value={f.dimensions} onChange={set("dimensions")} placeholder="10 x 5 x 3 cm" />
            </div>
            <div>
              <Label>Waga (kg)</Label>
              <Input className="mt-1" inputMode="decimal" value={f.weight} onChange={set("weight")} />
            </div>
            <div>
              <Label>Koszt zakupu</Label>
              <Input className="mt-1" inputMode="decimal" value={f.purchaseCost} onChange={set("purchaseCost")} />
            </div>
            <div>
              <Label>Cena sprzedaży</Label>
              <Input className="mt-1" inputMode="decimal" value={f.suggestedPrice} onChange={set("suggestedPrice")} />
            </div>
            <div>
              <Label>Ilość sztuk</Label>
              <Input className="mt-1" inputMode="numeric" value={f.quantity} onChange={set("quantity")} />
            </div>
            <div>
              <Label>Znaczniki</Label>
              <Input className="mt-1" list="dl-tags" value={f.tags} onChange={set("tags")} placeholder="po przecinku" />
              <DictList id="dl-tags" values={tagsDict?.values} />
            </div>
            <div>
              <Label>Lokalizacja</Label>
              <Input className="mt-1" list="dl-loc" value={f.location} onChange={set("location")} />
              <DictList id="dl-loc" values={dictByField(dicts, "location")?.values} />
            </div>
            <div>
              <Label>Nr opakowania</Label>
              <Input className="mt-1" list="dl-pack" value={f.packageNo} onChange={set("packageNo")} />
              <DictList id="dl-pack" values={dictByField(dicts, "packageNo")?.values} />
            </div>
          </div>
          <div className="border-t border-stone-100 pt-3">
            <p className="text-sm font-medium mb-2">Atrybuty sklepu</p>
            <AttributeFields dicts={dicts} category={f.category} value={attrs} onChange={setAttrs} />
          </div>
          <div>
            <Label>Cechy / opis surowy</Label>
            <Textarea className="mt-1" rows={3} value={f.descriptionRaw} onChange={set("descriptionRaw")} />
          </div>
          <div>
            <Label>Wyróżniki (USP)</Label>
            <Textarea className="mt-1" rows={2} value={f.usp} onChange={set("usp")} />
          </div>
          {update.error && <p className="text-sm text-red-600">{String(update.error.message)}</p>}
          <Button className="w-full" onClick={save} disabled={update.isPending}>
            <Save className="w-4 h-4 mr-2" />
            {update.isPending ? "Zapisywanie..." : "Zapisz"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
