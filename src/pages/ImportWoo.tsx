import { useMemo, useState } from "react";
import { Upload, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/PageHeader";
import { trpc } from "@/providers/trpc";
import { csvObjects } from "@/lib/csv";
import { isValidEan } from "@/lib/ean";

/* eslint-disable @typescript-eslint/no-explicit-any */
// Kolumny eksportu WooCommerce w wersji polskiej
const K = { id: "Identyfikator", type: "Rodzaj", sku: "SKU", gtin: "GTIN, UPC, EAN lub ISBN", name: "Nazwa",
  pub: "Opublikowano", stock: "Stan magazynowy", price: "Cena", cats: "Kategorie", imgs: "Obrazki", parent: "Nadrzędny" };

/** Wiersz wariantu należy do rodzica: „Nadrzędny” = „id:123” albo SKU rodzica. */
const parentKey = (r: Record<string, string>) => String(r[K.parent] || "").trim();
const isVariation = (r: Record<string, string>) => r[K.type] === "variation" || (!!parentKey(r) && !r[K.sku]);
const attrsOf = (r: Record<string, string>) => Object.fromEntries(
  Array.from({ length: 20 }, (_, i) => [r[`Nazwa atrybutu ${i + 1}`], r[`Wartości atrybutu ${i + 1}`]])
    .filter(([n, v]) => n && v)
    .map(([n, v]) => [String(n).trim(), String(v).split(",").map((x) => x.trim()).join(", ")]),
);

/** Warianty bez SKU dopinane do produktu nadrzędnego (jak w aplikacji: SKU i EAN tylko na rodzicu). */
function variantsByParent(rows: Record<string, string>[]) {
  const parents = rows.filter((r) => r[K.type] === "variable");
  const keyOf = new Map<string, Record<string, string>>();
  parents.forEach((p) => { keyOf.set(`id:${p[K.id]}`, p); if (p[K.sku]) keyOf.set(p[K.sku], p); });
  const out = new Map<Record<string, string>, Record<string, string>[]>();
  const orphans: Record<string, string>[] = [];
  rows.filter(isVariation).forEach((v) => {
    const p = keyOf.get(parentKey(v));
    if (!p) { orphans.push(v); return; }
    out.set(p, [...(out.get(p) || []), v]);
  });
  return { parents, out, orphans };
}

export default function ImportWoo() {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [entity, setEntity] = useState("OFI");
  const [fileName, setFileName] = useState("");
  const { data: products } = trpc.products.list.useQuery({});
  const imp = trpc.products.importWoo.useMutation();

  const onFile = async (f: File) => {
    setFileName(f.name);
    setRows(csvObjects(await f.text()));
  };

  const report = useMemo(() => {
    if (!rows.length) return null;
    const mp = new Map((products || []).map((p: any) => [String(p.productId), p]));
    // Produkt z wariantami = jeden produkt (SKU rodzica), warianty bez SKU dopinane do niego
    const vb = variantsByParent(rows);
    const units = rows.filter((r) => !isVariation(r));
    const bySku = new Map<string, number>();
    units.forEach((r) => r[K.sku] && bySku.set(r[K.sku], (bySku.get(r[K.sku]) || 0) + 1));
    const num = (s: string) => /^\d+$/.test(s) && +s <= 10999;
    const nameDiff = units.filter((r) => mp.has(r[K.sku]) && (mp.get(r[K.sku]) as any).name && (mp.get(r[K.sku]) as any).name !== r[K.name]);
    return {
      units: units.length,
      variableParents: vb.parents.length,
      variants: [...vb.out.values()].reduce((a, v) => a + v.length, 0),
      orphans: vb.orphans,
      noSku: units.filter((r) => !r[K.sku] && r[K.type] !== "variable"),
      nonNumeric: units.filter((r) => r[K.sku] && !num(r[K.sku])),
      dupSku: [...bySku].filter(([, n]) => n > 1).map(([s]) => s),
      badEan: units.filter((r) => r[K.gtin] && !isValidEan(r[K.gtin])),
      noEan: units.filter((r) => r[K.sku] && !r[K.gtin]),
      gs1: units.filter((r) => r[K.gtin] && !r[K.gtin].startsWith("1234567")).length,
      inMp: units.filter((r) => mp.has(r[K.sku])).length,
      newToMp: units.filter((r) => r[K.sku] && !mp.has(r[K.sku])).length,
      nameDiff,
    };
  }, [rows, products]);

  const run = () => {
    const vb = variantsByParent(rows);
    // Rodzic z wariantami bez SKU (jak stare produkty w WP) też wchodzi – w aplikacji dostaje znacznik R<id>, bez SKU i EAN
    const payload = rows.filter((r) => !isVariation(r) && (r[K.sku] || r[K.type] === "variable")).map((r) => {
      const vs = (vb.out.get(r) || []).map((v) => ({
        values: Object.fromEntries(Object.entries(attrsOf(v)).map(([k, x]) => [k, String(x).split(",")[0].trim()])),
        qty: Math.max(0, parseInt(v[K.stock], 10) || 0), price: String(v[K.price] || "").replace(",", "."), photo: "", wooId: v[K.id],
        sku: v[K.sku] || "", ean: /^1234567\d{6}$/.test(v[K.gtin] || "") ? v[K.gtin] : "", gtin: v[K.gtin] && !/^1234567/.test(v[K.gtin]) ? v[K.gtin] : "",
      })).filter((v) => Object.keys(v.values).length);
      const cats = r[K.cats].split(",").map((c) => c.trim()).filter((c) => c && c !== "INCO");
      return {
        wooId: r[K.id], sku: r[K.sku], gtin: r[K.gtin], name: r[K.name], price: r[K.price].replace(",", "."),
        status: r[K.pub], stock: r[K.stock], type: r[K.type], parentId: r[K.parent],
        category: cats.sort((a, b) => b.split(">").length - a.split(">").length)[0] || "",
        images: r[K.imgs].split(",").map((u) => u.trim()).filter(Boolean),
        tags: r["Znaczniki"] || "", origin: r["Kraj pochodzenia"] || "", weight: r["Waga (kg)"] && r["Waga (kg)"] !== "0" ? r["Waga (kg)"] : "",
        attributes: attrsOf(r),
        variants: vs,
        variantAttrs: [...new Set(vs.flatMap((v) => Object.keys(v.values)))],
      };
    });
    imp.mutate({ rows: payload, entity });
  };

  const List = ({ title, items, render }: { title: string; items: any[]; render: (x: any) => string }) =>
    items.length ? (
      <details className="text-sm">
        <summary className="cursor-pointer">{title}: <b>{items.length}</b></summary>
        <ul className="mt-1 ml-4 text-xs text-stone-600 max-h-48 overflow-auto">{items.slice(0, 200).map((x, i) => <li key={i}>{render(x)}</li>)}</ul>
      </details>
    ) : null;

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Import i dopasowanie z WooCommerce" back="/kody" />
      <main className="max-w-4xl lg:max-w-none mx-auto p-4 space-y-4">
        <Card className="bg-white"><CardContent className="p-4 space-y-3 text-sm">
          <p>Wczytaj eksport produktów ze sklepu (WooCommerce → Produkty → Eksportuj, CSV). Najpierw zobaczysz raport, zapis dopiero po kliknięciu „Importuj”. Do sklepu nic nie jest wysyłane.</p>
          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md bg-stone-900 text-white cursor-pointer">
            <Upload className="w-4 h-4" /> Wybierz plik CSV
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          {fileName && <span className="ml-3 text-stone-500">{fileName}</span>}
        </CardContent></Card>

        {report && (
          <Card className="bg-white"><CardContent className="p-4 space-y-2 text-sm">
            <p className="font-medium">Raport</p>
            <p>Produktów: <b>{report.units}</b> · w tym z wariantami: {report.variableParents} (z {report.variants} wariantami bez SKU – dopinam je do produktu nadrzędnego)</p>
            <List title="Warianty bez produktu nadrzędnego w pliku (pominięte)" items={report.orphans} render={(r) => `${r[K.id]} · ${r[K.name]}`} />
            <p>Już w Manager Products (po SKU): <b>{report.inMp}</b> · nowe do dodania: <b>{report.newToMp}</b></p>
            <p>Z kodem GS1 (nie 1234567…): <b>{report.gs1}</b></p>
            <List title="Bez SKU (pominięte)" items={report.noSku} render={(r) => `${r[K.id]} · ${r[K.name]}`} />
            <List title="SKU nie jest Symbolem 1–10999" items={report.nonNumeric} render={(r) => `${r[K.sku]} · ${r[K.name]}`} />
            <List title="Zdublowane SKU" items={report.dupSku} render={(s) => s} />
            <List title="Zły kod EAN (cyfra kontrolna)" items={report.badEan} render={(r) => `${r[K.sku]} · ${r[K.gtin]}`} />
            <List title="Bez kodu EAN" items={report.noEan} render={(r) => `${r[K.sku]} · ${r[K.name]}`} />
            <List title="Inna nazwa niż w Manager Products" items={report.nameDiff} render={(r) => `${r[K.sku]} · sklep: ${r[K.name]}`} />
            <div className="flex items-center gap-2 pt-2">
              <span>Podmiot dla nowych:</span>
              {["OFI", "INCO"].map((e) => (
                <Button key={e} size="sm" variant={entity === e ? "default" : "outline"} onClick={() => setEntity(e)}>{e}</Button>
              ))}
            </div>
            <Button onClick={run} disabled={imp.isPending}>
              {imp.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : `Importuj (${report.newToMp} nowych, ${report.inMp} do dopasowania)`}
            </Button>
            {imp.data && <p className="text-emerald-700">Dodano {imp.data.added}, dopasowano {imp.data.matched}, pominięto {imp.data.skipped}{imp.data.variantIds ? `, uzupełniono ID wariantów z WP: ${imp.data.variantIds}` : ""}.</p>}
            {imp.error && <p className="text-red-600">{String(imp.error.message)}</p>}
          </CardContent></Card>
        )}
      </main>
    </div>
  );
}
