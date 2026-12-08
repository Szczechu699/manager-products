import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Search, Download, Pencil, ImageOff, X } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PageHeader from "@/components/PageHeader";
import ProductEditDialog from "@/components/ProductEditDialog";
import { trpc } from "@/providers/trpc";
import { driveThumb } from "@/lib/api";
import { buildWooCsv, downloadText } from "@/lib/export";
import { PRODUCT_STATUSES } from "@contracts/index";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const STATUS_LABEL: Record<string, string> = {
  zarejestrowany: "Zarejestrowany", w_trakcie_obrobki: "AI pracuje", do_uzupelnienia: "Do uzupełnienia",
  gotowy: "Gotowy", opublikowany: "Opublikowany", sprzedany: "Sprzedany", zarchiwizowany: "Archiwum",
};
export const STATUS_COLOR: Record<string, string> = {
  zarejestrowany: "bg-stone-100 text-stone-700", w_trakcie_obrobki: "bg-blue-100 text-blue-700",
  do_uzupelnienia: "bg-amber-100 text-amber-800", gotowy: "bg-emerald-100 text-emerald-700",
  opublikowany: "bg-violet-100 text-violet-700", sprzedany: "bg-stone-200 text-stone-600", zarchiwizowany: "bg-stone-200 text-stone-500",
};

const SORTS: Record<string, { label: string; fn: (a: any, b: any) => number }> = {
  nowe: { label: "Najnowsze", fn: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) },
  symbol: { label: "Symbol rosnąco", fn: (a, b) => (parseInt(a.productId) || 0) - (parseInt(b.productId) || 0) },
  symbolDesc: { label: "Symbol malejąco", fn: (a, b) => (parseInt(b.productId) || 0) - (parseInt(a.productId) || 0) },
  nazwa: { label: "Nazwa A–Z", fn: (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pl") },
  cena: { label: "Cena malejąco", fn: (a, b) => (parseFloat(b.suggestedPrice) || 0) - (parseFloat(a.suggestedPrice) || 0) },
  kategoria: { label: "Kategoria", fn: (a, b) => String(a.category || "~").localeCompare(String(b.category || "~"), "pl") },
};

const thumb = (p: any) =>
  p.packshotId ? driveThumb(p.packshotId, 200) : p.rawPhotos?.[0] ? driveThumb(p.rawPhotos[0], 200) : p.imageUrls?.[0] || "";

const money = (v: any) => (v === "" || v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pl-PL")} zł`);

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const status = params.get("status") || "";
  const entity = params.get("podmiot") || "";
  const cat = params.get("kat") || "";
  const flag = params.get("flaga") || "";
  const sort = params.get("sort") || "nowe";
  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v); else n.delete(k);
    setParams(n, { replace: true });
  };

  const { data: products, isLoading, refetch } = trpc.products.list.useQuery({});
  const [editing, setEditing] = useState<any>(null);
  const [limit, setLimit] = useState(100);

  const mainCats = useMemo(
    (): string[] => [...new Set<string>((products || []).map((p: any) => String(p.category || "").split(" > ")[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl")),
    [products],
  );

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (products || [])
      .filter((p: any) => {
        if (status && p.status !== status) return false;
        if (entity && p.entity !== entity) return false;
        if (cat && !(p.category === cat || String(p.category || "").startsWith(cat + " > "))) return false;
        if (flag === "braki" && !p.needsReview) return false;
        if (flag === "bezGs1" && p.gtin) return false;
        if (flag === "gs1" && !p.gtin) return false;
        if (flag === "bezZdjec" && (p.packshotId || p.rawPhotos?.length || p.imageUrls?.length)) return false;
        if (flag === "bezKategorii" && p.category) return false;
        if (flag === "woo" && p.source !== "woo") return false;
        if (flag === "rejestracja" && p.source === "woo") return false;
        if (words.length) {
          const hay = [p.productId, p.name, p.ean, p.gtin, p.category, p.tags, p.origin, p.material, p.shipment?.name,
            ...Object.values(p.attributes || {})].join(" ").toLowerCase();
          if (!words.every((w) => hay.includes(w))) return false;
        }
        return true;
      })
      .sort(SORTS[sort]?.fn || SORTS.nowe.fn);
  }, [products, q, status, entity, cat, flag, sort]);

  const totals = useMemo(() => {
    let szt = 0, zakup = 0, sprzedaz = 0;
    list.forEach((p: any) => {
      const n = Number(p.quantity) || 1;
      szt += n;
      zakup += (parseFloat(p.purchaseCost) || 0) * n;
      sprzedaz += (parseFloat(p.suggestedPrice) || 0) * n;
    });
    return { szt, zakup: Math.round(zakup), sprzedaz: Math.round(sprzedaz) };
  }, [list]);

  const anyFilter = q || status || entity || cat || flag;
  const sel = "h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader
        title="Katalog produktów"
        right={
          <Button size="sm" variant="secondary" disabled={!list.length}
            onClick={() => downloadText(buildWooCsv(list), `woocommerce_${new Date().toISOString().slice(0, 10)}.csv`)}>
            <Download className="w-4 h-4 mr-1" /> CSV
          </Button>
        }
      />
      <main className="max-w-6xl mx-auto p-4 space-y-3">
        {/* Szukaj i filtry */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <Input className="pl-9 bg-white" placeholder="Szukaj: Symbol, nazwa, EAN, kategoria, kolor, plemię…" value={q} onChange={(e) => setParam("q", e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={status} onChange={(e) => setParam("status", e.target.value)}>
            <option value="">Każdy status</option>
            {PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select className={sel} value={cat} onChange={(e) => setParam("kat", e.target.value)}>
            <option value="">Każda kategoria</option>
            {mainCats.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className={sel} value={entity} onChange={(e) => setParam("podmiot", e.target.value)}>
            <option value="">OFI i INCO</option>
            <option>OFI</option>
            <option>INCO</option>
          </select>
          <select className={sel} value={flag} onChange={(e) => setParam("flaga", e.target.value)}>
            <option value="">Wszystkie</option>
            <option value="braki">Z brakami</option>
            <option value="bezKategorii">Bez kategorii</option>
            <option value="bezZdjec">Bez zdjęć</option>
            <option value="gs1">Z kodem GS1</option>
            <option value="bezGs1">Bez kodu GS1</option>
            <option value="rejestracja">Z rejestracji</option>
            <option value="woo">Z importu WooCommerce</option>
          </select>
          <select className={sel} value={sort} onChange={(e) => setParam("sort", e.target.value)}>
            {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
          {anyFilter && (
            <Button size="sm" variant="ghost" onClick={() => setParams({}, { replace: true })}>
              <X className="w-4 h-4 mr-1" /> Wyczyść
            </Button>
          )}
        </div>

        <p className="text-sm text-stone-600">
          {isLoading ? "Wczytuję…" : <>
            <b>{list.length}</b> produktów · {totals.szt} szt. · zakup {totals.zakup.toLocaleString("pl-PL")} zł · sprzedaż {totals.sprzedaz.toLocaleString("pl-PL")} zł
          </>}
        </p>

        {/* Tabela (komputer) */}
        <Card className="bg-white hidden md:block overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-stone-100 text-stone-600 text-xs uppercase tracking-wide">
              <tr>
                <th className="p-2 w-14"></th>
                <th className="p-2 text-left">Symbol</th>
                <th className="p-2 text-left">Nazwa i kategoria</th>
                <th className="p-2 text-right">Koszt</th>
                <th className="p-2 text-right">Cena</th>
                <th className="p-2 text-right">Marża</th>
                <th className="p-2 text-right">Szt.</th>
                <th className="p-2 text-left">Kody</th>
                <th className="p-2 text-left">Status</th>
                <th className="p-2"></th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((p: any) => (
                <tr key={p.id} className="border-t border-stone-100 hover:bg-stone-50">
                  <td className="p-2">
                    <Link to={`/produkt/${p.id}`}>
                      {thumb(p) ? <img src={thumb(p)} alt="" loading="lazy" className="w-10 h-10 rounded object-cover bg-stone-200" />
                        : <div className="w-10 h-10 rounded bg-stone-100 flex items-center justify-center"><ImageOff className="w-4 h-4 text-stone-300" /></div>}
                    </Link>
                  </td>
                  <td className="p-2 font-mono font-semibold">{p.productId}<div className="text-[10px] font-normal text-stone-400">{p.entity}</div></td>
                  <td className="p-2 max-w-md">
                    <Link to={`/produkt/${p.id}`} className="font-medium text-stone-900 hover:underline">{p.name || <span className="text-stone-400">bez nazwy</span>}</Link>
                    <div className="text-xs text-stone-500 truncate">{p.category || <span className="text-amber-600">bez kategorii</span>}</div>
                  </td>
                  <td className="p-2 text-right whitespace-nowrap">{money(p.purchaseCost)}</td>
                  <td className="p-2 text-right whitespace-nowrap font-medium">{money(p.suggestedPrice)}</td>
                  <td className="p-2 text-right text-emerald-700">{p.marginPercent ? `${Math.round(p.marginPercent)}%` : "—"}</td>
                  <td className="p-2 text-right">{p.quantity || 1}</td>
                  <td className="p-2 text-xs font-mono text-stone-500">
                    {p.ean && <div title="EAN wewnętrzny">{p.ean}</div>}
                    {p.gtin && <div className="text-emerald-700" title="GS1">{p.gtin}</div>}
                  </td>
                  <td className="p-2"><span className={`px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${STATUS_COLOR[p.status] || ""}`}>{STATUS_LABEL[p.status] || p.status}</span></td>
                  <td className="p-2"><Button size="icon" variant="ghost" onClick={() => setEditing(p)}><Pencil className="w-4 h-4" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        {/* Lista (telefon) */}
        <div className="md:hidden space-y-2">
          {list.slice(0, limit).map((p: any) => (
            <Card key={p.id} className="bg-white">
              <CardContent className="p-3 flex gap-3 items-center">
                <Link to={`/produkt/${p.id}`} className="shrink-0">
                  {thumb(p) ? <img src={thumb(p)} alt="" loading="lazy" className="w-16 h-16 rounded-lg object-cover bg-stone-200" />
                    : <div className="w-16 h-16 rounded-lg bg-stone-100 flex items-center justify-center"><ImageOff className="w-5 h-5 text-stone-300" /></div>}
                </Link>
                <Link to={`/produkt/${p.id}`} className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{p.productId}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${STATUS_COLOR[p.status] || ""}`}>{STATUS_LABEL[p.status] || p.status}</span>
                    {p.gtin && <span className="text-[10px] text-emerald-700">GS1</span>}
                  </div>
                  <div className="font-medium text-stone-900 truncate">{p.name || "bez nazwy"}</div>
                  <div className="text-xs text-stone-500 truncate">{p.category || "bez kategorii"}</div>
                  <div className="text-xs text-stone-700">{money(p.suggestedPrice)} · {p.quantity || 1} szt.</div>
                </Link>
                <Button size="icon" variant="ghost" onClick={() => setEditing(p)}><Pencil className="w-4 h-4" /></Button>
              </CardContent>
            </Card>
          ))}
        </div>

        {list.length > limit && (
          <Button variant="outline" className="w-full" onClick={() => setLimit(limit + 200)}>Pokaż więcej ({list.length - limit})</Button>
        )}
        {!isLoading && !list.length && <p className="text-center text-stone-500 py-8">Nic nie pasuje do filtrów.</p>}
      </main>
      <ProductEditDialog product={editing} onClose={() => setEditing(null)} onSaved={() => refetch()} />
    </div>
  );
}
