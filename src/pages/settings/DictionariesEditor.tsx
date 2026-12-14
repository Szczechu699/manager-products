import { useEffect, useState } from "react";
import { Plus, Trash2, Save, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/providers/trpc";
import WooSyncPanel from "@/components/WooSyncPanel";
import CategoryAttributesMap from "./CategoryAttributesMap";

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Item { key: number; wartosc: string; aktywna: boolean; orig?: string; uses?: number }
interface Edit {
  oldName: string; name: string; kind: string; type: string; categories: string[]; field: string;
  active: boolean; description: string; items: Item[];
}
let k = 1;

const TYPES: Record<string, string> = {
  lista: "Lista – jedna wartość", wiele: "Lista – kilka wartości", liczba: "Liczba (wpisywana)", tekst: "Tekst (wpisywany)",
};
const FIELDS: Record<string, string> = {
  "": "—", origin: "Pochodzenie (origin)", material: "Materiał (material)", tags: "Znaczniki (tags)", supplier: "Dostawca (przy dostawie)", location: "Lokalizacja", packageNo: "Nr opakowania", shippingClass: "Klasa wysyłkowa (podpowiedzi)",
};

/** Trzy osobne grupy, żeby atrybuty sklepu nie mieszały się z wewnętrznymi. Rodzaj zmienia się w polu „Rodzaj”. */
const GROUPS = [
  { kind: "atrybut", title: "Atrybuty WooCommerce", hint: "Trafiają do sklepu (eksport CSV, synchronizacja). Jeśli któryś nie powinien – zmień mu „Rodzaj” na wewnętrzny.", box: "bg-white border-stone-200" },
  { kind: "wewnetrzny", title: "Atrybuty wewnętrzne", hint: "Tylko w aplikacji (Dane wewnętrzne, wycena, filtry) – nie idą do sklepu.", box: "bg-amber-50/60 border-amber-200" },
  { kind: "slownik", title: "Słowniki (podpowiedzi)", hint: "Dostawcy, znaczniki i inne listy podpowiedzi przy wpisywaniu.", box: "bg-stone-50 border-stone-200" },
];

/** Słowniki i atrybuty sklepu: Kolor, Materiał, Kraj pochodzenia, Plemię, Zapięcie…, Dostawcy, Znaczniki. */
export default function DictionariesEditor({ admin }: { admin: boolean }) {
  const { data, refetch } = trpc.dict.get.useQuery();
  const save = trpc.dict.save.useMutation();
  const del = trpc.dict.delete.useMutation();
  const [sel, setSel] = useState<string>("");
  const [e, setE] = useState<Edit | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newValue, setNewValue] = useState("");
  const [msg, setMsg] = useState("");
  const [view, setView] = useState<"slowniki" | "mapa">("slowniki");

  const dicts: any[] = data?.dictionaries || [];
  const allCats: string[] = (data?.categories || []).map((c: any) => c.sciezka);

  useEffect(() => {
    if (!data || dirty) return;
    const d = dicts.find((x) => x.name === sel) || (sel === "__new" ? null : dicts[0]);
    if (sel === "__new") return;
    if (!d) { setE(null); return; }
    if (!sel) setSel(d.name);
    setE({
      oldName: d.name, name: d.name, kind: d.kind, type: d.type, categories: d.categories || [], field: d.field || "",
      active: d.active, description: d.description || "",
      items: d.items.map((i: any) => ({ key: k++, wartosc: i.wartosc, aktywna: i.aktywna, orig: i.wartosc, uses: i.uses })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, sel, dirty]);

  const upd = (fn: (x: Edit) => Edit) => { setE((x) => (x ? fn(x) : x)); setDirty(true); setMsg(""); };

  const pick = (name: string) => {
    if (dirty && !confirm("Masz niezapisane zmiany. Porzucić je?")) return;
    setDirty(false);
    setSel(name);
    if (name === "__new") {
      setE({ oldName: "", name: "", kind: "atrybut", type: "lista", categories: [], field: "", active: true, description: "", items: [] });
    }
  };

  const addValues = () => {
    const vals = newValue.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    if (!vals.length || !e) return;
    const have = new Set(e.items.map((i) => i.wartosc.toLowerCase()));
    upd((x) => ({ ...x, items: [...x.items, ...vals.filter((v) => !have.has(v.toLowerCase())).map((v) => ({ key: k++, wartosc: v, aktywna: true }))] }));
    setNewValue("");
  };

  const doSave = async () => {
    if (!e) return;
    if (!e.name.trim()) return alert("Podaj nazwę");
    const renames = e.items.filter((i) => i.orig && i.orig !== i.wartosc.trim() && i.wartosc.trim()).map((i) => ({ from: i.orig, to: i.wartosc.trim() }));
    const res = await save.mutateAsync({
      oldName: e.oldName, name: e.name.trim(), kind: e.kind, type: e.type, categories: e.categories, field: e.field,
      active: e.active, description: e.description,
      items: e.items.map((i) => ({ wartosc: i.wartosc.trim(), aktywna: i.aktywna })), renames,
    });
    setDirty(false);
    setSel(e.name.trim());
    setMsg(`Zapisano ${res.saved} wartości${res.productsUpdated ? `, poprawiono ${res.productsUpdated} produktów` : ""}.` + (res.shop ? ` ${res.shop}` : ""));
    refetch();
  };

  const doDelete = async () => {
    if (!e?.oldName || !confirm(`Usunąć słownik „${e.oldName}”? Produkty zachowają wpisane wartości.`)) return;
    await del.mutateAsync({ name: e.oldName });
    setDirty(false);
    setSel("");
    refetch();
  };

  if (!data) return <p className="text-sm text-stone-500 p-4">Wczytuję…</p>;
  const sl = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  const tabBtn = (v: typeof view, l: string) => (
    <button onClick={() => setView(v)} className={`flex-1 py-2 text-sm rounded-md ${view === v ? "bg-stone-900 text-white" : "bg-white border border-stone-200"}`}>{l}</button>
  );

  if (view === "mapa") {
    return (
      <div className="space-y-3">
        <div className="flex gap-2">{tabBtn("slowniki", "Słowniki i atrybuty")}{tabBtn("mapa", "Atrybuty kategorii")}</div>
        <CategoryAttributesMap admin={admin} dicts={dicts} categories={allCats} onSaved={() => refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2 lg:max-w-xl">{tabBtn("slowniki", "Słowniki i atrybuty")}{tabBtn("mapa", "Atrybuty kategorii")}</div>
      {/* Komputer: lista po lewej, edycja wybranego po prawej (przyklejona) */}
      <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-5 lg:items-start">
      <div className="space-y-3">
      {admin && <WooSyncPanel />}
      <p className="text-sm text-stone-600">
        Atrybuty to te same pola co „Nazwa atrybutu / Wartości atrybutu” w WooCommerce – trafiają do eksportu CSV.
        Atrybuty wewnętrzne (np. kolory dominujące) są tylko w aplikacji, bez eksportu. Słowniki (Dostawcy, Znaczniki) to tylko podpowiedzi. Zmiana nazwy wartości poprawia ją też w produktach.
      </p>

      {GROUPS.map((g) => {
        const list = dicts.filter((d: any) => (g.kind === "atrybut" ? !["wewnetrzny", "slownik"].includes(d.kind) : d.kind === g.kind));
        return (
          <div key={g.kind} className={`rounded-lg border p-2.5 ${g.box}`}>
            <p className="text-xs font-semibold text-stone-700">{g.title} <span className="font-normal text-stone-500">· {list.length}</span></p>
            <p className="text-[11px] text-stone-500 mb-2">{g.hint}</p>
            <div className="flex flex-wrap gap-1.5">
              {list.map((d: any) => (
                <button key={d.name} onClick={() => pick(d.name)}
                  className={`px-2.5 py-1 rounded-full text-xs lg:text-[13px] border ${sel === d.name ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-200"} ${d.active ? "" : "opacity-50"}`}>
                  {d.name} <span className="opacity-60">{d.type === "liczba" || d.type === "tekst" ? "" : d.items.length}</span>
                </button>
              ))}
              {!list.length && <span className="text-[11px] text-stone-400">brak</span>}
            </div>
          </div>
        );
      })}
      {admin && (
        <button onClick={() => pick("__new")} className="px-2.5 py-1 rounded-full text-xs border border-dashed border-stone-400 bg-white">
          <Plus className="w-3 h-3 inline" /> Nowy atrybut lub słownik
        </button>
      )}
      </div>

      <div className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
      {!e && <p className="hidden lg:block text-sm text-stone-500 border border-dashed border-stone-300 rounded-lg p-6 text-center">Wybierz atrybut lub słownik z listy po lewej, żeby go edytować.</p>}
      {e && (
        <Card className="bg-white">
          <CardContent className="p-4 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-stone-500">Nazwa (jak w WooCommerce)</Label>
                <Input className="mt-1" value={e.name} disabled={!admin} onChange={(ev) => upd((x) => ({ ...x, name: ev.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-stone-500">Rodzaj</Label>
                <select className={sl} value={e.kind} disabled={!admin} onChange={(ev) => upd((x) => ({ ...x, kind: ev.target.value }))}>
                  <option value="atrybut">Atrybut sklepu (eksport do Woo)</option>
                  <option value="wewnetrzny">Atrybut wewnętrzny (tylko w aplikacji)</option>
                  <option value="slownik">Słownik (tylko podpowiedzi)</option>
                </select>
              </div>
              <div>
                <Label className="text-xs text-stone-500">Typ pola</Label>
                <select className={sl} value={e.type} disabled={!admin} onChange={(ev) => upd((x) => ({ ...x, type: ev.target.value }))}>
                  {Object.entries(TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div>
                <Label className="text-xs text-stone-500">Przepisuj też do pola produktu</Label>
                <select className={sl} value={e.field} disabled={!admin} onChange={(ev) => upd((x) => ({ ...x, field: ev.target.value }))}>
                  {Object.entries(FIELDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>

            {e.kind !== "slownik" && (
              <div>
                <Label className="text-xs text-stone-500">Pokazuj dla kategorii {e.kind === "wewnetrzny" ? "(puste = dla wszystkich)" : "(puste = nieprzypisany, tylko z listy przy produkcie)"}</Label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {e.categories.map((c) => (
                    <span key={c} className="px-2 py-0.5 rounded-full text-xs bg-stone-100 flex items-center gap-1">
                      {c}
                      {admin && <button onClick={() => upd((x) => ({ ...x, categories: x.categories.filter((y) => y !== c) }))}><X className="w-3 h-3" /></button>}
                    </span>
                  ))}
                </div>
                {admin && (
                  <select className={sl} value="" onChange={(ev) => ev.target.value && upd((x) => ({ ...x, categories: [...x.categories, ev.target.value] }))}>
                    <option value="">+ dodaj kategorię…</option>
                    {allCats.filter((c) => !e.categories.includes(c)).map((c) => <option key={c}>{c}</option>)}
                  </select>
                )}
              </div>
            )}

            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={e.active} disabled={!admin} onChange={(ev) => upd((x) => ({ ...x, active: ev.target.checked }))} /> Aktywny
              </label>
              <Input className="flex-1 h-8" placeholder="Opis (opcjonalnie)" value={e.description} disabled={!admin}
                onChange={(ev) => upd((x) => ({ ...x, description: ev.target.value }))} />
            </div>

            {(e.type === "lista" || e.type === "wiele") && (
              <div className="border-t border-stone-100 pt-3">
                <p className="text-sm font-medium mb-2">Wartości ({e.items.length})</p>
                <div className="space-y-1">
                  {e.items.map((i) => (
                    <div key={i.key} className={`flex items-center gap-1 ${i.aktywna ? "" : "opacity-50"}`}>
                      <Input className="h-8 flex-1" value={i.wartosc} disabled={!admin}
                        onChange={(ev) => upd((x) => ({ ...x, items: x.items.map((y) => (y.key === i.key ? { ...y, wartosc: ev.target.value } : y)) }))} />
                      {i.orig && i.orig !== i.wartosc && <span className="text-[10px] text-amber-700" title={`było: ${i.orig}`}>zmieniona</span>}
                      {!!i.uses && <span className="text-[10px] text-stone-500 w-12 text-right">{i.uses} prod.</span>}
                      {admin && (
                        <>
                          <input type="checkbox" title="Aktywna" checked={i.aktywna}
                            onChange={(ev) => upd((x) => ({ ...x, items: x.items.map((y) => (y.key === i.key ? { ...y, aktywna: ev.target.checked } : y)) }))} />
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-red-600"
                            onClick={() => (!i.uses || confirm(`${i.uses} produktów ma „${i.wartosc}”. Zostanie im ta wartość. Usunąć z listy?`)) &&
                              upd((x) => ({ ...x, items: x.items.filter((y) => y.key !== i.key) }))}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
                {admin && (
                  <div className="flex gap-2 mt-2">
                    <Input className="h-9" placeholder="Nowa wartość (kilka po przecinku)" value={newValue}
                      onChange={(ev) => setNewValue(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && addValues()} />
                    <Button variant="outline" onClick={addValues}><Plus className="w-4 h-4" /></Button>
                  </div>
                )}
              </div>
            )}

            {msg && <p className="text-sm text-emerald-700">{msg}</p>}
            {(save.error || del.error) && <p className="text-sm text-red-600">{String((save.error || del.error)?.message)}</p>}
            {admin && (
              <div className="flex gap-2 pt-1">
                <Button className="flex-1" disabled={!dirty || save.isPending} onClick={doSave}>
                  {save.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Zapisz
                </Button>
                {dirty && <Button variant="outline" onClick={() => { setDirty(false); if (sel === "__new") setSel(""); }}>Cofnij</Button>}
                {e.oldName && <Button variant="ghost" className="text-red-600" onClick={doDelete}><Trash2 className="w-4 h-4" /></Button>}
              </div>
            )}
          </CardContent>
        </Card>
      )}
      </div>
      </div>
    </div>
  );
}
