import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { trpc } from "@/providers/trpc";
import { assignedTo, shopAttributesFor, internalAttributesFor, splitMulti, type Dict } from "@/lib/dictionaries";

/**
 * Pola atrybutów. mode="sklep": tylko atrybuty przypisane do kategorii (+ wypełnione + dodane ręcznie z listy globalnych,
 * z opcją „przypisz do tej kategorii”, żeby następnym razem pokazały się same). mode="wewnetrzne": atrybuty wewnętrzne.
 * Lista = jedna wartość, wiele = kilka (kliknij, żeby zaznaczyć), liczba / tekst = pole do wpisania.
 * variantNames: atrybuty „do wariantów” (produkt z wariantami) – zawsze wybór kilku wartości, z nich powstają warianty.
 */
export default function AttributeFields({ dicts, category, value, onChange, highlight, variantNames, onToggleVariant, mode = "sklep" }: {
  dicts?: Dict[]; category: string; value: Record<string, string>; onChange: (v: Record<string, string>) => void; highlight?: Set<string>;
  variantNames?: string[]; onToggleVariant?: (name: string) => void; mode?: "sklep" | "wewnetrzne";
}) {
  const [extra, setExtra] = useState<string[]>([]);
  const [assigned, setAssigned] = useState<Record<string, "busy" | "ok" | string>>({});
  const assign = trpc.dict.assignCategory.useMutation();
  const addAttr = trpc.dict.addAttribute.useMutation();
  const [newOpen, setNewOpen] = useState(false);
  const [na, setNa] = useState({ name: "", type: "lista", values: "" });
  const [naErr, setNaErr] = useState("");
  const [bulk, setBulk] = useState("");
  const list = mode === "sklep" ? shopAttributesFor(dicts, category, value, [...extra, ...(variantNames || [])]) : internalAttributesFor(dicts, category);
  const others = mode === "sklep" ? (dicts || []).filter((d) => d.kind === "atrybut" && !list.some((x) => x.name === d.name)) : [];
  const set = (name: string, v: string) => onChange({ ...value, [name]: v });
  const sel = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  const doAssign = async (name: string) => {
    setAssigned((a) => ({ ...a, [name]: "busy" }));
    try { await assign.mutateAsync({ category, name }); setAssigned((a) => ({ ...a, [name]: "ok" })); }
    catch (e) { setAssigned((a) => ({ ...a, [name]: (e as Error).message })); }
  };

  const createAttr = async () => {
    setNaErr("");
    try {
      const values = na.values.split(",").map((x) => x.trim()).filter(Boolean);
      const r: any = await addAttr.mutateAsync({ name: na.name.trim(), type: na.type, values, category });
      setExtra((x) => [...x, r.name]);
      setNa({ name: "", type: "lista", values: "" }); setNewOpen(false);
    } catch (e) { setNaErr((e as Error).message); }
  };

  // Wszystkie widoczne, a nieprzypisane atrybuty → do tej kategorii (jak w Ustawieniach → Atrybuty kategorii)
  const unassigned = mode === "sklep" && category ? list.filter((d) => !assignedTo(d, category) && assigned[d.name] !== "ok") : [];
  const assignAll = async () => {
    setBulk("busy");
    for (const d of unassigned) await doAssign(d.name);
    setBulk("ok");
  };

  const fields = list.map((d) => {
    const v = value[d.name] || "";
    const hl = highlight?.has("attr:" + d.name) ? "ring-2 ring-emerald-400 rounded-md" : "";
    const forVariants = !!variantNames?.includes(d.name);
    const canVary = !!onToggleVariant && d.kind === "atrybut" && (d.type === "lista" || d.type === "wiele");
    const notAssigned = mode === "sklep" && category && !assignedTo(d, category);
    const st = assigned[d.name];
    const label = (
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <Label className="text-xs lg:text-sm text-stone-500">{d.name}</Label>
        <div className="flex items-center gap-2">
          {notAssigned && (st === "ok"
            ? <span className="text-[11px] text-emerald-700">przypisany do kategorii</span>
            : <button type="button" disabled={st === "busy"} onClick={() => doAssign(d.name)} className="text-[11px] underline text-sky-800"
              title={`Pokazuj ten atrybut zawsze przy kategorii „${category}”`}>{st === "busy" ? "przypisuję…" : "przypisz do tej kategorii"}</button>)}
          {canVary && (
            <label className="flex items-center gap-1 text-[11px] text-stone-600">
              <input type="checkbox" checked={forVariants} onChange={() => onToggleVariant!(d.name)} /> do wariantów
            </label>
          )}
        </div>
        {st && st !== "busy" && st !== "ok" && <p className="w-full text-[11px] text-red-600">{st}</p>}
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
  });

  if (mode === "wewnetrzne") return list.length ? <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{fields}</div> : null;
  return (
    <div className="space-y-3">
      {list.length > 0 && <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 lg:gap-4">{fields}</div>}
      <div className="flex flex-col sm:flex-row gap-2">
        {others.length > 0 && (
          <select className={`${sel} sm:flex-1 mt-0`} value="" onChange={(e) => e.target.value && setExtra([...extra, e.target.value])}>
            <option value="">+ Dodaj atrybut globalny…</option>
            {others.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
          </select>
        )}
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setNewOpen(!newOpen)}>+ Nowy atrybut globalny</Button>
      </div>
      {unassigned.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button type="button" variant="secondary" size="sm" disabled={bulk === "busy"} onClick={assignAll}>
            {bulk === "busy" ? "Zapisuję…" : `Zapisz te atrybuty do kategorii (${unassigned.length})`}
          </Button>
          <span className="text-stone-500">Następnym razem pokażą się same przy „{category}”.</span>
        </div>
      )}
      {bulk === "ok" && !unassigned.length && <p className="text-xs text-emerald-700">Atrybuty zapisane do kategorii.</p>}
      {newOpen && (
        <div className="rounded-md border border-stone-200 bg-stone-50 p-3 space-y-2">
          <p className="text-sm font-medium">Nowy atrybut globalny (sklep){category ? ` – przypisany do „${category}”` : ""}</p>
          <div className="grid sm:grid-cols-[1fr_180px] gap-2">
            <Input value={na.name} onChange={(e) => setNa({ ...na, name: e.target.value })} placeholder="Nazwa, np. Długość frędzli [cm]" />
            <select className={`${sel} mt-0`} value={na.type} onChange={(e) => setNa({ ...na, type: e.target.value })}>
              <option value="lista">Lista – jedna wartość</option>
              <option value="wiele">Lista – kilka wartości</option>
              <option value="tekst">Tekst</option>
              <option value="liczba">Liczba</option>
            </select>
          </div>
          {(na.type === "lista" || na.type === "wiele") && (
            <Input value={na.values} onChange={(e) => setNa({ ...na, values: e.target.value })} placeholder="Wartości po przecinku, np. 5, 7, 10" />
          )}
          <p className="text-[11px] lg:text-xs text-stone-500">Atrybut trafi do Ustawień → Słowniki. Do sklepu wyślesz go przyciskiem „Wyślij do sklepu”.</p>
          {naErr && <p className="text-xs text-red-600">{naErr}</p>}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={!na.name.trim() || addAttr.isPending} onClick={createAttr}>{addAttr.isPending ? "Dodaję…" : "Dodaj atrybut"}</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setNewOpen(false)}>Anuluj</Button>
          </div>
        </div>
      )}
    </div>
  );
}
