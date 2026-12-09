import { useState } from "react";
import { Plus, Trash2, Layers, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/providers/trpc";
import { driveThumb } from "@/lib/api";
import { attributesFor, splitMulti, type Dict } from "@/lib/dictionaries";
import { variantAttrNames, type Variant } from "@/lib/export";

/**
 * Warianty do wyboru przez klienta (produkt zmienny w WooCommerce), np. kuripe: Wzór, Odcień bambusa, Średnica rurki.
 * Cały produkt ma jeden Symbol i jeden EAN – warianty nie dostają własnego SKU. Ilość produktu = suma sztuk wariantów.
 * Każdy wariant może mieć swoje zdjęcie (wybrane ze zdjęć produktu) – w sklepie podmienia główne zdjęcie po wyborze.
 */
export default function VariantsEditor({ id, dicts, category, value, onChange }: {
  id: number; dicts: Dict[]; category: string; value: Variant[]; onChange: (v: Variant[]) => void;
}) {
  const { data: p } = trpc.products.get.useQuery({ id });
  const [names, setNames] = useState<string[]>(() => variantAttrNames(value));
  const [newName, setNewName] = useState("");
  const [gen, setGen] = useState<Record<string, string>>({});
  const [pickFor, setPickFor] = useState<number | null>(null);
  const photos: string[] = p ? [p.packshotId, ...(p.detailPhotos || []), ...(p.rawPhotos || [])].filter(Boolean) : [];
  const attrs = attributesFor(dicts, category);
  const valuesOf = (n: string) => attrs.find((d) => d.name === n)?.values || [];
  const on = names.length > 0 || value.length > 0;

  const addName = (n: string) => {
    const t = n.trim();
    if (t && !names.includes(t)) setNames([...names, t]);
    setNewName("");
  };
  const removeName = (n: string) => {
    setNames(names.filter((x) => x !== n));
    onChange(value.map((v) => { const vals = { ...v.values }; delete vals[n]; return { ...v, values: vals }; }).filter((v) => Object.keys(v.values).length));
  };
  const setRow = (i: number, patch: Partial<Variant>) => onChange(value.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const setVal = (i: number, n: string, x: string) => setRow(i, { values: { ...value[i].values, [n]: x } });
  const key = (v: Variant) => names.map((n) => v.values[n] || "").join("|");

  /** Wszystkie kombinacje wpisanych wartości (pomija te, które już są). */
  const generate = () => {
    const lists = names.map((n) => splitMulti(gen[n]));
    if (lists.some((l) => !l.length)) return alert("Wpisz wartości dla każdego atrybutu (po przecinku).");
    let combos: Record<string, string>[] = [{}];
    names.forEach((n, i) => { combos = combos.flatMap((c) => lists[i].map((x) => ({ ...c, [n]: x }))); });
    const have = new Set(value.map(key));
    const add = combos.filter((c) => !have.has(names.map((n) => c[n]).join("|"))).map((c) => ({ values: c, qty: 1, photo: "", price: "" }));
    onChange([...value, ...add]);
  };

  if (!on) {
    return (
      <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setNames(["Wzór"])}>
        <Layers className="w-4 h-4 mr-1" /> Dodaj warianty do wyboru (wzór, odcień, rozmiar…)
      </Button>
    );
  }
  const total = value.reduce((a, v) => a + (Number(v.qty) || 0), 0);
  const chip = "px-2.5 py-1 rounded-full text-xs border";

  return (
    <div className="rounded-lg border border-stone-200 p-3 space-y-3">
      <div>
        <p className="text-sm font-medium flex items-center gap-1"><Layers className="w-4 h-4" /> Warianty (klient wybiera w sklepie)</p>
        <p className="text-xs text-stone-500">Jeden Symbol i EAN na cały produkt – warianty nie mają własnego SKU. Każdy wariant ma swoje sztuki: sklep sam je odejmuje i ukrywa wyczerpany wariant. Ilość produktu = suma ({total}).</p>
      </div>

      <div>
        <Label className="text-xs text-stone-500">Atrybuty wariantów</Label>
        <div className="flex flex-wrap gap-1.5 mt-1">
          {names.map((n) => (
            <span key={n} className={`${chip} bg-stone-900 text-white border-stone-900 flex items-center gap-1`}>
              {n}<button type="button" onClick={() => removeName(n)} aria-label="Usuń">×</button>
            </span>
          ))}
          {attrs.filter((d) => !names.includes(d.name) && d.type !== "liczba").slice(0, 8).map((d) => (
            <button key={d.name} type="button" className={`${chip} bg-white text-stone-700 border-stone-200`} onClick={() => addName(d.name)}>+ {d.name}</button>
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="inny, np. Odcień bambusa, Średnica rurki [mm]"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addName(newName); } }} />
          <Button type="button" size="sm" variant="outline" onClick={() => addName(newName)}><Plus className="w-4 h-4" /></Button>
        </div>
      </div>

      {names.length > 0 && (
        <details className="rounded-md bg-stone-50 p-2">
          <summary className="text-xs cursor-pointer">Utwórz kombinacje z wartości</summary>
          <div className="space-y-2 mt-2">
            {names.map((n) => (
              <div key={n}>
                <Label className="text-xs text-stone-500">{n} – wartości po przecinku</Label>
                <Input className="mt-1" value={gen[n] || ""} onChange={(e) => setGen({ ...gen, [n]: e.target.value })}
                  placeholder={valuesOf(n).slice(0, 4).join(", ") || "np. jasny, ciemny"} />
              </div>
            ))}
            <Button type="button" size="sm" className="w-full" onClick={generate}>Dodaj wszystkie kombinacje</Button>
            <p className="text-[11px] text-stone-500">Potem usuń kombinacje, których fizycznie nie ma, i wpisz ile jest sztuk.</p>
          </div>
        </details>
      )}

      <div className="space-y-2">
        {value.map((v, i) => (
          <div key={i} className="rounded-md border border-stone-200 p-2 flex gap-2">
            <button type="button" onClick={() => setPickFor(pickFor === i ? null : i)} title="Zdjęcie wariantu"
              className="shrink-0 w-16 h-16 rounded-md bg-stone-100 overflow-hidden flex items-center justify-center">
              {v.photo ? <img src={driveThumb(v.photo, 200)} alt="" className="w-full h-full object-cover" /> : <ImageOff className="w-5 h-5 text-stone-400" />}
            </button>
            <div className="flex-1 grid grid-cols-2 gap-1.5">
              {names.map((n) => (
                <div key={n}>
                  <input list={`dl-var-${n}`} className="w-full h-8 rounded-md border border-stone-200 px-2 text-xs" placeholder={n}
                    value={v.values[n] || ""} onChange={(e) => setVal(i, n, e.target.value)} />
                  <datalist id={`dl-var-${n}`}>{valuesOf(n).map((o) => <option key={o} value={o} />)}</datalist>
                </div>
              ))}
              <input className="h-8 rounded-md border border-stone-200 px-2 text-xs" inputMode="numeric" placeholder="szt."
                value={String(v.qty ?? "")} onChange={(e) => setRow(i, { qty: parseInt(e.target.value) || 0 })} />
              <input className="h-8 rounded-md border border-stone-200 px-2 text-xs" inputMode="decimal" placeholder="cena (jak produkt)"
                value={String(v.price ?? "")} onChange={(e) => setRow(i, { price: e.target.value })} />
            </div>
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-red-600 self-start" aria-label="Usuń wariant">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        {pickFor !== null && value[pickFor] && (
          <div className="rounded-md bg-stone-50 p-2">
            <p className="text-xs mb-1">Zdjęcie dla: <b>{names.map((n) => value[pickFor].values[n]).filter(Boolean).join(", ") || "wariant"}</b></p>
            <div className="flex gap-1.5 overflow-x-auto">
              <button type="button" onClick={() => { setRow(pickFor, { photo: "" }); setPickFor(null); }}
                className="shrink-0 w-16 h-16 rounded-md border border-dashed border-stone-300 text-[10px] text-stone-500">bez zdjęcia</button>
              {photos.map((fid) => (
                <button key={fid} type="button" onClick={() => { setRow(pickFor, { photo: fid }); setPickFor(null); }}
                  className={`shrink-0 w-16 h-16 rounded-md overflow-hidden ${value[pickFor].photo === fid ? "ring-2 ring-emerald-500" : ""}`}>
                  <img src={driveThumb(fid, 200)} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
            <p className="text-[11px] text-stone-500 mt-1">Brakuje zdjęcia? Dodaj je wyżej w „Zdjęcia”, potem wybierz tutaj.</p>
          </div>
        )}
        <Button type="button" size="sm" variant="outline" className="w-full" disabled={!names.length}
          onClick={() => onChange([...value, { values: Object.fromEntries(names.map((n) => [n, ""])), qty: 1, photo: "", price: "" }])}>
          <Plus className="w-4 h-4 mr-1" /> Dodaj wariant
        </Button>
      </div>
    </div>
  );
}
