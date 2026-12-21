import { useState } from "react";
import { Plus, Trash2, Layers, ImageOff, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { driveThumb } from "@/lib/api";
import { attributesFor, splitMulti, type Dict } from "@/lib/dictionaries";
import type { Variant } from "@/lib/export";

/**
 * Warianty produktu (produkt z wariantami w WooCommerce), np. kuripe: Wzór, Odcień bambusa, Średnica rurki.
 * Kody: domyślnie każdy wariant ma własny Symbol (SKU) i EAN (decyzja 14.12); przy wyborze „tylko produkt nadrzędny”
 * (productData.codes = "parent") SKU i EAN ma rodzic, a warianty tylko swoją liczbę sztuk. Ilość rodzica = suma sztuk wariantów.
 * Atrybuty wariantów wybiera się w zakładce Atrybuty („do wariantów”), tam też ich wartości → „Wygeneruj warianty”.
 * Zdjęcie wariantu (ze zdjęć produktu) jest dostępne, gdy produkt jest już zapisany (id).
 */
export default function VariantsEditor({ id, dicts, category, attrs, names, onNames, value, onChange, defaultVariant, onDefault, symbol, codesOnParent }: {
  id?: number; dicts: Dict[]; category: string; attrs: Record<string, string>;
  names: string[]; onNames: (n: string[]) => void;
  value: Variant[]; onChange: (v: Variant[]) => void;
  defaultVariant?: Record<string, string>; onDefault: (v: Record<string, string> | undefined) => void;
  symbol?: string; codesOnParent?: boolean;
}) {
  const [newName, setNewName] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const dictAttrs = attributesFor(dicts, category);
  const valuesOf = (n: string) => {
    const chosen = splitMulti(attrs[n]);
    return chosen.length ? chosen : dictAttrs.find((d) => d.name === n)?.values || [];
  };

  const addName = (n: string) => {
    const t = n.trim();
    if (t && !names.includes(t)) onNames([...names, t]);
    setNewName("");
  };
  const removeName = (n: string) => {
    onNames(names.filter((x) => x !== n));
    onChange(value.map((v) => { const vals = { ...v.values }; delete vals[n]; return { ...v, values: vals }; }).filter((v) => Object.keys(v.values).length));
  };
  const setRow = (i: number, patch: Partial<Variant>) => onChange(value.map((v, j) => (j === i ? { ...v, ...patch } : v)));
  const setVal = (i: number, n: string, x: string) => setRow(i, { values: { ...value[i].values, [n]: x } });
  const key = (vals: Record<string, string>) => names.map((n) => vals[n] || "").join("|");
  const label = (v: Variant) => names.map((n) => v.values[n]).filter(Boolean).join(", ") || "wariant";

  /** Jak „Wygeneruj warianty” w WooCommerce: wszystkie kombinacje wartości zaznaczonych w Atrybutach (pomija istniejące). */
  const generate = () => {
    if (!names.length) return alert("Najpierw zaznacz w zakładce Atrybuty, które atrybuty są „do wariantów”.");
    const lists = names.map((n) => splitMulti(attrs[n]));
    const brak = names.filter((_, i) => !lists[i].length);
    if (brak.length) return alert(`Zaznacz w zakładce Atrybuty wartości dla: ${brak.join(", ")}.`);
    let combos: Record<string, string>[] = [{}];
    names.forEach((n, i) => { combos = combos.flatMap((c) => lists[i].map((x) => ({ ...c, [n]: x }))); });
    const have = new Set(value.map((v) => key(v.values)));
    const add = combos.filter((c) => !have.has(key(c))).map((c) => ({ values: c, qty: 1, photo: "", price: "", salePrice: "" }));
    if (!add.length) return alert("Wszystkie kombinacje już są.");
    if (add.length > 30 && !confirm(`Powstanie ${add.length} wariantów. Kontynuować?`)) return;
    onChange([...value, ...add]);
  };

  const total = value.reduce((a, v) => a + (Number(v.qty) || 0), 0);
  const chip = "px-2.5 py-1 rounded-full text-xs border";
  const cell = "w-full h-8 rounded-md border border-stone-200 bg-white px-2 text-xs";
  const defKey = defaultVariant ? key(defaultVariant) : "";

  return (
    <div className="space-y-3">
      <p className="text-xs text-stone-500">
        {codesOnParent ? <>SKU{symbol && !/^R\d+$/.test(symbol) ? ` (${symbol})` : ""} i EAN ma tylko produkt nadrzędny – warianty nie mają własnego SKU ani EAN, tylko swoją liczbę sztuk.</>
          : "Każdy wariant ma własne SKU i EAN (osobny towar w Subiekcie) i swoją liczbę sztuk."}
        Sklep odejmuje sztuki wariantu i ukrywa wyczerpany. Ilość produktu = suma ({total}).
      </p>

      <div>
        <Label className="text-xs text-stone-500">Atrybuty wariantów</Label>
        <div className="flex flex-wrap gap-1.5 mt-1">
          {names.map((n) => (
            <span key={n} className={`${chip} bg-stone-900 text-white border-stone-900 flex items-center gap-1`}>
              {n}<button type="button" onClick={() => removeName(n)} aria-label="Usuń">×</button>
            </span>
          ))}
          {!names.length && <span className="text-xs text-stone-500">Zaznacz „do wariantów” przy atrybucie w zakładce Atrybuty albo dodaj własny poniżej.</span>}
        </div>
        <div className="flex gap-2 mt-2">
          <Input className="h-8 text-xs" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="własny atrybut, np. Średnica rurki [mm]"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addName(newName); } }} />
          <Button type="button" size="sm" variant="outline" onClick={() => addName(newName)}><Plus className="w-4 h-4" /></Button>
        </div>
      </div>

      {value.length > 0 && (
        <div className="flex items-center gap-2">
          <Label className="text-xs text-stone-500 shrink-0">Domyślny wariant</Label>
          <select className={cell} value={defKey} onChange={(e) => {
            const v = value.find((x) => key(x.values) === e.target.value);
            onDefault(v ? { ...v.values } : undefined);
          }}>
            <option value="">— brak —</option>
            {value.map((v, i) => <option key={i} value={key(v.values)}>{label(v)}</option>)}
          </select>
        </div>
      )}

      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" className="flex-1" disabled={!names.length} onClick={generate}>
          <Layers className="w-4 h-4 mr-1" /> Wygeneruj warianty
        </Button>
        <Button type="button" size="sm" variant="outline" className="flex-1" disabled={!names.length}
          onClick={() => { onChange([...value, { values: Object.fromEntries(names.map((n) => [n, ""])), qty: 1, photo: "", price: "", salePrice: "" }]); setOpen(value.length); }}>
          <Plus className="w-4 h-4 mr-1" /> Dodaj ręcznie
        </Button>
      </div>
      <p className="text-[11px] text-stone-500 -mt-1">{value.length} wariantów. Usuń kombinacje, których fizycznie nie ma, i wpisz liczbę sztuk. {codesOnParent ? "" : "Każdy wariant dostaje przy zapisie własny Symbol (SKU) i EAN wewnętrzny. "}Cenę, wymiary i wagę wariantu ustawisz po rozwinięciu (strzałka).</p>

      <div className="space-y-1.5">
        {value.map((v, i) => (
          <div key={i} className="rounded-md border border-stone-200">
            <div className="flex items-center gap-2 p-1.5">
              <span className="text-[11px] text-stone-400 w-6 text-right">#{i + 1}</span>
              <span title="Zdjęcie wariantu ustawiasz na górze, przy zdjęciach" className="shrink-0 w-9 h-9 rounded bg-stone-100 overflow-hidden flex items-center justify-center">
                {v.photo && !v.photo.startsWith("#") && id ? <img src={driveThumb(v.photo, 120)} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  : v.photo ? <span className="text-[10px] text-stone-500">zdj. {Number(v.photo.slice(1)) + 1}</span> : <ImageOff className="w-4 h-4 text-stone-400" />}
              </span>
              <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {names.map((n) => (
                  <select key={n} className={cell} value={v.values[n] || ""} onChange={(e) => setVal(i, n, e.target.value)} title={n}>
                    <option value="">{n}…</option>
                    {[...new Set([...valuesOf(n), ...(v.values[n] ? [v.values[n]] : [])])].map((o) => <option key={o}>{o}</option>)}
                  </select>
                ))}
                <input className={cell} inputMode="numeric" placeholder="szt." title="Sztuk"
                  value={String(v.qty ?? "")} onChange={(e) => setRow(i, { qty: parseInt(e.target.value) || 0 })} />
              </div>
              <span className="text-[10px] text-stone-500 font-mono text-right leading-tight w-16 shrink-0" title={v.ean ? `EAN ${v.ean}${v.gtin ? ` · GS1 ${v.gtin}` : ""}` : "Symbol i EAN nadadzą się przy zapisie"}>
                {codesOnParent ? (v.gtin ? <span className="text-emerald-700">GS1</span> : "bez kodu") : v.sku ? <>SKU {v.sku}{v.gtin && <span className="block text-emerald-700">GS1</span>}</> : "SKU przy zapisie"}
              </span>
              {defKey && defKey === key(v.values) && <span className="text-[10px] text-emerald-700">domyślny</span>}
              <button type="button" onClick={() => setOpen(open === i ? null : i)} className="text-stone-600 text-xs flex items-center" title="Edytuj">
                {open === i ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-red-600" aria-label="Usuń wariant">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            {open === i && (
              <div className="grid grid-cols-2 gap-2 border-t border-stone-100 p-2">
                <div>
                  <Label className="text-[11px] text-stone-500">Cena (zł) – puste = jak produkt</Label>
                  <input className={`${cell} mt-0.5`} inputMode="decimal" value={String(v.price ?? "")} onChange={(e) => setRow(i, { price: e.target.value })} />
                </div>
                <div>
                  <Label className="text-[11px] text-stone-500">Cena promocyjna (zł)</Label>
                  <input className={`${cell} mt-0.5`} inputMode="decimal" value={String(v.salePrice ?? "")} onChange={(e) => setRow(i, { salePrice: e.target.value })} />
                </div>
                <div>
                  <Label className="text-[11px] text-stone-500">Wymiary wariantu (do opisu)</Label>
                  <input className={`${cell} mt-0.5`} placeholder="np. dł. 220 cm" value={String(v.productDimensions ?? "")} onChange={(e) => setRow(i, { productDimensions: e.target.value })} />
                </div>
                <div>
                  <Label className="text-[11px] text-stone-500">Waga (kg) – puste = jak produkt</Label>
                  <input className={`${cell} mt-0.5`} inputMode="decimal" value={String(v.weight ?? "")} onChange={(e) => setRow(i, { weight: e.target.value })} />
                </div>
                {v.sku && !codesOnParent && (
                  <div className="col-span-2 text-[11px] text-stone-600 font-mono">SKU {v.sku} · EAN {v.ean || "—"}{v.gtin ? ` · GS1 ${v.gtin}` : ""}</div>
                )}
                <div className="col-span-2">
                  <Label className="text-[11px] text-stone-500">Wymiary do wysyłki (dł. x szer. x wys. cm) – puste = jak produkt</Label>
                  <input className={`${cell} mt-0.5`} placeholder="np. 30 x 25 x 5" value={String(v.dimensions ?? "")} onChange={(e) => setRow(i, { dimensions: e.target.value })} />
                </div>
              </div>
            )}
          </div>
        ))}
        {value.length > 0 && <p className="text-[11px] text-stone-500">Zdjęcia wariantów wybierasz na górze, przy zdjęciach produktu.</p>}
      </div>
    </div>
  );
}
