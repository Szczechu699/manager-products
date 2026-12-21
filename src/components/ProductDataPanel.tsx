import { useEffect, useMemo, useRef, useState } from "react";
import { Wrench, Package, Truck, Link2, ListTree, Layers, X, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AttributeFields from "@/components/AttributeFields";
import VariantsEditor from "@/components/VariantsEditor";
import PriceHint from "@/components/PriceHint";
import { trpc } from "@/providers/trpc";
import { api } from "@/lib/api";
import type { Dict } from "@/lib/dictionaries";
import { COUNTRIES, TYPE_LABELS, joinDims, splitDims, type ProductData, type ProductType } from "@/lib/productData";
import type { Variant } from "@/lib/export";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface BasicFields { suggestedPrice: string; purchaseCost: string; quantity: string; weight: string; dimensions: string }

/** Symbol (SKU) i EAN do ręcznej zmiany: puste = automatycznie. original = kody zapisanego produktu (edycja). */
export interface Codes {
  symbol: string; ean: string; setSymbol: (v: string) => void; setEan: (v: string) => void;
  original?: { symbol: string; ean: string }; onError?: (hasError: boolean) => void;
}

type Tab = "ogolne" | "magazyn" | "wysylka" | "powiazane" | "atrybuty" | "warianty";

/**
 * Sekcja „Dane produktu” wzorowana na WooCommerce: typ produktu + zakładki Ogólne, Magazyn, Wysyłka,
 * Powiązane produkty, Atrybuty i (dla produktu z wariantami) Warianty.
 * Atrybuty pokazują tylko te zmapowane do kategorii w Ustawienia → Słowniki → Atrybuty kategorii.
 */
export default function ProductDataPanel({
  fields, setField, pd, setPd, attrs, setAttrs, variants, setVariants, dicts, category, settings,
  rowId, symbol, ean, highlight, codes,
}: {
  fields: BasicFields; setField: (k: keyof BasicFields, v: string) => void;
  pd: ProductData; setPd: (pd: ProductData) => void;
  attrs: Record<string, string>; setAttrs: (a: Record<string, string>) => void;
  variants: Variant[]; setVariants: (v: Variant[]) => void;
  dicts: Dict[]; category: string; settings: any;
  rowId?: number; symbol?: string; ean?: string; highlight?: Set<string>; codes?: Codes;
}) {
  const type: ProductType = pd.type || (variants.length ? "variable" : "simple");
  const [tab, setTab] = useState<Tab>("ogolne");
  const up = (patch: Partial<ProductData>) => setPd({ ...pd, ...patch });
  const hl = (k: string) => (highlight?.has(k) ? "ring-2 ring-emerald-400" : "");
  const variantNames = pd.variantAttrs || [...new Set(variants.flatMap((v) => Object.keys(v.values || {})))];
  const isVar = type === "variable";
  const codesOnParent = pd.codes === "parent";
  const setCodes = (onParent: boolean) => { const n = { ...pd }; if (onParent) n.codes = "parent"; else delete n.codes; setPd(n); };
  const vTotal = variants.reduce((a, v) => a + (Number(v.qty) || 0), 0);
  const manage = pd.manageStock !== false;
  const dims = splitDims(fields.dimensions);
  const setDim = (i: number, v: string) => { const d = [...dims] as [string, string, string]; d[i] = v; setField("dimensions", joinDims(d)); };

  const changeType = (t: ProductType) => {
    if (t !== "variable" && variants.length && !confirm(`Produkt ma ${variants.length} wariantów. Zmiana typu usunie je. Kontynuować?`)) return;
    if (t !== "variable" && variants.length) setVariants([]);
    setPd({ ...pd, type: t });
    if (t === "variable") setTab("atrybuty");
    else if (tab === "warianty") setTab("ogolne");
  };
  const toggleVariant = (n: string) => {
    const has = variantNames.includes(n);
    up({ variantAttrs: has ? variantNames.filter((x) => x !== n) : [...variantNames, n] });
    if (has) setVariants(variants.map((v) => { const vals = { ...v.values }; delete vals[n]; return { ...v, values: vals }; }).filter((v) => Object.keys(v.values).length));
  };

  const tabs: { id: Tab; label: string; icon: any; show: boolean }[] = [
    { id: "ogolne", label: "Ogólne", icon: Wrench, show: type !== "grouped" },
    { id: "magazyn", label: "Magazyn", icon: Package, show: true },
    { id: "wysylka", label: "Wysyłka", icon: Truck, show: type !== "grouped" },
    { id: "powiazane", label: "Powiązane produkty", icon: Link2, show: true },
    { id: "atrybuty", label: "Atrybuty", icon: ListTree, show: true },
    { id: "warianty", label: "Warianty", icon: Layers, show: isVar },
  ];
  const visible = tabs.filter((t) => t.show);
  const cur = visible.some((t) => t.id === tab) ? tab : visible[0].id;
  const row = "grid sm:grid-cols-[150px_1fr] lg:grid-cols-[210px_1fr] gap-1 sm:gap-3 sm:items-center";
  const lbl = "text-xs lg:text-sm text-stone-600";
  const sel = "w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  return (
    <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-stone-200 bg-stone-50">
        <span className="text-sm lg:text-base font-semibold">Dane produktu —</span>
        <select className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm font-medium" value={type} onChange={(e) => changeType(e.target.value as ProductType)}>
          {(Object.keys(TYPE_LABELS) as ProductType[]).map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
        </select>
      </div>
      <div className="flex flex-col sm:flex-row">
        <nav className="flex flex-wrap sm:flex-col sm:flex-nowrap sm:w-44 lg:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-stone-200 bg-stone-50">
          {visible.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm whitespace-nowrap text-left border-b-2 sm:border-b-0 sm:border-l-2 ${cur === t.id ? "border-stone-900 bg-white font-medium" : "border-transparent text-sky-800"}`}>
              <t.icon className="w-3.5 h-3.5" /> {t.label}
              {t.id === "warianty" && variants.length ? <span className="text-stone-400">({variants.length})</span> : null}
            </button>
          ))}
        </nav>
        <div className="flex-1 p-3 lg:p-5 space-y-3 lg:space-y-4 min-w-0">
          {cur === "ogolne" && (
            <>
              <div className={row}>
                <Label className={lbl}>{isVar ? "Cena (zł) – domyślna wariantów" : "Cena (zł)"}</Label>
                <Input className={hl("suggestedPrice")} inputMode="decimal" value={fields.suggestedPrice} onChange={(e) => setField("suggestedPrice", e.target.value)} />
              </div>
              <div className={row}>
                <Label className={lbl}>Cena promocyjna (zł)</Label>
                <Input inputMode="decimal" value={pd.salePrice || ""} onChange={(e) => up({ salePrice: e.target.value })} />
              </div>
              <div className={row}>
                <Label className={lbl}>Harmonogram promocji</Label>
                <div className="flex gap-2 items-center">
                  <Input type="date" value={pd.saleFrom || ""} onChange={(e) => up({ saleFrom: e.target.value })} />
                  <span className="text-xs text-stone-400">–</span>
                  <Input type="date" value={pd.saleTo || ""} onChange={(e) => up({ saleTo: e.target.value })} />
                </div>
              </div>
              <div className="empty:hidden">
                <PriceHint settings={settings} category={category} attrs={attrs} cost={fields.purchaseCost} price={fields.suggestedPrice}
                  onUse={(v) => setField("suggestedPrice", v)} />
              </div>
              <p className="text-[11px] lg:text-xs text-stone-500">Koszt zakupu jest w „Dane wewnętrzne” – nie idzie do sklepu.</p>
            </>
          )}

          {cur === "magazyn" && (
            <>
              {isVar && (
                <div className={row}>
                  <Label className={lbl}>Kody SKU i EAN</Label>
                  <div className="space-y-1 text-sm">
                    <label className="flex items-center gap-2"><input type="radio" checked={!codesOnParent} onChange={() => setCodes(false)} /> Każdy wariant ma własne SKU i EAN</label>
                    <label className="flex items-center gap-2"><input type="radio" checked={codesOnParent} onChange={() => setCodes(true)} /> Tylko produkt nadrzędny (warianty bez kodów, z własną liczbą sztuk)</label>
                  </div>
                </div>
              )}
              {isVar && !codesOnParent ? null : codes && !/^R\d+$/.test(codes.symbol) ? <CodesFields codes={codes} rowId={rowId} row={row} lbl={lbl} /> : (
                <>
                  <div className={row}>
                    <Label className={lbl}>SKU (Symbol)</Label>
                    <Input value={/^R\d+$/.test(symbol || "") ? "" : symbol || ""} disabled placeholder="nadawany przy zapisie" />
                  </div>
                  {(!isVar || codesOnParent) && <div className={row}>
                    <Label className={lbl}>EAN</Label>
                    <Input value={ean || ""} disabled placeholder="nadawany przy zapisie" />
                  </div>}
                </>
              )}
              {isVar && <p className="text-[11px] lg:text-xs text-sky-900 bg-sky-50 rounded-md px-2 py-1.5">{codesOnParent
                ? "SKU i EAN ma tylko produkt nadrzędny – tak idzie do Subiektu i WordPressa. Warianty nie mają kodów, tylko swoją liczbę sztuk; sklep odejmuje sztuki wybranego wariantu."
                : "Produkt z wariantami nie ma SKU ani EAN (jak w WordPressie). Każdy wariant dostaje własne SKU i EAN przy zapisie – widać je w zakładce Warianty."}</p>}
              {isVar && codesOnParent && variants.some((v) => v.sku) && <p className="text-[11px] lg:text-xs text-amber-900 bg-amber-50 rounded-md px-2 py-1.5">Warianty mają już SKU ({variants.filter((v) => v.sku).map((v) => v.sku).join(", ")}) – przy zapisie je stracą, a numery wrócą do puli. Jeśli są już w Subiekcie albo WordPressie, usuń je tam ręcznie.</p>}
              {type !== "grouped" && (
                <>
                  <div className={row}>
                    <Label className={lbl}>Zarządzanie stanem</Label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={manage} onChange={(e) => up({ manageStock: e.target.checked })} /> Śledź stan magazynowy tego produktu
                    </label>
                  </div>
                  <div className={row}>
                    <Label className={lbl}>Ilość</Label>
                    <Input className={hl("quantity")} inputMode="numeric" value={isVar ? String(vTotal) : fields.quantity} disabled={isVar}
                      title={isVar ? "Suma sztuk wariantów" : undefined} onChange={(e) => setField("quantity", e.target.value)} />
                  </div>
                  {isVar && <p className="text-[11px] lg:text-xs text-stone-500 sm:pl-[162px] -mt-2">Suma sztuk wariantów – zmieniasz je w zakładce Warianty.</p>}
                  {manage && (
                    <>
                      <div className={row}>
                        <Label className={lbl}>Zamówienia oczekujące</Label>
                        <div className="flex flex-col gap-1 text-sm">
                          {([["no", "Nie zezwalaj"], ["notify", "Pozwalaj, ale poinformuj klienta"], ["yes", "Zezwól"]] as const).map(([v, l]) => (
                            <label key={v} className="flex items-center gap-2">
                              <input type="radio" name="backorders" checked={(pd.backorders || "no") === v} onChange={() => up({ backorders: v })} /> {l}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className={row}>
                        <Label className={lbl}>Niski próg zapasów</Label>
                        <Input inputMode="numeric" value={pd.lowStock || ""} onChange={(e) => up({ lowStock: e.target.value })} placeholder="próg domyślny w sklepie" />
                      </div>
                    </>
                  )}
                  <div className={row}>
                    <Label className={lbl}>Sprzedawany pojedynczo</Label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={!!pd.soldIndividually} onChange={(e) => up({ soldIndividually: e.target.checked })} /> Ogranicz zakupy do 1 sztuki w zamówieniu
                    </label>
                  </div>
                </>
              )}
            </>
          )}

          {cur === "wysylka" && (
            <>
              <div className={row}>
                <Label className={lbl}>Waga (kg)</Label>
                <Input className={hl("weight")} inputMode="decimal" value={fields.weight} onChange={(e) => setField("weight", e.target.value)} placeholder="0.05" />
              </div>
              <div className={row}>
                <Label className={lbl}>Wymiary (cm) <span className="text-stone-400">po złożeniu</span></Label>
                <div className={`grid grid-cols-3 gap-2 rounded-md ${hl("dimensions")}`}>
                  {["Długość", "Szerokość", "Wysokość"].map((ph, i) => (
                    <Input key={ph} inputMode="decimal" placeholder={ph} value={dims[i]} onChange={(e) => setDim(i, e.target.value)} />
                  ))}
                </div>
              </div>
              <div className={row}>
                <Label className={lbl}>Klasa wysyłkowa</Label>
                <Input list="dl-shipclass" value={pd.shippingClass || ""} onChange={(e) => up({ shippingClass: e.target.value })} placeholder="Brak klasy wysyłkowej" />
                <datalist id="dl-shipclass">
                  {(dicts.find((d) => d.field === "shippingClass")?.values || []).map((v) => <option key={v} value={v} />)}
                </datalist>
              </div>
              <p className="text-sm font-medium pt-1">Dane celne <span className="text-xs font-normal text-stone-500">– AI uzupełnia je przy „Napisz opisy AI”</span></p>
              <div className={row}>
                <Label className={lbl}>Kod towarowy (HS/CN)</Label>
                <Input className={hl("hsCode")} inputMode="numeric" value={pd.hsCode || ""} onChange={(e) => up({ hsCode: e.target.value })} placeholder="np. 71171900" />
              </div>
              <div className={row}>
                <Label className={lbl}>Kraj pochodzenia</Label>
                <select className={`${sel} ${hl("customsCountry")}`} value={pd.customsCountry || ""} onChange={(e) => up({ customsCountry: e.target.value })}>
                  <option value="">Wybierz kraj (puste = z pola Pochodzenie)</option>
                  {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n} ({c})</option>)}
                </select>
              </div>
              <div className={row}>
                <Label className={lbl}>Opis celny</Label>
                <Input className={hl("customsDescription")} value={pd.customsDescription || ""} maxLength={35} onChange={(e) => up({ customsDescription: e.target.value })} placeholder="np. handmade beaded bracelet (do 35 znaków)" />
              </div>
            </>
          )}

          {cur === "powiazane" && (
            <>
              {type === "grouped" && (
                <div className={row}>
                  <Label className={lbl}>Produkty w grupie</Label>
                  <ProductPicker value={pd.grouped || []} onChange={(v) => up({ grouped: v })} exclude={symbol} />
                </div>
              )}
              <div className={row}>
                <Label className={lbl}>Sprzedaż dodatkowa</Label>
                <ProductPicker value={pd.upsells || []} onChange={(v) => up({ upsells: v })} exclude={symbol} />
              </div>
              <div className={row}>
                <Label className={lbl}>Sprzedaż krzyżowa</Label>
                <ProductPicker value={pd.crossSells || []} onChange={(v) => up({ crossSells: v })} exclude={symbol} />
              </div>
              <p className="text-[11px] lg:text-xs text-stone-500">Sprzedaż dodatkowa = droższe zamienniki na stronie produktu; krzyżowa = podpowiedzi w koszyku. W eksporcie po Symbolu (SKU).</p>
            </>
          )}

          {cur === "atrybuty" && (
            <>
              {!category && <p className="text-xs text-stone-500">Wybierz kategorię, żeby zobaczyć jej atrybuty.</p>}
              {category && <p className="text-[11px] lg:text-xs text-stone-500">Widać atrybuty przypisane do tej kategorii. Inny wybierz z listy „Dodaj atrybut globalny” – możesz go od razu przypisać do kategorii, żeby następnym razem był na liście.</p>}
              {isVar && <p className="text-xs text-stone-500">Zaznacz „do wariantów” przy atrybutach, z których klient wybiera (np. Wzór, Odcień), i ich wartości. Potem zakładka Warianty → Wygeneruj warianty.</p>}
              <AttributeFields dicts={dicts} category={category} value={attrs} onChange={setAttrs} highlight={highlight}
                variantNames={isVar ? variantNames : undefined} onToggleVariant={isVar ? toggleVariant : undefined} />
            </>
          )}

          {cur === "warianty" && isVar && (
            <VariantsEditor id={rowId} dicts={dicts} category={category} attrs={attrs} symbol={symbol} codesOnParent={codesOnParent}
              names={variantNames} onNames={(n) => up({ variantAttrs: n })}
              value={variants} onChange={setVariants}
              defaultVariant={pd.defaultVariant} onDefault={(v) => up({ defaultVariant: v })} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Symbol i EAN: generują się same (puste pole = automatycznie), ale można je wpisać ręcznie.
 * Po wpisaniu aplikacja sprawdza w skrypcie, czy Symbol jest wolny i czy EAN jest poprawny i nieużywany.
 */
function CodesFields({ codes, rowId, row, lbl, noEan }: { codes: Codes; rowId?: number; row: string; lbl: string; noEan?: boolean }) {
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState<{ symbol?: string; ean?: string }>({});
  const [checking, setChecking] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { symbol, ean, original, onError } = codes;
  const sym = symbol.trim(), code = ean.trim();
  const changedSym = sym && sym !== (original?.symbol || "");
  const changedEan = code && code !== (original?.ean || "");

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setChecking(true);
      try {
        const r: any = await api("codes.check", { symbol: changedSym ? sym : "", ean: changedEan ? code : "", id: rowId });
        setNext(r.next ?? null);
        const e = { symbol: changedSym ? r.symbolError || "" : "", ean: changedEan ? r.eanError || "" : "" };
        setErr(e);
        onError?.(!!(e.symbol || e.ean));
      } catch { /* bez sieci – sprawdzi skrypt przy zapisie */ }
      finally { setChecking(false); }
    }, 600);
    return () => { if (timer.current) clearTimeout(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sym, code]);

  const autoSym = original?.symbol ? "" : `automatycznie${next ? ` (następny wolny: ${next})` : ""}`;
  return (
    <>
      <div className={row}>
        <Label className={lbl}>SKU (Symbol)</Label>
        <div>
          <Input inputMode="numeric" value={symbol} onChange={(e) => codes.setSymbol(e.target.value.replace(/\D/g, ""))}
            placeholder={autoSym} className={err.symbol ? "border-red-400" : ""} />
          {err.symbol ? <p className="text-[11px] text-red-600 mt-0.5">{err.symbol}</p>
            : changedSym && !checking ? <p className="text-[11px] text-emerald-700 mt-0.5">Symbol wolny{original?.symbol ? " – zmieni się przy zapisie (EAN wewnętrzny też)" : ""}.</p>
            : !original?.symbol && <p className="text-[11px] lg:text-xs text-stone-500 mt-0.5">Puste = nadany automatycznie przy zapisie. Możesz wpisać własny – sprawdzę, czy wolny.</p>}
        </div>
      </div>
      {!noEan && <div className={row}>
        <Label className={lbl}>EAN</Label>
        <div>
          <Input inputMode="numeric" value={ean} onChange={(e) => codes.setEan(e.target.value.replace(/\D/g, ""))}
            placeholder="automatycznie z Symbolu (EAN wewnętrzny)" className={err.ean ? "border-red-400" : ""} />
          {err.ean ? <p className="text-[11px] text-red-600 mt-0.5">{err.ean}</p>
            : changedEan && !checking ? <p className="text-[11px] text-emerald-700 mt-0.5">EAN poprawny i wolny.</p>
            : <p className="text-[11px] lg:text-xs text-stone-500 mt-0.5">Puste = EAN wewnętrzny z Symbolu. Wpisz kod producenta albo GS1, jeśli produkt go ma.</p>}
        </div>
      </div>}
    </>
  );
}

/** Wybór produktów z katalogu (po nazwie albo Symbolu) – zapisuje Symbole. */
function ProductPicker({ value, onChange, exclude }: { value: string[]; onChange: (v: string[]) => void; exclude?: string }) {
  const [q, setQ] = useState("");
  const { data: products } = trpc.products.list.useQuery({});
  const bySymbol = useMemo(() => new Map((products || []).map((p: any) => [String(p.productId), p])), [products]);
  const hits = q.trim().length < 2 ? [] : (products || []).filter((p: any) => {
    const s = String(p.productId);
    if (s === exclude || value.includes(s)) return false;
    const t = q.toLowerCase();
    return s.includes(t) || String(p.name || "").toLowerCase().includes(t);
  }).slice(0, 8);
  return (
    <div className="space-y-1">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((s) => (
            <span key={s} className="px-2 py-0.5 rounded-full text-xs bg-stone-100 flex items-center gap-1">
              {s}{(bySymbol.get(s) as any)?.name ? ` · ${(bySymbol.get(s) as any).name}` : ""}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== s))} aria-label="Usuń"><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-stone-400" />
        <Input className="pl-7" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj produktu (nazwa albo Symbol)…" />
      </div>
      {hits.length > 0 && (
        <div className="rounded-md border border-stone-200 divide-y divide-stone-100">
          {hits.map((p: any) => (
            <button key={p.id} type="button" className="w-full text-left px-2 py-1.5 text-xs hover:bg-stone-50"
              onClick={() => { onChange([...value, String(p.productId)]); setQ(""); }}>
              <b>{p.productId}</b> · {p.name || "(bez nazwy)"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
