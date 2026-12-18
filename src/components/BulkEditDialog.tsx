import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import CategoryPicker from "@/components/CategoryPicker";
import { api } from "@/lib/api";
import type { Dict } from "@/lib/dictionaries";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Edycja masowa zaznaczonych produktów (zgł. 36) – jak „Edycja zbiorcza” w WordPressie.
 * Wypełnione pola nadpisują wartość we wszystkich zaznaczonych; puste zostają bez zmian.
 * Atrybuty są dopisywane (pozostałe atrybuty produktu zostają).
 */
const POLA: { key: string; label: string; num?: boolean }[] = [
  { key: "origin", label: "Pochodzenie" },
  { key: "material", label: "Materiał" },
  { key: "location", label: "Lokalizacja (Weteranów / Elsterska)" },
  { key: "packageNo", label: "Nr opakowania" },
  { key: "purchaseCost", label: "Koszt zakupu (zł)", num: true },
  { key: "suggestedPrice", label: "Cena (zł)", num: true },
  { key: "weight", label: "Waga (kg)", num: true },
  { key: "dimensions", label: "Wymiary do wysyłki (dł. x szer. x wys. cm)" },
  { key: "productDimensions", label: "Wymiary produktu" },
  { key: "tags", label: "Tagi (zastępują obecne)" },
];

export default function BulkEditDialog({ products, open, onClose, onDone, categories, dicts }: {
  products: any[]; open: boolean; onClose: () => void; onDone: () => void; categories: string[]; dicts: Dict[];
}) {
  const [set, setSet] = useState<Record<string, string>>({});
  const [attrs, setAttrs] = useState<{ name: string; value: string }[]>([{ name: "", value: "" }]);
  const [pct, setPct] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const attrDicts = dicts.filter((d) => d.kind === "atrybut" || d.kind === "wewnetrzny").sort((a, b) => a.name.localeCompare(b.name, "pl"));
  const upd = (k: string, v: string) => setSet((s) => ({ ...s, [k]: v }));
  const filled = Object.entries(set).filter(([, v]) => String(v).trim());
  const attrsFilled = attrs.filter((a) => a.name && a.value.trim());
  const nothing = !filled.length && !attrsFilled.length && !pct.trim();

  const reset = () => { setSet({}); setAttrs([{ name: "", value: "" }]); setPct(""); setMsg(null); };
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const r: any = await api("products.bulkUpdate", {
        ids: products.map((p) => p.id), set: Object.fromEntries(filled),
        attributes: Object.fromEntries(attrsFilled.map((a) => [a.name, a.value.trim()])),
        pricePercent: pct.trim() ? pct.replace(",", ".") : undefined,
      });
      setMsg({ ok: !r.errors?.length, text: `Zmieniono ${r.updated} z ${products.length}.` + (r.errors?.length ? ` Błędy: ${r.errors.join("; ")}` : "") });
      onDone();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl lg:max-w-4xl">
        <DialogHeader><DialogTitle>Edycja masowa · {products.length} produktów</DialogTitle></DialogHeader>
        <p className="text-xs text-stone-500">Wypełnij tylko to, co chcesz zmienić we wszystkich zaznaczonych. Puste pola zostają bez zmian.</p>
        <div className="max-h-16 overflow-y-auto text-xs text-stone-600">{products.map((p) => `${p.productId} ${p.name || ""}`).join(" · ")}</div>
        <div className="grid lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="rounded-md border border-stone-200 p-2">
              <Label className="text-xs">Kategoria</Label>
              <CategoryPicker paths={categories} value={set.category || ""} onChange={(v) => upd("category", v)} />
            </div>
            <div>
              <Label className="text-xs">Podmiot</Label>
              <select className="mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={set.entity || ""} onChange={(e) => upd("entity", e.target.value)}>
                <option value="">— bez zmian —</option><option>OFI</option><option>INCO</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Cena: zmień o % (np. 10 albo -15)</Label>
              <Input className="mt-1" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} placeholder="bez zmian" disabled={!!set.suggestedPrice} />
              <p className="text-[11px] text-stone-500 mt-0.5">Zmienia cenę produktu (nie ceny ustawione osobno w wariantach).</p>
            </div>
            <div className="rounded-md border border-stone-200 p-2 space-y-1.5">
              <Label className="text-xs">Atrybuty (dopisywane)</Label>
              {attrs.map((a, i) => {
                const d = attrDicts.find((x) => x.name === a.name);
                const setA = (patch: Partial<{ name: string; value: string }>) => setAttrs((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <div key={i} className="grid grid-cols-2 gap-1.5">
                    <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={a.name} onChange={(e) => setA({ name: e.target.value, value: "" })}>
                      <option value="">— atrybut —</option>
                      {attrDicts.map((x) => <option key={x.name} value={x.name}>{x.name}{x.kind === "wewnetrzny" ? " (wewn.)" : ""}</option>)}
                    </select>
                    {d && d.type === "lista" && d.values.length ? (
                      <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={a.value} onChange={(e) => setA({ value: e.target.value })}>
                        <option value="">—</option>
                        {d.values.map((v) => <option key={v}>{v}</option>)}
                      </select>
                    ) : (
                      <Input value={a.value} onChange={(e) => setA({ value: e.target.value })} placeholder={d?.type === "wiele" ? "po przecinku" : "wartość"}
                        list={d?.values.length ? `bulk-${i}` : undefined} />
                    )}
                    {d?.values.length ? <datalist id={`bulk-${i}`}>{d.values.map((v) => <option key={v} value={v} />)}</datalist> : null}
                  </div>
                );
              })}
              <button type="button" className="text-xs underline" onClick={() => setAttrs((s) => [...s, { name: "", value: "" }])}>+ kolejny atrybut</button>
            </div>
          </div>
          <div className="space-y-2">
            {POLA.map((f) => (
              <div key={f.key}>
                <Label className="text-xs">{f.label}</Label>
                <Input className="mt-1" inputMode={f.num ? "decimal" : undefined} value={set[f.key] || ""} onChange={(e) => upd(f.key, e.target.value)} placeholder="bez zmian" />
              </div>
            ))}
          </div>
        </div>
        {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { reset(); onClose(); }}>Zamknij</Button>
          <Button disabled={busy || nothing || !products.length} onClick={run}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : `Zmień w ${products.length} produktach`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
