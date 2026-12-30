import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams } from "react-router";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { photoSrc, resizeImage, type PhotoData } from "@/lib/image";
import { publicApi } from "@/lib/publicApi";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Publiczny formularz producenta (29.12): bez aplikacji MP i bez tokenu – adres API i kod paczki są w linku.
 * Każdy wysłany produkt to zakup w paczce, z której zrobiono link.
 */
const T = {
  es: { unit: "Precio por unidad", hint: "(historia de este producto y otras cosas que no están en los campos de arriba)", dict: "Dictar (Wispr) o escribir", split: "Repartir en campos", splitOk: "Campos completados – revisa", dictPh: "Qué es, cuántas piezas, precio, quién lo hizo, pueblo, lugar…", title: "Agregar productos", who: "Tu nombre / taller", name: "Nombre del producto", qty: "Cantidad", total: "Precio total", cur: "Moneda",
    producer: "Artesano / productor", tribe: "Pueblo / comunidad", place: "Lugar (pueblo, región, país)", desc: "Descripción", photos: "Fotos", addPhotos: "Agregar fotos",
    send: "Enviar producto", sent: "Enviado. Puedes agregar otro producto.", list: "Ya enviados", need: "Agrega al menos una foto o el nombre", needWho: "Escribe tu nombre",
    bad: "El enlace no es válido o ya expiró. Pide uno nuevo.", parcel: "Paquete" },
  en: { unit: "Price per unit", hint: "(this product's story and anything not covered by the fields above)", dict: "Dictate (Wispr) or type", split: "Split into fields", splitOk: "Fields filled in – please check", dictPh: "What it is, how many, price, who made it, people, place…", title: "Add products", who: "Your name / workshop", name: "Product name", qty: "Quantity", total: "Total price", cur: "Currency",
    producer: "Artisan / producer", tribe: "People / community", place: "Place (town, region, country)", desc: "Description", photos: "Photos", addPhotos: "Add photos",
    send: "Send product", sent: "Sent. You can add another product.", list: "Already sent", need: "Add at least one photo or the name", needWho: "Enter your name",
    bad: "This link is invalid or expired. Ask for a new one.", parcel: "Parcel" },
  pl: { unit: "Cena za sztukę", hint: "(historia tego produktu i inne rzeczy, których nie ma w polach powyżej)", dict: "Podyktuj (Wispr) albo wpisz", split: "Rozłóż na pola", splitOk: "Uzupełniono pola – sprawdź", dictPh: "Co to jest, ile sztuk, za ile, kto zrobił, plemię, miejsce…", title: "Dodaj produkty", who: "Twoje imię / pracownia", name: "Nazwa produktu", qty: "Liczba sztuk", total: "Cena całkowita", cur: "Waluta",
    producer: "Rzemieślnik / producent", tribe: "Plemię / społeczność", place: "Miejsce (miejscowość, region, kraj)", desc: "Opis", photos: "Zdjęcia", addPhotos: "Dodaj zdjęcia",
    send: "Wyślij produkt", sent: "Wysłano. Możesz dodać kolejny produkt.", list: "Już wysłane", need: "Dodaj zdjęcie albo nazwę", needWho: "Wpisz swoje imię",
    bad: "Link jest nieprawidłowy albo wygasł. Poproś o nowy.", parcel: "Paczka" },
};
type Lang = keyof typeof T;
const WALUTY = ["USD", "EUR", "COP", "PEN", "BOB", "BRL", "MXN", "VES", "CLP", "ARS", "PYG", "UYU", "GTQ", "PLN"];
const empty = { name: "", quantity: "1", totalCost: "", unitCost: "", currency: "USD", producer: "", tribe: "", place: "", description: "" };

export default function Supplier() {
  const { code = "" } = useParams();
  const loc = useLocation();
  const q = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const apiUrl = q.get("api") || "";
  const [lang, setLang] = useState<Lang>(() => (["es", "en", "pl"].includes(q.get("lang") || "") ? q.get("lang") : "es") as Lang);
  const t = T[lang];
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState(!apiUrl);
  const [author, setAuthor] = useState(() => localStorage.getItem("mp-dostawca") || "");
  const [f, setF] = useState(() => ({ ...empty, ...JSON.parse(localStorage.getItem("mp-dostawca-ostatnie") || "{}") }));
  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [busy, setBusy] = useState(false);
  const [dictation, setDictation] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [ok, setOk] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = () => publicApi(apiUrl, "supplier.get", { code }).then(setData).catch(() => setErr(true));
  useEffect(() => { if (apiUrl) void load(); }, [apiUrl, code]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF((p: typeof empty) => ({ ...p, [k]: e.target.value }));
  // Cena całkowita ↔ za sztukę: wpisana wartość liczy drugą (także po zmianie liczby sztuk – od ostatnio wpisanej)
  const n = (v: string) => parseFloat(String(v).replace(",", ".")) || 0;
  const r2 = (v: number) => String(Math.round(v * 100) / 100);
  const [lastPrice, setLastPrice] = useState<"total" | "unit">("total");
  const price = (k: "totalCost" | "unitCost", v: string) => {
    setLastPrice(k === "totalCost" ? "total" : "unit");
    setF((p: typeof empty) => {
      const q = n(p.quantity) || 1;
      return k === "totalCost" ? { ...p, totalCost: v, unitCost: n(v) ? r2(n(v) / q) : "" } : { ...p, unitCost: v, totalCost: n(v) ? r2(n(v) * q) : "" };
    });
  };
  const setQty = (v: string) => setF((p: typeof empty) => {
    const q = n(v) || 1;
    if (lastPrice === "unit") return { ...p, quantity: v, totalCost: n(p.unitCost) ? r2(n(p.unitCost) * q) : p.totalCost };
    return { ...p, quantity: v, unitCost: n(p.totalCost) ? r2(n(p.totalCost) / q) : p.unitCost };
  });
  const extract = async () => {
    setAiBusy(true);
    try {
      const d: any = await publicApi(apiUrl, "supplier.extract", { code, text: dictation });
      setF((p: typeof empty) => {
        const x = { ...p };
        (["name", "producer", "tribe", "place"] as const).forEach((k) => { if (d[k]) x[k] = String(d[k]); });
        if (d.description) x.description = [p.description, d.description].filter(Boolean).join("\n");
        if (d.currency && WALUTY.includes(String(d.currency).toUpperCase())) x.currency = String(d.currency).toUpperCase();
        if (d.quantity) x.quantity = String(d.quantity);
        if (n(d.cost)) { x.unitCost = r2(n(d.cost)); x.totalCost = r2(n(d.cost) * (n(x.quantity) || 1)); }
        return x;
      });
      setLastPrice("unit");
      setDictation("");
      alert(t.splitOk);
    } catch (e) { alert((e as Error).message); } finally { setAiBusy(false); }
  };
  const addPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    for (const file of files) { const p = await resizeImage(file, 1600, 0.82); setPhotos((x) => [...x, p].slice(0, 10)); }
  };
  const send = async () => {
    if (!author.trim()) return alert(t.needWho);
    if (!photos.length && !f.name.trim()) return alert(t.need);
    setBusy(true); setOk(false);
    try {
      await publicApi(apiUrl, "supplier.submit", { code, author, ...f, totalCost: f.totalCost || (n(f.unitCost) ? r2(n(f.unitCost) * (n(f.quantity) || 1)) : ""), photos });
      localStorage.setItem("mp-dostawca", author);
      localStorage.setItem("mp-dostawca-ostatnie", JSON.stringify({ currency: f.currency, producer: f.producer, tribe: f.tribe, place: f.place }));
      setF((p: typeof empty) => ({ ...p, name: "", quantity: "1", totalCost: "", unitCost: "", description: "" }));
      setPhotos([]); setOk(true); void load();
    } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  };

  const field = (k: keyof typeof empty, label: string, extra: Record<string, unknown> = {}) => (
    <div><Label className="text-xs text-stone-500">{label}</Label><Input className="mt-1" value={f[k]} onChange={set(k)} {...extra} /></div>
  );
  return (
    <div className="min-h-screen bg-stone-50 p-4">
      <div className="max-w-lg mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">{t.title}</h1>
          <select className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label="Language">
            <option value="es">Español</option><option value="en">English</option><option value="pl">Polski</option>
          </select>
        </div>
        {err && <p className="text-sm text-red-700">{t.bad}</p>}
        {!data && !err && <Loader2 className="w-5 h-5 animate-spin text-stone-400" />}
        {data && (
          <>
            <p className="text-sm text-stone-600">{t.parcel}: {data.name}</p>
            <section className="space-y-1">
              <Label className="text-xs text-stone-500">{t.dict}</Label>
              <Textarea rows={3} value={dictation} onChange={(e) => setDictation(e.target.value)} placeholder={t.dictPh} />
              <Button size="sm" disabled={aiBusy || !dictation.trim()} onClick={extract}>{aiBusy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} {t.split}</Button>
            </section>
            <div><Label className="text-xs text-stone-500">{t.who}</Label><Input className="mt-1" value={author} onChange={(e) => setAuthor(e.target.value)} /></div>
            <section className="space-y-2">
              <Label className="text-xs text-stone-500">{t.photos}</Label>
              <input ref={fileRef} type="file" accept="image/*" multiple onChange={addPhotos} className="hidden" />
              <div className="grid grid-cols-4 gap-2">
                {photos.map((p, i) => (
                  <div key={i} className="relative aspect-square">
                    <img src={photoSrc(p)} alt="" className="w-full h-full object-cover rounded-lg" />
                    <button aria-label="×" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 text-white rounded-full text-sm">×</button>
                  </div>
                ))}
              </div>
              <Button variant="outline" className="w-full h-12" onClick={() => fileRef.current?.click()}>{t.addPhotos}</Button>
            </section>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">{field("name", t.name)}</div>
              {field("quantity", t.qty, { inputMode: "numeric", onChange: (e: any) => setQty(e.target.value) })}
              {field("unitCost", t.unit, { inputMode: "decimal", onChange: (e: any) => price("unitCost", e.target.value) })}
              {field("totalCost", t.total, { inputMode: "decimal", onChange: (e: any) => price("totalCost", e.target.value) })}
              <div><Label className="text-xs text-stone-500">{t.cur}</Label>
                <select className="mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm" value={f.currency} onChange={set("currency")}>{WALUTY.map((w) => <option key={w}>{w}</option>)}</select></div>
              {field("producer", t.producer)}
              {field("tribe", t.tribe)}
              <div className="col-span-2">{field("place", t.place)}</div>
              <div className="col-span-2"><Label className="text-xs text-stone-500">{t.desc} <span className="text-stone-400">{t.hint}</span></Label><Textarea className="mt-1" rows={3} value={f.description} onChange={set("description")} /></div>
            </div>
            <Button className="w-full h-12" disabled={busy} onClick={send}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} {t.send}</Button>
            {ok && <p className="text-sm text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> {t.sent}</p>}
            {!!data.items?.length && (
              <section>
                <h2 className="text-sm font-semibold text-stone-700">{t.list} ({data.items.length})</h2>
                <ul className="text-sm text-stone-600">{data.items.map((x: any, i: number) => <li key={i}>{x.name || "—"} · {x.quantity}× {x.cost} {x.currency}</li>)}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
