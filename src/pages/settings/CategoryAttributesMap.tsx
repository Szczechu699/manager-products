import { useMemo, useState } from "react";
import { Save, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import CategoryPicker from "@/components/CategoryPicker";
import { trpc } from "@/providers/trpc";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Atrybuty kategorii: dla wybranej (pod)kategorii zaznaczasz, które atrybuty globalne pokazują się w „Dane produktu → Atrybuty”.
 * Przypisanie do kategorii nadrzędnej obejmuje też jej podkategorie.
 */
export default function CategoryAttributesMap({ admin, dicts, categories, onSaved }: {
  admin: boolean; dicts: any[]; categories: string[]; onSaved: () => void;
}) {
  const [cat, setCat] = useState("");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const save = trpc.dict.mapCategory.useMutation();
  const attrs = useMemo(() => dicts.filter((d) => d.kind === "atrybut" || d.kind === "wewnetrzny"), [dicts]);

  /** Skąd atrybut obowiązuje w tej kategorii: wszystkie / ta kategoria / kategoria nadrzędna / brak. */
  const source = (d: any, c = cat): { on: boolean; from?: string; all?: boolean } => {
    const cs: string[] = d.categories || [];
    if (!cs.length) return d.kind === "wewnetrzny" ? { on: true, all: true } : { on: false };
    if (cs.includes(c)) return { on: true };
    const parent = cs.find((x) => c.startsWith(x + " > "));
    return parent ? { on: true, from: parent } : { on: false };
  };

  const pickCat = (c: string) => {
    setCat(c);
    setChecked(new Set(attrs.filter((d) => source(d, c).on).map((d) => d.name)));
    setMsg("");
  };

  const doSave = async () => {
    const r = await save.mutateAsync({ category: cat, names: [...checked] });
    setMsg(`Zapisano (zmienione atrybuty: ${r.changed}).`);
    onSaved();
  };

  return (
    <Card className="bg-white">
      <CardContent className="p-4 space-y-3">
        <div>
          <p className="text-sm font-medium">Atrybuty kategorii</p>
          <p className="text-xs text-stone-500">
            Wybierz podkategorię i zaznacz atrybuty globalne, które mają się pokazywać przy produkcie z tej kategorii (Dane produktu → Atrybuty).
            Przypisanie do kategorii nadrzędnej obejmuje jej podkategorie. Nieprzypisane atrybuty można dodać przy produkcie z listy „Dodaj atrybut globalny”.
          </p>
        </div>
        <CategoryPicker paths={categories} value={cat} onChange={pickCat} />
        {cat && (
          <div className="space-y-1">
            {attrs.map((d) => {
              const s = source(d);
              const locked = !!s.from;
              return (
                <label key={d.name} className={`flex items-center gap-2 text-sm py-0.5 ${d.active ? "" : "opacity-50"}`}>
                  <input type="checkbox" disabled={!admin || locked} checked={checked.has(d.name)}
                    onChange={(e) => { const n = new Set(checked); if (e.target.checked) n.add(d.name); else n.delete(d.name); setChecked(n); }} />
                  <span>{d.name}</span>
                  {d.kind === "wewnetrzny" && <span className="text-[10px] text-stone-500">wewnętrzny</span>}
                  {s.all && <span className="text-[10px] text-amber-700">wewnętrzny dla wszystkich kategorii{admin ? " – odznacz, żeby ukryć tutaj" : ""}</span>}
                  {s.from && <span className="text-[10px] text-stone-500">z kategorii „{s.from}”</span>}
                </label>
              );
            })}
          </div>
        )}
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {save.error && <p className="text-sm text-red-600">{String(save.error.message)}</p>}
        {admin && cat && (
          <Button className="w-full" disabled={save.isPending} onClick={doSave}>
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Zapisz atrybuty kategorii
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
