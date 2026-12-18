import { useEffect, useMemo, useState } from "react";
import { useLocation, useParams } from "react-router";
import { Loader2, CheckCircle2, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { driveThumb } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Publiczny formularz „uzupełnij dane” (zgłoszenie 28). Osoba z linkiem nie potrzebuje tokenu ani ustawień:
 * adres API jest w linku (?api=…), dostęp daje kod linku. Odpowiedzi czekają w aplikacji na zatwierdzenie.
 */
async function publicApi(url: string, akcja: string, dane: unknown) {
  const res = await fetch(url, {
    method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ akcja, dane }), redirect: "follow",
  });
  if (!res.ok) throw new Error(`Błąd sieci ${res.status}`);
  const out = await res.json();
  if (!out.ok) throw new Error(out.blad || "Błąd");
  return out.dane;
}

export default function Fill() {
  const { code = "" } = useParams();
  const loc = useLocation();
  const apiUrl = useMemo(() => new URLSearchParams(loc.search).get("api") || "", [loc.search]);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [author, setAuthor] = useState(() => localStorage.getItem("mp-uzupelnia") || "");
  const [vals, setVals] = useState<Record<string, string>>({}); // `${productId}|${field}` → wartość
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  // Wpisywanie tej samej wartości w wielu produktach
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [bulkField, setBulkField] = useState("");
  const [bulkVal, setBulkVal] = useState("");
  // Koszt zakupu w EUR: kurs NBP z umowy (Magazyn) albo z dnia przed podaną datą zakupu
  const [rate, setRate] = useState<{ rate: number; table: string; date: string; label: string } | null>(null);
  const [rateBusy, setRateBusy] = useState(false);
  const [rateErr, setRateErr] = useState("");
  const [eur, setEur] = useState<Record<number, string>>({});
  const [custom, setCustom] = useState<Set<string>>(new Set()); // pola listy, w które wpisano nową wartość
  // Atrybuty spoza pól linku – także nowe atrybuty globalne: { productId: [{ name, value, isNew }] }
  const [extra, setExtra] = useState<Record<number, { name: string; value: string; isNew: boolean }[]>>({});

  useEffect(() => {
    if (!apiUrl) { setErr("Link jest niepełny – brakuje adresu aplikacji. Poproś o nowy link."); return; }
    publicApi(apiUrl, "fill.get", { code }).then((d) => {
      setData(d);
      const v: Record<string, string> = {};
      d.products.forEach((p: any) => d.fields.forEach((f: any) => { v[`${p.id}|${f.key}`] = p.values[f.key] || ""; }));
      setVals(v);
    }).catch((e) => setErr(e.message));
  }, [apiUrl, code]);

  const changed = useMemo(() => {
    if (!data) return [];
    const out: { productId: number; field: string; value: string }[] = [];
    data.products.forEach((p: any) => data.fields.forEach((f: any) => {
      const v = (vals[`${p.id}|${f.key}`] || "").trim();
      if (v && v !== String(p.values[f.key] || "")) out.push({ productId: p.id, field: f.key, value: v });
    }));
    data.products.forEach((p: any) => {
      (extra[p.id] || []).forEach((x) => {
        if (x.name.trim() && x.value.trim()) out.push({ productId: p.id, field: `newattr:${x.name.trim()}`, value: x.value.trim() });
      });
      const u = (vals[`${p.id}|uwagi`] || "").trim();
      if (u) out.push({ productId: p.id, field: "uwagi", value: u });
      const e = (eur[p.id] || "").trim();
      if (e && rate && out.some((x) => x.productId === p.id && x.field === "purchaseCost"))
        out.push({ productId: p.id, field: "purchaseEur", value: `${e} EUR × ${rate.rate} (NBP ${rate.table} z ${rate.date}; ${rate.label})` });
    });
    return out;
  }, [data, vals, eur, rate, extra]);

  type Rate = { rate: number; table: string; date: string; label: string };
  const plnAt = (e: string, r: Rate | null) => {
    const n = parseFloat(String(e).replace(",", "."));
    return r && n > 0 ? (Math.round(n * r.rate * 100) / 100).toFixed(2) : "";
  };
  const pln = (e: string) => plnAt(e, rate);
  const setEurFor = (id: number, e: string) => {
    setEur((s) => ({ ...s, [id]: e }));
    const v = pln(e);
    if (v) setVals((s) => ({ ...s, [`${id}|purchaseCost`]: v }));
  };
  // Nowy kurs: zapamiętaj i przelicz już wpisane kwoty w EUR
  const applyRate = (r: Rate | null) => {
    setRate(r);
    if (!r) return;
    setVals((s) => {
      const n = { ...s };
      Object.entries(eur).forEach(([id, e]) => { const v = plnAt(e, r); if (v) n[`${id}|purchaseCost`] = v; });
      return n;
    });
  };
  const loadRate = async (date: string, label: string) => {
    if (!date) return;
    setRateBusy(true); setRateErr("");
    try {
      const r = await publicApi(apiUrl, "fill.rate", { code, date, currency: "EUR" });
      applyRate({ rate: r.rate, table: r.table, date: r.date, label });
    } catch (e) { setRateErr((e as Error).message); applyRate(null); } finally { setRateBusy(false); }
  };
  const pickContract = (id: string) => {
    const c = (data?.contracts || []).find((x: any) => x.id === id);
    if (!c) { applyRate(null); return; }
    const label = `${c.paczka || c.id} (zakup ${c.date})`;
    if (c.rate > 0) applyRate({ rate: c.rate, table: c.table, date: c.rateDate, label });
    else if (c.date) loadRate(c.date, label);
  };

  const applyBulk = (all: boolean) => {
    if (!data || !bulkField || !bulkVal.trim()) return;
    const ids: number[] = all || !sel.size ? data.products.map((p: any) => p.id) : [...sel];
    const eurMode = bulkField === "purchaseCost:EUR";
    const field = eurMode ? "purchaseCost" : bulkField;
    if (eurMode && !rate) { setRateErr("Najpierw wybierz umowę albo datę zakupu (kurs NBP)"); return; }
    setVals((s) => {
      const n = { ...s };
      ids.forEach((id) => { n[`${id}|${field}`] = eurMode ? pln(bulkVal) : bulkVal.trim(); });
      return n;
    });
    if (eurMode) setEur((s) => { const n = { ...s }; ids.forEach((id) => { n[id] = bulkVal.trim(); }); return n; });
  };

  const submit = async () => {
    setBusy(true); setErr("");
    try {
      localStorage.setItem("mp-uzupelnia", author.trim());
      const r = await publicApi(apiUrl, "fill.submit", { code, author, answers: changed });
      setSaved(r.saved);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (err && !data) return <div className="p-6 text-center text-red-700">{err}</div>;
  if (!data) return <div className="p-8 text-center text-stone-500"><Loader2 className="w-5 h-5 animate-spin inline mr-2" />Ładowanie…</div>;
  if (saved !== null) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-600" />
        <p className="text-lg font-semibold">Dziękujemy!</p>
        <p className="text-stone-600">Zapisano {saved} zmian. Zostaną sprawdzone i dodane do produktów.</p>
        <Button variant="outline" onClick={() => setSaved(null)}>Wróć do formularza</Button>
      </div>
    );
  }

  const field = (p: any, f: any) => {
    const k = `${p.id}|${f.key}`;
    const set = (v: string) => setVals((s) => ({ ...s, [k]: v }));
    const cls = vals[k] !== String(p.values[f.key] || "") && vals[k] ? "ring-2 ring-emerald-400" : "";
    if (f.type === "lista" && f.values.length && !custom.has(k)) {
      return (
        <select className={`mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm ${cls}`} value={vals[k] || ""}
          onChange={(e) => { if (e.target.value === "__nowa__") { setCustom((c) => new Set(c).add(k)); set(""); } else set(e.target.value); }}>
          <option value="">—</option>
          {[...new Set([...f.values, ...(vals[k] ? [vals[k]] : [])])].map((o: string) => <option key={o}>{o}</option>)}
          {String(f.key).startsWith("attr:") && <option value="__nowa__">+ nowa wartość (nie ma na liście)…</option>}
        </select>
      );
    }
    if (custom.has(k)) {
      return (
        <div className="flex gap-1.5 items-center mt-1">
          <Input className={cls} autoFocus value={vals[k] || ""} onChange={(e) => set(e.target.value)} placeholder="nowa wartość – trafi do listy po zatwierdzeniu" />
          <button type="button" className="text-[11px] underline shrink-0" onClick={() => { setCustom((c) => { const n = new Set(c); n.delete(k); return n; }); set(""); }}>z listy</button>
        </div>
      );
    }
    if (f.key === "purchaseCost") {
      return (
        <div className="flex gap-1.5 items-center mt-1">
          <Input className={`${cls}`} inputMode="decimal" value={vals[k] || ""} placeholder="zł"
            onChange={(e) => {
              set(e.target.value);
              const n = parseFloat(e.target.value.replace(",", "."));
              if (rate) setEur((s) => ({ ...s, [p.id]: n > 0 ? (Math.round((n / rate.rate) * 100) / 100).toFixed(2) : "" }));
            }} />
          <Input className="w-28" inputMode="decimal" value={eur[p.id] || ""} onChange={(e) => setEurFor(p.id, e.target.value)}
            placeholder="EUR" disabled={!rate} title={rate ? `× ${rate.rate} (NBP ${rate.table})` : "Wybierz u góry umowę albo datę zakupu"} />
        </div>
      );
    }
    if (f.type === "dlugi") return <Textarea className={`mt-1 ${cls}`} rows={3} value={vals[k] || ""} onChange={(e) => set(e.target.value)} />;
    return (
      <>
        <Input className={`mt-1 ${cls}`} inputMode={f.type === "liczba" ? "decimal" : undefined} list={f.values.length ? `dl-${f.key}` : undefined}
          value={vals[k] || ""} onChange={(e) => set(e.target.value)} placeholder={f.type === "wiele" ? "po przecinku" : ""} />
        {f.values.length > 0 && <datalist id={`dl-${f.key}`}>{f.values.map((o: string) => <option key={o} value={o} />)}</datalist>}
      </>
    );
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-28">
      <header className="bg-stone-900 text-stone-50 px-4 py-4">
        <h1 className="text-lg font-semibold">{data.title}</h1>
        <p className="text-xs text-stone-300">OneRiver · {data.products.length} produktów · link ważny do {String(data.until).slice(0, 10)}</p>
      </header>
      <main className="max-w-3xl mx-auto p-4 space-y-3">
        {data.note && <p className="text-sm bg-amber-50 border border-amber-200 rounded p-3 whitespace-pre-line">{data.note}</p>}
        <div>
          <Label>Twoje imię</Label>
          <Input className="mt-1 bg-white" value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="np. Mateusz" />
        </div>
        {data.fields.some((f: any) => f.key === "purchaseCost") && (
          <Card className="bg-white py-0">
            <CardContent className="p-3 space-y-2">
              <p className="text-sm font-medium">Koszt zakupu w EUR</p>
              <p className="text-xs text-stone-500">Wybierz umowę zakupu albo wpisz datę zakupu – kurs średni NBP z dnia roboczego przed tą datą. Potem przy produkcie wpisz kwotę w EUR albo w zł – druga policzy się sama.</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {(data.contracts || []).length > 0 && (
                  <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" defaultValue="" onChange={(e) => pickContract(e.target.value)}>
                    <option value="">— umowa / paczka —</option>
                    {data.contracts.map((c: any) => <option key={c.id} value={c.id}>{c.paczka || c.id} · {c.opis} · {c.date}</option>)}
                  </select>
                )}
                <Input type="date" onChange={(e) => loadRate(e.target.value, `zakup ${e.target.value}`)} />
              </div>
              {rateBusy && <p className="text-xs text-stone-500"><Loader2 className="w-3 h-3 animate-spin inline mr-1" />Pobieram kurs NBP…</p>}
              {rate && <p className="text-xs text-emerald-700">1 EUR = {rate.rate} zł · tabela NBP {rate.table} z {rate.date} · {rate.label}</p>}
              {rateErr && <p className="text-xs text-red-600">{rateErr}</p>}
            </CardContent>
          </Card>
        )}
        <Card className="bg-white py-0">
          <CardContent className="p-3 space-y-2">
            <p className="text-sm font-medium">Wpisz to samo w wielu produktach</p>
            <p className="text-xs text-stone-500">Zaznacz produkty (pole przy nazwie) albo wpisz we wszystkich. Potem możesz poprawić pojedyncze.</p>
            <div className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-2">
              <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={bulkField} onChange={(e) => { setBulkField(e.target.value); setBulkVal(""); }}>
                <option value="">— pole —</option>
                {data.fields.map((f: any) => <option key={f.key} value={f.key}>{f.label}</option>)}
                {data.fields.some((f: any) => f.key === "purchaseCost") && <option value="purchaseCost:EUR">Koszt zakupu w EUR (po kursie NBP)</option>}
              </select>
              {(() => {
                const f = data.fields.find((x: any) => x.key === bulkField);
                if (f && f.type === "lista" && f.values.length) {
                  return (
                    <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={bulkVal} onChange={(e) => setBulkVal(e.target.value)}>
                      <option value="">—</option>
                      {f.values.map((o: string) => <option key={o}>{o}</option>)}
                    </select>
                  );
                }
                return <Input value={bulkVal} onChange={(e) => setBulkVal(e.target.value)} placeholder="wartość" list={f?.values?.length ? `dl-${f.key}` : undefined} />;
              })()}
              <Button variant="outline" disabled={!bulkField || !bulkVal.trim() || !sel.size} onClick={() => applyBulk(false)}>W zaznaczonych ({sel.size})</Button>
              <Button variant="outline" disabled={!bulkField || !bulkVal.trim()} onClick={() => applyBulk(true)}>We wszystkich</Button>
            </div>
            <div className="flex gap-3 text-xs">
              <button type="button" className="underline" onClick={() => setSel(new Set(data.products.map((p: any) => p.id)))}>Zaznacz wszystkie</button>
              <button type="button" className="underline" onClick={() => setSel(new Set())}>Odznacz</button>
            </div>
          </CardContent>
        </Card>
        {data.products.map((p: any) => {
          const img = p.photo ? driveThumb(p.photo, 300) : p.imageUrl;
          return (
            <Card key={p.id} className="bg-white py-0">
              <CardContent className="p-3 space-y-2">
                <div className="flex gap-3 items-center">
                  <input type="checkbox" className="w-4 h-4 shrink-0" checked={sel.has(p.id)}
                    onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                  <div className="w-16 h-16 rounded bg-stone-100 overflow-hidden flex items-center justify-center shrink-0">
                    {img ? <img src={img} alt="" loading="lazy" className="w-full h-full object-cover" /> : <ImageOff className="w-5 h-5 text-stone-400" />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium leading-snug">{p.name || "bez nazwy"}</p>
                    <p className="text-xs text-stone-500">Symbol {p.symbol}{p.category ? ` · ${p.category}` : ""}</p>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {data.fields.map((f: any) => (
                    <div key={f.key} className={f.type === "dlugi" ? "sm:col-span-2" : ""}>
                      <Label className="text-xs text-stone-500">{f.label}</Label>
                      {field(p, f)}
                    </div>
                  ))}
                  <div className="sm:col-span-2 space-y-1.5">
                    {(extra[p.id] || []).map((x, i) => {
                      const setX = (patch: Partial<{ name: string; value: string; isNew: boolean }>) =>
                        setExtra((s) => ({ ...s, [p.id]: (s[p.id] || []).map((y, j) => (j === i ? { ...y, ...patch } : y)) }));
                      const known = (data.attributes || []).find((a: any) => a.name === x.name);
                      return (
                        <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-1.5 items-center">
                          {x.isNew ? (
                            <Input value={x.name} onChange={(e) => setX({ name: e.target.value })} placeholder="nazwa nowego atrybutu, np. Materiał" />
                          ) : (
                            <select className="h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={x.name}
                              onChange={(e) => (e.target.value === "__nowy__" ? setX({ isNew: true, name: "" }) : setX({ name: e.target.value }))}>
                              <option value="">— atrybut —</option>
                              {(data.attributes || []).filter((a: any) => !data.fields.some((f: any) => f.key === `attr:${a.name}`))
                                .map((a: any) => <option key={a.name}>{a.name}</option>)}
                              <option value="__nowy__">+ nowy atrybut (nie ma na liście)…</option>
                            </select>
                          )}
                          <Input value={x.value} onChange={(e) => setX({ value: e.target.value })} placeholder="wartość"
                            list={known?.values?.length ? `ex-${p.id}-${i}` : undefined} />
                          <button type="button" className="text-xs text-stone-500 underline"
                            onClick={() => setExtra((s) => ({ ...s, [p.id]: (s[p.id] || []).filter((_, j) => j !== i) }))}>usuń</button>
                          {known?.values?.length ? <datalist id={`ex-${p.id}-${i}`}>{known.values.map((v: string) => <option key={v} value={v} />)}</datalist> : null}
                        </div>
                      );
                    })}
                    <button type="button" className="text-xs underline text-stone-700"
                      onClick={() => setExtra((s) => ({ ...s, [p.id]: [...(s[p.id] || []), { name: "", value: "", isNew: false }] }))}>
                      + Dodaj atrybut (także nowy)
                    </button>
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-xs text-stone-500">Uwagi (dla nas, nie idą do sklepu)</Label>
                    <Textarea className="mt-1" rows={2} value={vals[`${p.id}|uwagi`] || ""} placeholder="np. brak metki, inny kolor niż na zdjęciu"
                      onChange={(e) => setVals((s) => ({ ...s, [`${p.id}|uwagi`]: e.target.value }))} />
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </main>
      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-stone-200 p-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <span className="text-sm text-stone-600 flex-1">{err ? <span className="text-red-600">{err}</span> : `Zmienionych pól: ${changed.length}`}</span>
          <Button disabled={busy || !changed.length || !author.trim()} onClick={submit}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Wyślij"}
          </Button>
        </div>
      </div>
    </div>
  );
}
