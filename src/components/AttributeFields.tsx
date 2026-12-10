import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { attributesFor, splitMulti, type Dict } from "@/lib/dictionaries";

/**
 * Pola atrybutów sklepu dla wybranej kategorii – tylko te zmapowane w Ustawienia → Słowniki → Atrybuty kategorii.
 * Lista = jedna wartość, wiele = kilka (kliknij, żeby zaznaczyć), liczba / tekst = pole do wpisania.
 * variantNames: atrybuty „do wariantów” (produkt z wariantami) – zawsze wybór kilku wartości, z nich powstają warianty.
 */
export default function AttributeFields({ dicts, category, value, onChange, highlight, variantNames, onToggleVariant }: {
  dicts?: Dict[]; category: string; value: Record<string, string>; onChange: (v: Record<string, string>) => void; highlight?: Set<string>;
  variantNames?: string[]; onToggleVariant?: (name: string) => void;
}) {
  const list = attributesFor(dicts, category);
  if (!list.length) return null;
  const set = (name: string, v: string) => onChange({ ...value, [name]: v });
  const sel = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  return (
    <div className="space-y-3">
      {list.map((d) => {
        const v = value[d.name] || "";
        const hl = highlight?.has("attr:" + d.name) ? "ring-2 ring-emerald-400 rounded-md" : "";
        const forVariants = !!variantNames?.includes(d.name);
        const canVary = !!onToggleVariant && d.kind === "atrybut" && (d.type === "lista" || d.type === "wiele");
        const label = (
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs text-stone-500">{d.name}</Label>
            {canVary && (
              <label className="flex items-center gap-1 text-[11px] text-stone-600">
                <input type="checkbox" checked={forVariants} onChange={() => onToggleVariant!(d.name)} /> do wariantów
              </label>
            )}
          </div>
        );
        if (d.type === "wiele" || forVariants) {
          const chosen = splitMulti(v);
          const opts = [...d.values, ...chosen.filter((c) => !d.values.includes(c))];
          const toggle = (o: string) => set(d.name, (chosen.includes(o) ? chosen.filter((c) => c !== o) : [...chosen, o]).join(", "));
          return (
            <div key={d.name} className={hl}>
              {label}
              <div className="flex flex-wrap gap-1.5 mt-1">
                {opts.map((o) => (
                  <button key={o} type="button" onClick={() => toggle(o)}
                    className={`px-2.5 py-1 rounded-full text-xs border ${chosen.includes(o) ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-700 border-stone-200"}`}>
                    {o}
                  </button>
                ))}
              </div>
              {forVariants && <p className="text-[11px] text-stone-500 mt-1">Zaznacz wartości, które są fizycznie – z nich „Wygeneruj warianty”.</p>}
            </div>
          );
        }
        if (d.type === "lista") {
          const opts = v && !d.values.includes(v) ? [...d.values, v] : d.values;
          return (
            <div key={d.name} className={hl}>
              {label}
              <select className={sel} value={v} onChange={(e) => set(d.name, e.target.value)}>
                <option value="">—</option>
                {opts.map((o) => <option key={o}>{o}</option>)}
              </select>
            </div>
          );
        }
        return (
          <div key={d.name} className={hl}>
            {label}
            <Input className="mt-1" inputMode={d.type === "liczba" ? "decimal" : undefined} value={v} onChange={(e) => set(d.name, e.target.value)} />
          </div>
        );
      })}
    </div>
  );
}
