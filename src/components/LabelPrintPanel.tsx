import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { LABEL_TEMPLATES, OPTION_TYPES, CODE_TYPES, buildLabel, loadLabelPrefs, saveLabelPrefs, type LabelRow, type LabelRowType } from "@/lib/labels";

type Variant = { sku?: string; ean?: string; qty?: number; values?: Record<string, string> };

/** Zlecenie druku etykiety: szablon, kod, opcje w rzędach, produkt albo wariant. Zlecenie trafia do kolejki generatora OFI. */
export default function LabelPrintPanel({ product, onDone }: { product: any; onDone: () => void }) {
  const printMutation = trpc.products.printLabel.useMutation();
  const cancelPrint = trpc.products.cancelPrint.useMutation();
  const start = loadLabelPrefs();
  const [szablon, setSzablon] = useState(start.szablon);
  const [kod, setKod] = useState(start.kod);
  const [opcje, setOpcje] = useState<LabelRow[]>(start.opcje);
  const [qty, setQty] = useState("");
  const variants: Variant[] = (Array.isArray(product.variants) ? product.variants : []).filter((v: Variant) => v.sku);
  const [target, setTarget] = useState("");
  const tpl = LABEL_TEMPLATES.find((t) => t.id === szablon) || LABEL_TEMPLATES[0];
  const sel = "h-8 border border-stone-200 rounded px-2 bg-white text-sm max-w-full";

  const setOpt = (i: number, o: LabelRow) => setOpcje((a) => { const n = [...a]; while (n.length <= i) n.push({ typ: "pusty" }); n[i] = o; return n; });
  const print = () => {
    saveLabelPrefs({ szablon, kod, opcje });
    printMutation.mutateAsync({ id: product.id, qty: qty || undefined, useGtin: !!product.gtin, variant: target,
      label: buildLabel(szablon, kod, opcje) }).then(onDone).catch(() => { /* błąd widać pod przyciskiem */ });
  };
  const vName = (v: Variant) => Object.values(v.values || {}).join(" / ");

  return (
    <div className="w-full space-y-2 border-t border-stone-100 pt-3">
      <div className="flex flex-wrap items-end gap-2">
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
        {variants.length > 0 && (
          <label className="text-xs text-stone-500">Dla
            <select className={sel + " block"} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Produkt główny ({product.productId})</option>
              <option value="*">Wszystkie warianty (tyle sztuk, ile każdy ma)</option>
              {variants.map((v) => <option key={v.sku} value={v.sku}>{v.sku} – {vName(v)}</option>)}
            </select>
          </label>
        )}
      </div>
      {tpl.options > 0 && (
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
        {tpl.id === "produkt" ? "Kod EAN-13 i SKU – jak dotąd." :
          `Na etykiecie: ${[...tpl.fixed.map((t) => (t === "sku" ? "SKU" : "kod")),
            ...Array.from({ length: tpl.options }).map((_, i) => OPTION_TYPES.find((x) => x.id === (opcje[i]?.typ || "pusty"))?.name || ""),
            ...(tpl.id === "mini-poziom" ? ["kod"] : [])].filter((x) => x && x !== "— nic —").join(" · ")}. Załóż w drukarce rolkę ${tpl.size}.`}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        {target !== "*" && (
          <div>
            <span className="text-stone-500 text-xs">Sztuk</span>
            <input className="block w-14 h-8 border border-stone-200 rounded px-2" inputMode="numeric"
              value={qty} placeholder={String((target && variants.find((v) => v.sku === target)?.qty) || product.quantity || 1)}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
          </div>
        )}
        <Button size="sm" disabled={printMutation.isPending} onClick={print}>
          {printMutation.isPending ? "Zlecam..." : "Drukuj etykietę"}
        </Button>
        {printMutation.data && <span className="text-xs text-emerald-700">W kolejce generatora ({printMutation.data.qty} szt.{printMutation.data.count > 1 ? `, ${printMutation.data.count} wariantów` : ""})</span>}
        {printMutation.error && <span className="text-xs text-red-600">{String(printMutation.error.message)}</span>}
        {product.printedAt && (
          <button className="text-xs underline text-stone-500" disabled={cancelPrint.isPending}
            onClick={() => confirm("Anulować oczekujące zlecenia druku tego produktu i jego wariantów? Generator ich nie pokaże.") &&
              cancelPrint.mutateAsync({ id: product.id }).then((r: any) => alert(r.cancelled ? `Anulowano zleceń: ${r.cancelled}` : "Brak oczekujących zleceń – wszystko wydrukowane albo już anulowane.")).catch((e: Error) => alert(e.message))}>
            {cancelPrint.isPending ? "anuluję…" : "anuluj zlecenie druku"}
          </button>
        )}
      </div>
    </div>
  );
}
