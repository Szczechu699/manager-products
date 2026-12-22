import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { DictList } from "@/components/ProductEditDialog";
import { dictByField } from "@/lib/dictionaries";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { PurchaseTabs } from "@/components/SectionTabs";
import { ENTITIES } from "@contracts/index";
import { ArrowLeft, Plus, Truck, Package, Calendar } from "lucide-react";

export default function ShipmentsList() {
  // „Dodaj dostawę” z ekranu Start otwiera od razu formularz, a po zapisie przechodzi do dodawania produktów
  const [params] = useSearchParams();
  const fromStart = params.get("nowa") === "1";
  const navigate = useNavigate();
  const [open, setOpen] = useState(fromStart);
  const { data: settings } = trpc.settings.get.useQuery();
  const [newShipment, setNewShipment] = useState({ name: "", supplier: "", entity: "", currency: "PLN" });

  const { data: shipments, refetch } = trpc.shipments.list.useQuery({ lite: true });
  const createMutation = trpc.shipments.create.useMutation();

  const handleCreate = async () => {
    if (!newShipment.name || !newShipment.entity) return;
    const r = await createMutation.mutateAsync({
      name: newShipment.name,
      supplier: newShipment.supplier || undefined,
      entity: newShipment.entity,
      currency: newShipment.currency || "PLN",
    });
    setNewShipment({ name: "", supplier: "", entity: "", currency: "PLN" });
    setOpen(false);
    if (fromStart && r?.id) { navigate(`/rejestracja/${r.id}`); return; }
    refetch();
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4">
        <div className="max-w-4xl lg:max-w-none mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/" className="mp-back p-1">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <h1 className="text-lg font-semibold">Zakupy i dostawy</h1>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="bg-stone-700 hover:bg-stone-600">
                <Plus className="w-4 h-4 mr-1" />
                Nowa dostawa
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Nowa dostawa</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-4">
                <div>
                  <Label>Nazwa dostawy</Label>
                  <Input
                    value={newShipment.name}
                    onChange={(e) => setNewShipment((p) => ({ ...p, name: e.target.value }))}
                    placeholder="np. Dostawa 15.01 - hurtownia X"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Dostawca (opcjonalnie)</Label>
                  <Input
                    value={newShipment.supplier}
                    onChange={(e) => setNewShipment((p) => ({ ...p, supplier: e.target.value }))}
                    placeholder="np. Hurtownia ABC"
                    className="mt-1"
                    list="dl-suppliers"
                  />
                  <DictList id="dl-suppliers" values={dictByField(settings?.dictionaries, "supplier")?.values} />
                </div>
                <div>
                  <Label>Podmiot (baza Subiekta)</Label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {ENTITIES.map((e) => (
                      <Button
                        key={e}
                        type="button"
                        variant={newShipment.entity === e ? "default" : "outline"}
                        onClick={() => setNewShipment((p) => ({ ...p, entity: e }))}
                      >
                        {e}
                      </Button>
                    ))}
                  </div>
                </div>
                <div>
                  <Label>Waluta zakupu</Label>
                  <Input
                    value={newShipment.currency}
                    onChange={(e) => setNewShipment((p) => ({ ...p, currency: e.target.value.toUpperCase().slice(0, 3) }))}
                    className="mt-1"
                  />
                </div>
                {createMutation.error && <p className="text-sm text-red-600">{String(createMutation.error.message)}</p>}
                <Button
                  className="w-full bg-stone-900 hover:bg-stone-800"
                  onClick={handleCreate}
                  disabled={createMutation.isPending || !newShipment.name || !newShipment.entity}
                >
                  {createMutation.isPending ? "Tworzenie..." : "Utwórz dostawę"}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="max-w-4xl lg:max-w-none mx-auto p-4 space-y-4">
        <PurchaseTabs />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shipments?.map((shipment: any) => (
            <Link key={shipment.id} to={`/dostawa/${shipment.id}`}>
              <Card className="bg-white border-stone-200 hover:border-stone-300 transition-colors">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center">
                        <Truck className="w-5 h-5 text-stone-500" />
                      </div>
                      <div>
                        <h3 className="font-medium text-stone-900">{shipment.name}</h3>
                        <div className="flex items-center gap-3 text-xs text-stone-500 mt-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(shipment.receivedAt).toLocaleDateString("pl-PL")}
                          </span>
                          <span className="flex items-center gap-1">
                            <Package className="w-3 h-3" />
                            {shipment.products.length} produktów
                          </span>
                          {shipment.entity && <span className="font-medium text-stone-700">{shipment.entity}</span>}
                        </div>
                      </div>
                    </div>
                    <Badge
                      className={
                        shipment.status === "active"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-stone-100 text-stone-600"
                      }
                    >
                      {shipment.status === "active" ? "Aktywna" : "Zamknięta"}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
