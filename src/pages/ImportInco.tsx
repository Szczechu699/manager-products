import { useMemo, useState } from "react";
import { Database, Loader2, Download } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/PageHeader";
import { trpc } from "@/providers/trpc";
import { isValidEan } from "@/lib/ean";
import { downloadText } from "@/lib/export";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = {
  symbol: string; type: string; group: string; name: string; unit: string; price: string; priceNet: string;
  description: string; ean: string; location: string; status: string; stock: string; reserved: string;
};

// Grupy z Subiektu INCO, które są towarami do sprzedaży (półprodukty, etykiety, opakowania, wysyłka – nie)
const DOMYSLNIE = (g: string) => /^0\d/.test(g) || /^PLYNY/i.test(g);
// Surowce na wagę/objętość (np. Ambil 1 kg, Buena Pinta 1 l) – z nich robione są komplety
const SUROWIEC = (r: Row) => /^(gram|mililitry|ml|kg|litr)/i.test(r.unit);

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/Ł/g, "L")
  .replace(/^\d+_\s*/, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

/** Podpowiedź kategorii aplikacji dla grupy z Subiekta, np. 06_Odziez → Odzież. */
function guessCategory(group: string, paths: string[]) {
  const g = norm(group);
  const tops = [...new Set(paths.map((p) => p.split(" > ")[0]))];
  const exact = tops.find((t) => norm(t) === g);
  if (exact) return exact;
  const words = g.split(" ").filter((w) => w.length >= 4);
  return tops.find((t) => words.some((w) => norm(t).includes(w) || w.includes(norm(t)))) || "";
}

const goodEan = (k: string) => /^\d{13}$/.test(k) && isValidEan(k);
const csvCell = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;

function List({ title, items, render }: { title: string; items: any[]; render: (x: any) => string }) {
  return items.length ? (
    <details className="text-sm">
      <summary className="cursor-pointer">{title}: <b>{items.length}</b></summary>
      <ul className="mt-1 ml-4 text-xs text-stone-600 max-h-48 overflow-auto">{items.slice(0, 300).map((x, i) => <li key={i}>{render(x)}</li>)}</ul>
    </details>
  ) : null;
}

export default function ImportInco() {
  const [load, setLoad] = useState(false);
  const { data, isLoading, error, refetch } = trpc.inco.read.useQuery(undefined, { enabled: load, staleTime: 0 });
  const { data: products } = trpc.products.list.useQuery({});
  const { data: settings } = trpc.settings.get.useQuery();
  const paths: string[] = useMemo(() => settings?.categories || [], [settings]);
  const imp = trpc.products.importInco.useMutation();

  const rows: Row[] = useMemo(() => data?.rows || [], [data]);
  const groups = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.group || "(bez grupy)", (m.get(r.group || "(bez grupy)") || 0) + 1));
    return [...m].sort((a, b) => a[0].localeCompare(b[0], "pl"));
  }, [rows]);

  // Zmiany użytkownika; bez zmiany – domyślny wybór grupy i podpowiedź kategorii
  const [pickedSet, setPicked] = useState<Record<string, boolean>>({});
  const [catsSet, setCats] = useState<Record<string, string>>({});
  const [skipRaw, setSkipRaw] = useState(true);
  const [onlyStock, setOnlyStock] = useState(false);
  const picked = useMemo(() => Object.fromEntries(groups.map(([g]) => [g, pickedSet[g] ?? DOMYSLNIE(g)])), [groups, pickedSet]);
  const cats = useMemo(() => Object.fromEntries(groups.map(([g]) => [g, catsSet[g] ?? guessCategory(g, paths)])), [groups, catsSet, paths]);

  const selected = useMemo(() => rows.filter((r) =>
    picked[r.group || "(bez grupy)"] && r.type !== "usługa" && !(skipRaw && SUROWIEC(r)) && !(onlyStock && !(parseFloat(r.stock) > 0)),
  ), [rows, picked, skipRaw, onlyStock]);

  const report = useMemo(() => {
    if (!selected.length) return null;
    const bySym = new Map<string, any>(), byEan = new Map<string, any>();
    (products || []).forEach((p: any) => {
      bySym.set(String(p.productId), p);
      const old = p.productData?.inco?.symbol;
      if (old && !bySym.has(String(old))) bySym.set(String(old), p);
      if (p.ean) byEan.set(String(p.ean), p);
      if (p.gtin) byEan.set(String(p.gtin), p);
    });
    const match = (r: Row) => bySym.get(r.symbol) || (goodEan(r.ean) ? byEan.get(r.ean) : undefined);
    const names = new Map<string, number>();
    selected.forEach((r) => names.set(r.name, (names.get(r.name) || 0) + 1));
    const numeric = (s: string) => /^\d{1,5}$/.test(s) && +s >= 1 && +s <= 10999;
    return {
      inMp: selected.filter(match),
      newToMp: selected.filter((r) => !match(r)),
      internal: selected.filter((r) => goodEan(r.ean) && r.ean.startsWith("1234567")).length,
      otherEan: selected.filter((r) => goodEan(r.ean) && !r.ean.startsWith("1234567")),
      badEan: selected.filter((r) => r.ean && !goodEan(r.ean)),
      noEan: selected.filter((r) => !r.ean).length,
      nSym: selected.filter((r) => /^N\d+$/.test(r.symbol)).length,
      otherSym: selected.filter((r) => !numeric(r.symbol) && !/^N\d+$/.test(r.symbol)),
      noCategory: selected.filter((r) => !cats[r.group || "(bez grupy)"]).length,
      sameName: [...names].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]),
      stock: selected.filter((r) => parseFloat(r.stock) > 0).length,
    };
  }, [selected, products, cats]);

  const run = () => imp.mutate({
    rows: selected.map((r) => ({ ...r, category: cats[r.group || "(bez grupy)"] || "" })),
  });

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Import z Subiekta INCO" back="/kody" />
      <main className="max-w-4xl lg:max-w-none mx-auto p-4 space-y-4">
        <Card className="bg-white"><CardContent className="p-4 space-y-3 text-sm">
          <p>Produkty czytam z karty <b>ST_INCO</b> w arkuszu Magazyn (to eksport z Subiektu INCO, ten sam, z którego aplikacja bierze stany).
            Najpierw zobaczysz raport, zapis dopiero po kliknięciu „Importuj”. Subiekt i sklep zostają bez zmian. Zdjęcia dodasz później w aplikacji.</p>
          <p className="text-stone-500">Kody z Subiekta (np. N123, stare EAN) zostają przy imporcie, żeby zgadzały się stany. Nowe Symbole i EAN nadajesz niżej, w „Ujednolicenie kodów”.</p>
          <Button onClick={() => (load ? refetch() : setLoad(true))} disabled={isLoading}>
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />} Wczytaj z Subiekta INCO
          </Button>
          {data && <span className="ml-3 text-stone-500">{rows.length} pozycji{data.last ? ` · stany pobrane ${new Date(data.last).toLocaleString("pl-PL")}` : ""}</span>}
          {error && <p className="text-red-600">{String(error.message)}{/Nieznana akcja|unknown/i.test(String(error.message)) ? " – wdróż nową wersję skryptu (Kod.gs 0.17.0)." : ""}</p>}
        </CardContent></Card>

        {groups.length > 0 && (
          <Card className="bg-white"><CardContent className="p-4 space-y-2 text-sm">
            <p className="font-medium">Co importować i do jakiej kategorii</p>
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-stone-500"><th className="py-1">Grupa w Subiekcie</th><th>Pozycji</th><th>Kategoria w aplikacji</th></tr></thead>
                <tbody>
                  {groups.map(([g, n]) => (
                    <tr key={g} className="border-t border-stone-100">
                      <td className="py-1"><label className="inline-flex items-center gap-2">
                        <input type="checkbox" checked={!!picked[g]} onChange={(e) => setPicked((p) => ({ ...p, [g]: e.target.checked }))} /> {g}
                      </label></td>
                      <td>{n}</td>
                      <td>
                        <select className="h-8 w-full max-w-xs rounded-md border border-stone-200 bg-white px-2 text-sm" disabled={!picked[g]}
                          value={cats[g] || ""} onChange={(e) => setCats((c) => ({ ...c, [g]: e.target.value }))}>
                          <option value="">— bez kategorii —</option>
                          {paths.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={skipRaw} onChange={(e) => setSkipRaw(e.target.checked)} /> Pomiń surowce na wagę/objętość (j.m. gram, mililitry)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={onlyStock} onChange={(e) => setOnlyStock(e.target.checked)} /> Tylko ze stanem większym niż 0</label>
          </CardContent></Card>
        )}

        {report && (
          <Card className="bg-white"><CardContent className="p-4 space-y-2 text-sm">
            <p className="font-medium">Raport</p>
            <p>Do importu: <b>{selected.length}</b> (ze stanem &gt; 0: {report.stock}) · już w Manager Products: <b>{report.inMp.length}</b> · nowe: <b>{report.newToMp.length}</b></p>
            <p>Symbole z „N”: <b>{report.nSym}</b> · EAN wewnętrzny 1234567…: <b>{report.internal}</b> · bez kodu: <b>{report.noEan}</b> · bez kategorii: <b>{report.noCategory}</b></p>
            <List title="Już w aplikacji (dopisuję tylko brakujące pola i stary Symbol INCO)" items={report.inMp} render={(r) => `${r.symbol} · ${r.name}`} />
            <List title="Zły kod kreskowy (nie zapisuję go jako EAN, zostaje w mapie)" items={report.badEan} render={(r) => `${r.symbol} · ${r.ean} · ${r.name}`} />
            <List title="Inny poprawny EAN (zapisuję jako GTIN)" items={report.otherEan} render={(r) => `${r.symbol} · ${r.ean} · ${r.name}`} />
            <List title="Symbol inny niż liczba lub N…" items={report.otherSym} render={(r) => `${r.symbol} · ${r.name}`} />
            <List title="Ta sama nazwa przy kilku Symbolach (kandydaci na warianty)" items={report.sameName} render={([n, k]) => `${n} – ${k}×`} />
            <Button onClick={run} disabled={imp.isPending}>
              {imp.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : `Importuj (${report.newToMp.length} nowych, ${report.inMp.length} do dopasowania)`}
            </Button>
            {imp.data && <p className="text-emerald-700">Dodano {imp.data.added}, dopasowano {imp.data.matched}, pominięto {imp.data.skipped}.</p>}
            {imp.error && <p className="text-red-600">{String(imp.error.message)}</p>}
          </CardContent></Card>
        )}

        <Unify />
      </main>
    </div>
  );
}

/** Ujednolicenie: nowe Symbole/EAN wg schematu aplikacji, stare zostają w mapie do zmiany w Subiekcie. */
function Unify() {
  const [show, setShow] = useState(false);
  const prev = trpc.inco.unifyPreview.useQuery({}, { enabled: show, staleTime: 0 });
  const map = trpc.inco.map.useQuery(undefined, { enabled: show });
  const unify = trpc.inco.unify.useMutation({ onSuccess: () => { prev.refetch(); map.refetch(); } });
  const items: any[] = prev.data?.items || [];
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const vis = items.filter((x) => !q || `${x.oldSymbol} ${x.name}`.toLowerCase().includes(q.toLowerCase()));
  const chosen = items.filter((x) => sel[x.id]);

  const saveMap = () => {
    const head = ["Stary Symbol", "Stary EAN", "Nowy Symbol", "Nowy EAN", "Nazwa", "Ujednolicono"];
    const lines = (map.data || []).map((m: any) => [m.oldSymbol, m.oldEan, m.newSymbol, m.newEan, m.name, m.at].map(csvCell).join(";"));
    downloadText([head.map(csvCell).join(";"), ...lines].join("\n"), `mapa-kodow-INCO-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  return (
    <Card className="bg-white"><CardContent className="p-4 space-y-3 text-sm">
      <p className="font-medium">Ujednolicenie kodów (stary → nowy)</p>
      <p className="text-stone-500">Produkty z INCO, których Symbol nie jest liczbą (np. N123). Propozycja wg obecnego schematu: Symbol z końcówką _1272 i EAN 1234567…1272 → Symbol 1272 z tym samym EAN;
        pozostałe → następny wolny Symbol i EAN 1234567+(89000+nr)+cyfra kontrolna. Zapis zmienia kody tylko w aplikacji; stare zostają w mapie (CSV) do zmiany w Subiekcie INCO. Nowe EAN wymagają nowych etykiet.</p>
      {!show ? <Button variant="outline" onClick={() => setShow(true)}>Pokaż propozycję</Button> : (
        <>
          {prev.isLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          {prev.error && <p className="text-red-600">{String(prev.error.message)}</p>}
          {prev.data && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span>Do ujednolicenia: <b>{items.length}</b> · zaznaczone: <b>{chosen.length}</b></span>
                <input className="h-8 rounded-md border border-stone-200 px-2" placeholder="Szukaj (Symbol, nazwa)" value={q} onChange={(e) => setQ(e.target.value)} />
                <Button size="sm" variant="outline" onClick={() => setSel((s) => ({ ...s, ...Object.fromEntries(vis.map((x) => [x.id, true])) }))}>Zaznacz widoczne</Button>
                <Button size="sm" variant="outline" onClick={() => setSel({})}>Odznacz</Button>
              </div>
              {chosen.length > 0 && <p className="text-xs text-stone-500">Numery w podglądzie są liczone dla wszystkich po kolei – przy zapisie części listy zaznaczone dostaną kolejne wolne numery od początku.</p>}
              <div className="max-h-96 overflow-auto border border-stone-100 rounded">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-stone-50"><tr className="text-left text-stone-500"><th className="p-1"></th><th>Stary Symbol</th><th>Stary EAN</th><th>Nowy Symbol</th><th>Nowy EAN</th><th>Nazwa</th><th>Uwagi</th></tr></thead>
                  <tbody>
                    {vis.slice(0, 1500).map((x) => (
                      <tr key={x.id} className="border-t border-stone-100">
                        <td className="p-1"><input type="checkbox" checked={!!sel[x.id]} onChange={(e) => setSel((s) => ({ ...s, [x.id]: e.target.checked }))} /></td>
                        <td>{x.oldSymbol}</td><td>{x.oldEan}</td><td className="font-medium">{x.newSymbol}</td><td>{x.newEan}</td><td>{x.name}</td>
                        <td className="text-stone-500">{x.note || (x.rule === "numer z EAN" ? "EAN bez zmian" : x.rule === "numer z Symbolu" ? "numer z końcówki Symbolu" : "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button disabled={!chosen.length || unify.isPending}
                onClick={() => window.confirm(`Nadać nowe Symbole i EAN ${chosen.length} produktom w aplikacji? Subiekt zmieniasz osobno według mapy.`) && unify.mutate({ ids: chosen.map((x) => x.id) })}>
                {unify.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : `Zapisz nowe kody w aplikacji (${chosen.length})`}
              </Button>
              {unify.data && <p className="text-emerald-700">Zmieniono kody {unify.data.changed} produktom.</p>}
              {unify.error && <p className="text-red-600">{String(unify.error.message)}</p>}
            </>
          )}
          <div className="pt-2 border-t border-stone-100 flex items-center gap-3">
            <span>Mapa kodów (już ujednolicone): <b>{map.data?.length ?? "…"}</b></span>
            <Button size="sm" variant="outline" disabled={!map.data?.length} onClick={saveMap}><Download className="w-4 h-4" /> Pobierz mapę CSV</Button>
          </div>
        </>
      )}
    </CardContent></Card>
  );
}
