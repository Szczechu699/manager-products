import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Tag, Trash2 } from "lucide-react";
import { LABEL_TEMPLATES, OPTION_TYPES, CODE_TYPES, FIELD_THINGS, buildLabel, loadLabelPrefs, saveLabelPrefs, type LabelRow, type LabelRowType } from "@/lib/labels";

type Variant = { sku?: string; ean?: string; qty?: number; values?: Record<string, string> };
type Pending = { id: string; symbol: string; name: string; qty: number; label: string; who: string; date: string };

const PREF_POLA = "mp-etykieta-pola";

function opisEtykiety(label: string): string {
  if (!label) return "Standardowa EAN-13";
  try {
    const o = JSON.parse(label);
    if (o.szablon === "mini-pion-pola") return `5 pól · ${FIELD_THINGS.find((f) => f.id === o.rzecz?.typ)?.name || ""}${o.rzecz?.t ? `: ${o.rzecz.t}` : ""}`;
    const t = LABEL_TEMPLATES.find((x) => x.id === o.szablon);
    return `${t ? t.name : o.szablon} · ${(o.rzedy || []).map((r: LabelRow) => r.t || "").filter(Boolean).join(" · ")}`;
  } catch { return label; }
}

/** „Do kolejki etykiet”: widok 5 pól albo 5 rzędów, produkt lub wariant. Zlecenie trafia do DRUK_KOLEJKA (generator OFI). */
export default function LabelPrintPanel({ product, variableParent = false, onDone }: { product: any; variableParent?: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const printMutation = trpc.products.printLabel.useMutation();
  const cancelOne = trpc.labels.cancel.useMutation();
  const pending = trpc.labels.pending.useQuery({ id: product.id }, { enabled: open });
  const start = loadLabelPrefs();
  const [view, setView] = useState<"pola" | "rzedy">(() => (localStorage.getItem(PREF_POLA + "-widok") === "rzedy" ? "rzedy" : "pola"));
  const [szablon, setSzablon] = useState(start.szablon === "produkt" || LABEL_TEMPLATES.some((t) => t.id === start.szablon) ? start.szablon : "produkt");
  const [kod, setKod] = useState(start.kod);
  const [opcje, setOpcje] = useState<LabelRow[]>(start.opcje);
  const [rzecz, setRzecz] = useState<{ typ: string; t?: string }>(() => { try { return JSON.parse(localStorage.getItem(PREF_POLA) || "") || { typ: "cena" }; } catch { return { typ: "cena" }; } });
  const [qty, setQty] = useState("");
  const variants: Variant[] = (Array.isArray(product.variants) ? product.variants : []).filter((v: Variant) => v.sku);
  // Produkt z wariantami nie ma własnego SKU/EAN (PR 27) – etykiety tylko dla wariantów
  const [target, setTarget] = useState(variableParent ? "*" : "");
  const tpl = LABEL_TEMPLATES.find((t) => t.id === szablon) || LABEL_TEMPLATES[0];
  const sel = "h-8 border border-stone-200 rounded px-2 bg-white text-sm max-w-full";
  const tab = (on: boolean) => `px-3 h-8 text-sm rounded ${on ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700"}`;

  const setOpt = (i: number, o: LabelRow) => setOpcje((a) => { const n = [...a]; while (n.length <= i) n.push({ typ: "pusty" }); n[i] = o; return n; });
  const send = () => {
    let label: any;
    if (view === "pola") {
      label = { szablon: "mini-pion-pola", rzecz };
      try { localStorage.setItem(PREF_POLA, JSON.stringify(rzecz)); } catch { /* brak miejsca */ }
    } else {
      saveLabelPrefs({ szablon, kod, opcje });
      label = buildLabel(szablon, kod, opcje);
    }
    try { localStorage.setItem(PREF_POLA + "-widok", view); } catch { /* brak miejsca */ }
    printMutation.mutateAsync({ id: product.id, qty: qty || undefined, useGtin: !!product.gtin, variant: target, label })
      .then(() => { pending.refetch(); onDone(); }).catch(() => { /* błąd widać pod przyciskiem */ });
  };
  const vName = (v: Variant) => Object.values(v.values || {}).join(" / ");
  const defQty = String((target && variants.find((v) => v.sku === target)?.qty) || product.quantity || 1);

  if (!open) {
    return (
      <div className="w-full border-t border-stone-100 pt-3">
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Tag className="w-4 h-4 mr-1" />Do kolejki etykiet</Button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-2 border-t border-stone-100 pt-3">
      <div className="flex items-center justify-between">
        <div className="flex gap-1">
          <button className={tab(view === "pola")} onClick={() => setView("pola")}>5 pól</button>
          <button className={tab(view === "rzedy")} onClick={() => setView("rzedy")}>5 rzędów</button>
        </div>
        <button className="text-xs underline text-stone-500" onClick={() => setOpen(false)}>zamknij</button>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        {view === "pola" ? (
          <>
            <label className="text-xs text-stone-500">W polu obok SKU
              <select className={sel + " block"} value={rzecz.typ} onChange={(e) => setRzecz({ typ: e.target.value, t: rzecz.t })}>
                {FIELD_THINGS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
            {rzecz.typ === "tekst" && (
              <input className="h-8 w-36 border border-stone-200 rounded px-2 text-sm" maxLength={40} placeholder="tekst"
                value={rzecz.t || ""} onChange={(e) => setRzecz({ typ: "tekst", t: e.target.value })} />
            )}
          </>
        ) : (
          <>
            <label className="text-xs text-stone-500">Etykieta
              <select className={sel + " block"} value={szablon} onChange={(e) => setSzablon(e.target.value)}>
                {LABEL_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.size}</option>)}
              </select>
            </label>
            {tpl.codeChoice && (
              <label className="text-xs text-stone-500">Kod
                <select className={sel + " block"} value={kod} onChange={(e) => setKod(e.target.value)}>
                  {CODE_TYPES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        {variants.length > 0 && (
          <label className="text-xs text-stone-500">Dla
            <select className={sel + " block"} value={target} onChange={(e) => setTarget(e.target.value)}>
              {!variableParent && <option value="">Produkt główny ({product.productId})</option>}
              <option value="*">Wszystkie warianty (tyle, ile każdy ma sztuk)</option>
              {variants.map((v) => <option key={v.sku} value={v.sku}>{v.sku} – {vName(v)}</option>)}
            </select>
          </label>
        )}
      </div>

      {view === "rzedy" && tpl.options > 0 && (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: tpl.options }).map((_, i) => {
            const o = opcje[i] || { typ: "pusty" as LabelRowType };
            return (
              <div key={i} className="flex gap-1 items-end">
                <label className="text-xs text-stone-500">Rząd {tpl.fixed.length + i + 1}
                  <select className={sel + " block"} value={o.typ} onChange={(e) => setOpt(i, { typ: e.target.value as LabelRowType, t: o.t })}>
                    {OPTION_TYPES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                </label>
                {o.typ === "tekst" && (
                  <input className="h-8 w-32 border border-stone-200 rounded px-2 text-sm" maxLength={40} placeholder="tekst"
                    value={o.t || ""} onChange={(e) => setOpt(i, { typ: "tekst", t: e.target.value })} />
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-stone-500">
        {view === "pola"
          ? "Etykieta 32 × 20 dzielona na 5 pól: w każdym SKU i wybrana rzecz. Liczba = ile pól. Generator łączy pola różnych produktów po kolei w pełne etykiety."
          : tpl.id === "produkt" ? "Kod EAN-13 i SKU – jak dotąd." : `Jedna etykieta = jeden produkt, liczba = ile kopii. Rolka ${tpl.size}.`}
      </p>

      <div className="flex flex-wrap items-end gap-2">
        {target !== "*" && (
          <div>
            <span className="text-stone-500 text-xs">{view === "pola" ? "Pól" : "Kopii"}</span>
            <input className="block w-14 h-8 border border-stone-200 rounded px-2" inputMode="numeric"
              value={qty} placeholder={defQty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
          </div>
        )}
        <Button size="sm" disabled={printMutation.isPending} onClick={send}>
          {printMutation.isPending ? "Dodaję..." : "Dodaj do kolejki"}
        </Button>
        {printMutation.data && <span className="text-xs text-emerald-700">Dodano ({printMutation.data.qty} {view === "pola" ? "pól" : "szt."}{printMutation.data.count > 1 ? `, ${printMutation.data.count} wariantów` : ""})</span>}
        {printMutation.error && <span className="text-xs text-red-600">{String(printMutation.error.message)}</span>}
      </div>

      <div className="text-xs">
        <p className="text-stone-500 mt-2 mb-1">Czeka na wydruk {pending.isLoading ? "(odświeżam…)" : ""}</p>
        {pending.error && <p className="text-red-600">{String((pending.error as Error).message)}{/Nieznana akcja|unknown/i.test(String((pending.error as Error).message)) ? " – wdróż nową wersję skryptu (Kod.gs 0.20.2)." : ""}</p>}
        {(pending.data?.items || []).length === 0 && !pending.isLoading && !pending.error && <p className="text-stone-400">Brak oczekujących zleceń.</p>}
        <ul className="space-y-1">
          {(pending.data?.items || []).map((z: Pending) => (
            <li key={z.id} className="flex items-center gap-2">
              <span className="font-mono">{z.symbol}</span>
              <span className="text-stone-600 truncate">{opisEtykiety(z.label)} × {z.qty}</span>
              <button className="ml-auto text-stone-400 hover:text-red-600" title="Usuń zlecenie" disabled={cancelOne.isPending}
                onClick={() => confirm(`Usunąć zlecenie ${z.id}?`) && cancelOne.mutateAsync({ id: product.id, orderId: z.id }).then(() => pending.refetch()).catch((e: Error) => alert(e.message))}>
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
