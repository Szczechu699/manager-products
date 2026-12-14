import { useEffect, useState } from "react";
import { Save, Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/providers/trpc";
import type { Dict } from "@/lib/dictionaries";
import { readLists, rateKey, roundPrice, SETTINGS_KEY, type PriceList } from "@/lib/pricing";

const sl = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";
const num = (v: string) => parseFloat(v.replace(",", ".")) || 0;

/** Ustawienia → Wycena: cenniki z parametrów (stawka za rząd wg rodzaju i wielkości koralików). */
export default function PricingPanel({ admin }: { admin: boolean }) {
  const { data } = trpc.settings.get.useQuery();
  const save = trpc.settings.save.useMutation();
  const [lists, setLists] = useState<PriceList[]>([]);
  const [ok, setOk] = useState(false);
  const dicts: Dict[] = data?.dictionaries || [];
  const categories: string[] = data?.categories || [];
  const choice = dicts.filter((d) => d.kind !== "slownik" && (d.type === "lista" || d.type === "wiele"));
  // Mnożnik: atrybuty liczbowe i listy z samymi liczbami (np. Liczba rzędów 1–5)
  const numeric = dicts.filter((d) => d.kind !== "slownik" && (d.type === "liczba" || ((d.type === "lista") && (d.values || []).length > 0 && (d.values || []).every((v) => /^\d+([.,]\d+)?$/.test(String(v).trim())))));
  /** Lista do wyboru podzielona na atrybuty WooCommerce i wewnętrzne. */
  const opts = (list: Dict[]) => (
    <>
      {[["Atrybuty WooCommerce", list.filter((d) => d.kind !== "wewnetrzny")], ["Atrybuty wewnętrzne", list.filter((d) => d.kind === "wewnetrzny")]].map(([label, ds]) =>
        (ds as Dict[]).length ? (
          <optgroup key={label as string} label={label as string}>
            {(ds as Dict[]).map((d) => <option key={d.name}>{d.name}</option>)}
          </optgroup>
        ) : null)}
    </>
  );
  const values = (name: string) => dicts.find((d) => d.name === name)?.values || [];

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (data) setLists(readLists(data[SETTINGS_KEY])); }, [data]);

  const upd = (i: number, fn: (l: PriceList) => PriceList) => { setLists((ls) => ls.map((l, j) => (j === i ? fn(l) : l))); setOk(false); };

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">
        Cena dla klienta = stawka za rząd (wg rodzaju i wielkości koralików) × liczba rzędów + stała dopłata, zaokrąglona w górę.
        Parametry wybierasz spośród atrybutów WooCommerce i wewnętrznych (Ustawienia → Słowniki). Wycena pokazuje się przy cenie w „Dodaj produkt” i w edycji produktu, z przyciskiem „Użyj”.
      </p>
      {lists.map((l, i) => {
        const aVals = values(l.attrA);
        const bVals = l.attrB ? values(l.attrB) : [""];
        return (
          <Card key={i} className="bg-white">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Label className="text-xs text-stone-500">Nazwa cennika</Label>
                  <Input className="mt-1" value={l.name} disabled={!admin} onChange={(e) => upd(i, (x) => ({ ...x, name: e.target.value }))} />
                </div>
                {admin && (
                  <Button variant="outline" size="icon" title="Usuń cennik" onClick={() => { setLists((ls) => ls.filter((_, j) => j !== i)); setOk(false); }}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                )}
              </div>

              <div>
                <Label className="text-xs text-stone-500">Kategorie (z podkategoriami)</Label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {l.categories.map((c) => (
                    <span key={c} className="px-2 py-0.5 rounded-full text-xs bg-stone-100 flex items-center gap-1">
                      {c}
                      {admin && <button onClick={() => upd(i, (x) => ({ ...x, categories: x.categories.filter((y) => y !== c) }))}><X className="w-3 h-3" /></button>}
                    </span>
                  ))}
                </div>
                {admin && (
                  <select className={sl} value="" onChange={(e) => e.target.value && upd(i, (x) => ({ ...x, categories: [...x.categories, e.target.value] }))}>
                    <option value="">+ dodaj kategorię…</option>
                    {categories.filter((c) => !l.categories.includes(c)).map((c) => <option key={c}>{c}</option>)}
                  </select>
                )}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs text-stone-500">Parametr 1</Label>
                  <select className={sl} value={l.attrA} disabled={!admin} onChange={(e) => upd(i, (x) => ({ ...x, attrA: e.target.value }))}>
                    {opts(choice)}
                    {!choice.some((d) => d.name === l.attrA) && <option>{l.attrA}</option>}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-stone-500">Parametr 2</Label>
                  <select className={sl} value={l.attrB} disabled={!admin} onChange={(e) => upd(i, (x) => ({ ...x, attrB: e.target.value }))}>
                    <option value="">— brak —</option>
                    {opts(choice)}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-stone-500">Mnożnik (liczba)</Label>
                  <select className={sl} value={l.rowsAttr} disabled={!admin} onChange={(e) => upd(i, (x) => ({ ...x, rowsAttr: e.target.value }))}>
                    <option value="">— brak (×1) —</option>
                    {opts(numeric)}
                  </select>
                </div>
              </div>

              <div>
                <Label className="text-xs text-stone-500">Stawki w zł{l.rowsAttr ? ` za 1 (${l.rowsAttr})` : ""}</Label>
                {!aVals.length && <p className="text-xs text-amber-700 mt-1">„{l.attrA}” nie ma wartości – dodaj je w Słownikach i atrybutach.</p>}
                <div className="overflow-x-auto mt-1">
                  <table className="text-sm">
                    {l.attrB && (
                      <thead>
                        <tr><th />{bVals.map((b) => <th key={b} className="px-1 pb-1 text-xs font-normal text-stone-500 text-left">{b}</th>)}</tr>
                      </thead>
                    )}
                    <tbody>
                      {aVals.map((a) => (
                        <tr key={a}>
                          <td className="pr-2 py-0.5 text-xs whitespace-nowrap">{a}</td>
                          {bVals.map((b) => (
                            <td key={b} className="px-1 py-0.5">
                              <Input className="h-8 w-20" inputMode="decimal" disabled={!admin} value={l.rates[rateKey(a, b)] ?? ""}
                                onChange={(e) => upd(i, (x) => {
                                  const rates = { ...x.rates };
                                  if (e.target.value.trim() === "") delete rates[rateKey(a, b)];
                                  else rates[rateKey(a, b)] = num(e.target.value);
                                  return { ...x, rates };
                                })} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs text-stone-500">Stała dopłata (zł)</Label>
                  <Input className="mt-1" inputMode="decimal" disabled={!admin} value={l.base || ""} onChange={(e) => upd(i, (x) => ({ ...x, base: num(e.target.value) }))} />
                </div>
                <div>
                  <Label className="text-xs text-stone-500">Zaokrąglenie</Label>
                  <select className={sl} value={l.rounding} disabled={!admin} onChange={(e) => upd(i, (x) => ({ ...x, rounding: e.target.value as PriceList["rounding"] }))}>
                    <option value="9">do …9 zł (np. {roundPrice(83, "9")})</option>
                    <option value="0">do pełnych 10 zł (np. {roundPrice(83, "0")})</option>
                    <option value="">do pełnej złotówki</option>
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-stone-500">Min. narzut na koszt (%)</Label>
                  <Input className="mt-1" inputMode="numeric" disabled={!admin} value={l.minMargin || ""} onChange={(e) => upd(i, (x) => ({ ...x, minMargin: num(e.target.value) }))} />
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}

      {save.error && <p className="text-sm text-red-600">{String(save.error.message)}</p>}
      {admin && (
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => {
            setLists((ls) => [...ls, { name: "Nowy cennik", categories: [], attrA: choice[0]?.name || "", attrB: "", rowsAttr: "", rates: {}, base: 0, rounding: "9", minMargin: 100 }]);
            setOk(false);
          }}>
            <Plus className="w-4 h-4 mr-2" />Dodaj cennik
          </Button>
          <Button className="flex-1" disabled={save.isPending} onClick={() => save.mutateAsync({ values: { [SETTINGS_KEY]: JSON.stringify(lists) } }).then(() => setOk(true))}>
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            {ok ? "Zapisano" : "Zapisz"}
          </Button>
        </div>
      )}
    </div>
  );
}
