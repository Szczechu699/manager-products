import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Barcode, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import PageHeader from "@/components/PageHeader";
import { trpc } from "@/providers/trpc";
import { downloadText } from "@/lib/export";

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Codes() {
  const { data, refetch } = trpc.codes.state.useQuery();
  const { data: products } = trpc.products.list.useQuery({});
  const addPool = trpc.codes.addPool.useMutation();
  const [mode, setMode] = useState<"zakres" | "lista">("zakres");
  const [prefix, setPrefix] = useState("");
  const [from, setFrom] = useState("0");
  const [to, setTo] = useState("999");
  const [list, setList] = useState("");
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  const byGtin = useMemo(() => {
    const m: Record<string, any> = {};
    (products || []).forEach((p: any) => { if (p.gtin) m[p.gtin] = p; });
    return m;
  }, [products]);

  const pool = (data?.pool || []).filter((k: any) => !q || k.gtin.includes(q) || String(k.productId).includes(q));

  const submit = async () => {
    setMsg("");
    const r = await addPool.mutateAsync(
      mode === "zakres" ? { prefix, from, to } : { codes: list.split(/[\s,;]+/).filter(Boolean) },
    );
    setMsg(`Dodano ${r.added} kodów${r.skipped ? `, pominięto ${r.skipped} (już były)` : ""}.`);
    refetch();
  };

  const exportGs1 = () => {
    const rows = [["GTIN", "Symbol", "Nazwa", "Kategoria", "Podmiot", "Data przydziału"]];
    (data?.pool || []).filter((k: any) => k.status === "przydzielony").forEach((k: any) => {
      const p = byGtin[k.gtin] || {};
      rows.push([k.gtin, k.productId, p.name || "", p.category || "", p.entity || "", k.assignedAt?.slice(0, 10) || ""]);
    });
    downloadText(rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n"), `gs1-przydzielone-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Kody GS1 i Symbole" right={<span className="flex gap-3"><Link to="/import" className="text-sm underline text-stone-200">Import z WooCommerce</Link><Link to="/import-inco" className="text-sm underline text-stone-200">Import z Subiekta INCO</Link></span>} />
      <main className="max-w-4xl lg:max-w-none mx-auto p-4 space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ["Pula GS1", data?.total ?? "—"],
            ["Wolne", data?.free ?? "—"],
            ["Przydzielone", data?.assigned ?? "—"],
            ["Ostatni Symbol", data?.lastSymbol || "—"],
          ].map(([l, v]) => (
            <Card key={String(l)} className="bg-white"><CardContent className="p-4">
              <p className="text-xs text-stone-500">{l}</p><p className="text-2xl font-semibold">{v}</p>
            </CardContent></Card>
          ))}
        </div>
        {data && data.total > 0 && data.free < 50 && (
          <p className="text-sm bg-amber-100 text-amber-800 rounded-lg p-3">Zostało tylko {data.free} wolnych kodów GS1. Czas dokupić pulę.</p>
        )}
        <p className="text-xs text-stone-500">
          Każdy produkt dostaje przy rejestracji Symbol (SKU) i wewnętrzny EAN do etykiety. Kod GS1 nadajesz ręcznie
          na karcie produktu – tylko tym, które go potrzebują. Produkty z GS1: {data?.productsWithGtin ?? 0}, bez: {data?.productsWithoutGtin ?? 0}.
        </p>

        <Card className="bg-white"><CardContent className="p-4 space-y-3">
          <p className="font-medium flex items-center gap-2"><Barcode className="w-4 h-4" /> Dodaj pulę kodów</p>
          <div className="flex gap-2">
            <Button size="sm" variant={mode === "zakres" ? "default" : "outline"} onClick={() => setMode("zakres")}>Prefiks + zakres</Button>
            <Button size="sm" variant={mode === "lista" ? "default" : "outline"} onClick={() => setMode("lista")}>Wklej listę</Button>
          </div>
          {mode === "zakres" ? (
            <div className="grid grid-cols-3 gap-2">
              <div><Label className="text-xs">Prefiks firmy GS1</Label><Input value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="np. 590123456" className="mt-1" /></div>
              <div><Label className="text-xs">Od numeru</Label><Input value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1" /></div>
              <div><Label className="text-xs">Do numeru</Label><Input value={to} onChange={(e) => setTo(e.target.value)} className="mt-1" /></div>
            </div>
          ) : (
            <Textarea rows={4} value={list} onChange={(e) => setList(e.target.value)} placeholder="Kody EAN-13 (lub 12 cyfr bez kontrolnej), po jednym w linii" />
          )}
          {addPool.error && <p className="text-sm text-red-600">{String(addPool.error.message)}</p>}
          {msg && <p className="text-sm text-emerald-700">{msg}</p>}
          <Button onClick={submit} disabled={addPool.isPending}>{addPool.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Dodaj do puli"}</Button>
        </CardContent></Card>

        <Card className="bg-white"><CardContent className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj kodu lub Symbolu" className="max-w-xs" />
            <Button size="sm" variant="outline" onClick={exportGs1}>Eksport przydzielonych (CSV)</Button>
          </div>
          <div className="max-h-[50vh] overflow-auto text-sm">
            <table className="w-full">
              <thead><tr className="text-left text-xs text-stone-500"><th className="py-1">GTIN</th><th>Status</th><th>Symbol</th><th>Produkt</th></tr></thead>
              <tbody>
                {pool.slice(0, 300).map((k: any) => (
                  <tr key={k.gtin} className="border-t border-stone-100">
                    <td className="py-1 font-mono">{k.gtin}</td>
                    <td>{k.status}</td>
                    <td className="font-mono">{k.productId}</td>
                    <td>{k.productRowId ? <Link className="underline" to={`/produkt/${k.productRowId}`}>{byGtin[k.gtin]?.name || "otwórz"}</Link> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pool.length > 300 && <p className="text-xs text-stone-500 pt-2">Pokazano 300 z {pool.length}. Zawęź wyszukiwanie.</p>}
          </div>
        </CardContent></Card>
      </main>
    </div>
  );
}
