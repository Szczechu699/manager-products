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
    return out;
  }, [data, vals]);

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
    if (f.type === "lista" && f.values.length) {
      return (
        <select className={`mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm ${cls}`} value={vals[k] || ""} onChange={(e) => set(e.target.value)}>
          <option value="">—</option>
          {[...new Set([...f.values, ...(vals[k] ? [vals[k]] : [])])].map((o: string) => <option key={o}>{o}</option>)}
        </select>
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
        {data.products.map((p: any) => {
          const img = p.photo ? driveThumb(p.photo, 300) : p.imageUrl;
          return (
            <Card key={p.id} className="bg-white py-0">
              <CardContent className="p-3 space-y-2">
                <div className="flex gap-3 items-center">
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
