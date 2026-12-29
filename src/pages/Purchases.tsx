// Zakupy w podróży i paczki (21.12.2026). Wszystko zapisuje się najpierw w telefonie (kolejka wysyłek),
// więc działa bez internetu; lista pokazuje też to, co jeszcze czeka na wysłanie.
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { api, driveThumb, driveLink, getSettings } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { blobToBase64, photoSrc, resizeImage, type PhotoData } from "@/lib/image";
import { useRecorder } from "@/lib/useRecorder";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import PageHeader from "@/components/PageHeader";
import OutboxBadge from "@/components/OutboxBadge";
import { PurchaseTabs } from "@/components/SectionTabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Camera, Images, Loader2, Mic, MicOff, Package, PackageOpen, Plus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { doSpakowania, inTransit, num, totals, whereIs, type Parcel, type Purchase, type RapeLine } from "@/lib/purchases";
import { usePurchases } from "@/lib/usePurchases";

/* eslint-disable @typescript-eslint/no-explicit-any */
const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
const today = () => new Date().toLocaleDateString("sv-SE"); // RRRR-MM-DD w strefie telefonu
// Waluty Ameryki Południowej, Środkowej i Północnej (z Karaibami) + PLN/EUR/USD
const WALUTY: [string, string][] = [
  ["PLN", "złoty"], ["EUR", "euro"], ["USD", "dolar amerykański"], ["CAD", "dolar kanadyjski"], ["MXN", "peso meksykańskie"],
  ["GTQ", "quetzal (Gwatemala)"], ["BZD", "dolar Belize"], ["HNL", "lempira (Honduras)"], ["NIO", "córdoba (Nikaragua)"], ["CRC", "colón (Kostaryka)"],
  ["PAB", "balboa (Panama)"], ["CUP", "peso kubańskie"], ["DOP", "peso dominikańskie"], ["HTG", "gourde (Haiti)"], ["JMD", "dolar jamajski"],
  ["COP", "peso kolumbijskie"], ["VES", "boliwar (Wenezuela)"], ["PEN", "sol (Peru)"], ["BOB", "boliviano (Boliwia)"], ["BRL", "real (Brazylia)"],
  ["CLP", "peso chilijskie"], ["ARS", "peso argentyńskie"], ["PYG", "guarani (Paragwaj)"], ["UYU", "peso urugwajskie"], ["GYD", "dolar gujański"], ["SRD", "dolar surinamski"],
];
const SEL = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";
function CurrencySelect({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const known = WALUTY.some(([c]) => c === value);
  return (
    <div>
      <Label className="text-xs text-stone-500">{label}</Label>
      <select className={SEL} value={value || "PLN"} onChange={(e) => onChange(e.target.value)}>
        {!known && value && <option value={value}>{value}</option>}
        {WALUTY.map(([c, n]) => <option key={c} value={c}>{c} – {n}</option>)}
      </select>
    </div>
  );
}
const round2 = (n: number) => Math.round(n * 100) / 100;
const PLATNOSCI = ["gotówka", "karta", "przelew"];
// Konta z Finansów (22.12) – dla karty/przelewu Finanse dopasują płatność do wyciągu z tego konta
const KONTA_FINANSOW = ["mBank PLN", "mBank EUR", "Revolut PLN", "Revolut EUR", "Revolut GBP", "Revolut USD", "Revolut COP", "PayPal PL", "PayPal USA", "Erste Sp. z o.o. [PLN]", "Erste Sp. z o.o. [EUR]"];
function PaymentSelect({ value, onChange, label, account, onAccount }: { value: string; onChange: (v: string) => void; label: string; account: string; onAccount: (v: string) => void }) {
  return (
    <>
      <div>
        <Label className="text-xs text-stone-500">{label}</Label>
        <select className={SEL} value={value || "gotówka"} onChange={(e) => onChange(e.target.value)}>
          {PLATNOSCI.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </div>
      {value && value !== "gotówka" && (
        <div className="col-span-2">
          <Label className="text-xs text-stone-500">Z jakiego konta (opcjonalnie)</Label>
          <Input className="mt-1" list="dl-konta-fin" value={account} onChange={(e) => onAccount(e.target.value)} placeholder="np. Revolut PLN" />
          <datalist id="dl-konta-fin">{KONTA_FINANSOW.map((k) => <option key={k} value={k} />)}</datalist>
        </div>
      )}
    </>
  );
}

const thumb = (p: Purchase) => (p.photos?.[0] ? driveThumb(p.photos[0], 300) : p.pendingPhotos?.[0] ? photoSrc(p.pendingPhotos[0]) : "");

// Miejsce, waluta i gdzie kupione zostają na kolejne zakupy (jak lokalizacja w „Dodaj produkt”)
const LAST_KEY = "mp-ostatni-zakup";
const emptyForm = { name: "", quantity: "1", cost: "", currency: "PLN", payment: "gotówka", paymentAccount: "", boughtAt: "", shop: "", producer: "", tribe: "", place: "", description: "" };
type Form = typeof emptyForm;
function lastValues(): Partial<Form> {
  try { const o = JSON.parse(localStorage.getItem(LAST_KEY) || "{}"); return { currency: o.currency || "PLN", payment: o.payment || "gotówka", paymentAccount: o.paymentAccount || "", shop: o.shop || "", place: o.place || "", tribe: o.tribe || "", producer: o.producer || "" }; }
  catch { return {}; }
}

function PurchaseForm({ edit, tribes, onDone }: { edit?: Purchase; tribes: string[]; onDone: () => void }) {
  const draftKey = edit ? "" : "zakup-nowy";
  const [form, setForm] = useState<Form>(() => edit
    ? { ...emptyForm, ...Object.fromEntries(Object.entries(edit).filter(([k]) => k in emptyForm).map(([k, v]) => [k, String(v ?? "")])) }
    : { ...emptyForm, ...lastValues(), boughtAt: today() });
  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(0);
  const [dictation, setDictation] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [restored, setRestored] = useState(!draftKey);
  // Koszt całkowity: po wpisaniu koszt za sztukę liczy się sam (także po zmianie liczby sztuk)
  const [total, setTotal] = useState("");
  const setTotalCost = (v: string) => { setTotal(v); if (num(v) > 0) setForm((p) => ({ ...p, cost: String(round2(num(v) / (num(p.quantity) || 1))) })); };
  const setQuantity = (v: string) => setForm((p) => ({ ...p, quantity: v, cost: num(total) > 0 ? String(round2(num(total) / (num(v) || 1))) : p.cost }));
  const rec = useRecorder();
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));

  // Szkic nowego zakupu: Android potrafi przeładować stronę po powrocie z aparatu
  useEffect(() => {
    if (!draftKey) return;
    loadDraft<any>(draftKey).then((d) => {
      if (d) { setForm((f) => ({ ...f, ...d.form })); setPhotos(d.photos || []); setDictation(d.dictation || ""); if (d.audio) { rec.setBlob(d.audio); rec.setUrl(URL.createObjectURL(d.audio)); rec.setMime(d.mime || "audio/mp4"); } }
      setRestored(true);
    });
  }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (draftKey && restored) void saveDraft(draftKey, { form, photos, dictation, audio: rec.blob, mime: rec.mime });
  }, [draftKey, restored, form, photos, dictation, rec.blob, rec.mime]);

  const addPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setLoadingPhotos((n) => n + files.length);
    for (const f of files) {
      try { const p = await resizeImage(f, 1600, 0.82); setPhotos((prev) => [...prev, p].slice(0, 20)); }
      catch (err) { alert("Nie udało się wczytać zdjęcia: " + (err as Error).message); }
      finally { setLoadingPhotos((n) => n - 1); }
    }
  };

  const extract = async () => {
    setAiBusy(true);
    try {
      const d: any = await api("purchases.extract", { text: dictation });
      const n = Object.keys(emptyForm).filter((k) => d[k] !== undefined && d[k] !== null && d[k] !== "");
      setForm((p) => ({ ...p, ...Object.fromEntries(n.map((k) => [k, k === "description" && p.description ? `${p.description}\n${d[k]}` : String(d[k])])) }));
      toast.success(n.length ? `Uzupełniono ${n.length} pól – sprawdź` : "AI nie znalazło danych");
      if (n.length) setDictation("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  const save = async () => {
    if (!edit && !photos.length && !rec.blob && !form.name.trim() && !dictation.trim()) return toast.error("Dodaj zdjęcie, nagraj opis albo wpisz nazwę");
    const description = [form.description.trim(), dictation.trim()].filter(Boolean).join("\n");
    await enqueue("purchases.save", {
      uid: edit?.uid || uid(), ...form, description, ...(edit ? {} : { createdAt: new Date().toISOString() }),
      photos, voiceNote: rec.blob ? { name: "voice", contentBase64: await blobToBase64(rec.blob), contentType: rec.mime.split(";")[0] } : undefined,
    }, `Zakup: ${form.name || dictation.slice(0, 30) || "bez nazwy"}`);
    try { localStorage.setItem(LAST_KEY, JSON.stringify({ currency: form.currency, payment: form.payment, paymentAccount: form.paymentAccount, shop: form.shop, place: form.place, tribe: form.tribe, producer: form.producer })); } catch { /* brak */ }
    if (draftKey) void clearDraft(draftKey);
    toast.success(navigator.onLine ? "Zapisano, wysyłam w tle" : "Zapisano w telefonie – wyśle się, gdy będzie internet");
    onDone();
  };

  const field = (k: keyof Form, label: string, extra: Record<string, unknown> = {}) => (
    <div>
      <Label className="text-xs text-stone-500">{label}</Label>
      <Input className="mt-1" value={form[k]} onChange={set(k)} {...extra} />
    </div>
  );

  return (
    <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr_auto] lg:gap-x-8 lg:gap-y-5 lg:items-start">
      <section>
        <Label className="text-sm font-medium text-stone-700 mb-2 block">Zdjęcia {edit ? "(dodaj kolejne)" : ""}</Label>
        <input ref={camRef} type="file" accept="image/*" capture="environment" onChange={addPhotos} className="hidden" />
        <input ref={galRef} type="file" accept="image/*" multiple onChange={addPhotos} className="hidden" />
        <div className="grid grid-cols-4 gap-2">
          {(edit?.photos || []).map((id) => <img key={id} src={driveThumb(id, 300)} alt="" className="aspect-square w-full object-cover rounded-lg opacity-80" />)}
          {photos.map((p, i) => (
            <div key={i} className="relative aspect-square">
              <img src={photoSrc(p)} alt={`Zdjęcie ${i + 1}`} className="w-full h-full object-cover rounded-lg" />
              <button aria-label="Usuń zdjęcie" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))}
                className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 text-white rounded-full text-sm">×</button>
            </div>
          ))}
          {Array.from({ length: loadingPhotos }).map((_, i) => <div key={`l${i}`} className="aspect-square rounded-lg bg-stone-200 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>)}
        </div>
        <div className="grid grid-cols-2 gap-2 mt-2">
          <Button variant="outline" className="h-12" onClick={() => camRef.current?.click()}><Camera className="w-5 h-5 mr-2" /> Aparat</Button>
          <Button variant="outline" className="h-12" onClick={() => galRef.current?.click()}><Images className="w-5 h-5 mr-2" /> Z galerii</Button>
        </div>
      </section>

      <section>
        <Label className="text-sm font-medium text-stone-700 mb-2 block">Opis głosowy</Label>
        {!rec.url ? (
          <Button variant={rec.recording ? "destructive" : "outline"} className="w-full h-12" onClick={rec.recording ? rec.stop : rec.start}>
            {rec.recording ? <><MicOff className="w-5 h-5 mr-2" /> Zatrzymaj</> : <><Mic className="w-5 h-5 mr-2" /> Nagraj głosówkę</>}
          </Button>
        ) : (
          <div className="flex items-center gap-2"><audio src={rec.url} controls className="flex-1 h-10" /><Button variant="ghost" size="icon" aria-label="Usuń nagranie" onClick={rec.clear}><X className="w-4 h-4" /></Button></div>
        )}
        <Textarea className="mt-2" rows={3} value={dictation} onChange={(e) => setDictation(e.target.value)}
          placeholder="Albo podyktuj (Wispr): co to jest, ile sztuk, za ile, gdzie kupione, kto zrobił, plemię, miejsce…" />
        <div className="flex items-center gap-2 mt-1">
          <Button size="sm" type="button" disabled={aiBusy || !dictation.trim() || !navigator.onLine} onClick={extract}>
            {aiBusy ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />} Rozłóż na pola
          </Button>
          <span className="text-[11px] text-stone-500">{navigator.onLine ? "albo zapisz – tekst trafi do opisu" : "bez internetu tekst trafi do opisu"}</span>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:col-start-2 lg:row-start-1 lg:row-span-2">
        <div className="col-span-2">{field("name", "Nazwa", { placeholder: "np. Bransoletka koralikowa" })}</div>
        {field("quantity", "Sztuk", { inputMode: "numeric", onChange: (e: any) => setQuantity(e.target.value) })}
        {field("boughtAt", "Data zakupu", { type: "date" })}
        <div>
          <Label className="text-xs text-stone-500">Koszt całkowity</Label>
          <Input className="mt-1" inputMode="decimal" value={total} onChange={(e) => setTotalCost(e.target.value)}
            placeholder={num(form.cost) > 0 ? String(round2(num(form.cost) * (num(form.quantity) || 1))) : "0"} />
        </div>
        <div>
          {field("cost", "Koszt za sztukę", { inputMode: "decimal", placeholder: "0", onChange: (e: any) => { setTotal(""); setForm((p) => ({ ...p, cost: e.target.value })); } })}
          <p className="text-[11px] text-red-600 mt-1">Przeliczy się automatycznie z kosztu całkowitego i liczby sztuk.</p>
        </div>
        <CurrencySelect label="Waluta" value={form.currency} onChange={(v) => setForm((p) => ({ ...p, currency: v }))} />
        <PaymentSelect label="Zapłacone" value={form.payment} onChange={(v) => setForm((p) => ({ ...p, payment: v }))}
          account={form.paymentAccount} onAccount={(v) => setForm((p) => ({ ...p, paymentAccount: v }))} />
        <div className="col-span-2">{field("shop", "Gdzie kupione", { placeholder: "sklep, targ, osoba" })}</div>
        {field("producer", "Producent / rzemieślnik")}
        {field("tribe", "Plemię", { list: "dl-plemiona" })}
        <datalist id="dl-plemiona">{tribes.map((w) => <option key={w} value={w} />)}</datalist>
        <div className="col-span-2">{field("place", "Miejsce (miejscowość, region, kraj)")}</div>
        <div className="col-span-2">
          <Label className="text-xs text-stone-500">Opis / uwagi</Label>
          <Textarea className="mt-1" rows={3} value={form.description} onChange={set("description")} />
        </div>
        {num(form.cost) > 0 && <p className="col-span-2 text-xs text-stone-500">{form.quantity || 1} szt. × {form.cost} = {round2(num(form.cost) * (num(form.quantity) || 1))} {form.currency}</p>}
      </section>

      <Button className="w-full h-14 text-base lg:col-start-2" disabled={loadingPhotos > 0} onClick={save}>{edit ? "Zapisz zmiany" : "Zapisz zakup"}</Button>
    </div>
  );
}

function ParcelView({ parcel, purchases, parcels, onOpen, onOpenParcel, onDeleted }: {
  parcel: Parcel; purchases: Purchase[]; parcels: Parcel[]; onOpen: (p: Purchase) => void; onOpenParcel: (uid: string) => void; onDeleted: () => void;
}) {
  const [f, setF] = useState(() => ({
    name: parcel.name || "", transportCost: String(parcel.transportCost ?? ""), otherCost: String(parcel.otherCost ?? ""), currency: parcel.currency || "PLN",
    person: parcel.person || "", flightNo: parcel.flightNo || "", sentAt: String(parcel.sentAt || "").slice(0, 10), notes: parcel.notes || "",
    fromPlace: parcel.fromPlace || "", toPlace: parcel.toPlace || "", plannedDelivery: String(parcel.plannedDelivery || "").slice(0, 10),
    transportPayment: parcel.transportPayment || "gotówka", transportAccount: parcel.transportAccount || "",
  }));
  const rec = useRecorder();
  const [un, setUn] = useState({ unpackedAt: String(parcel.unpackedAt || "").slice(0, 10) || today(), unpackPlace: parcel.unpackPlace || "", unpackNotes: parcel.unpackNotes || "" });
  const [adding, setAdding] = useState(false);
  const [fin, setFin] = useState<{ rows: any[]; skipped?: string[]; configured: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stan, setStan] = useState<any[] | null>(null);
  const checkStatus = async () => {
    setBusy(true);
    try { setStan(await api("finance.status", { uid: parcel.uid })); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const byUid = new Map(parcels.map((x) => [x.uid, x]));
  const unpacked = parcel.status === "rozpakowana";
  // rozpakowana paczka pokazuje też zakupy, które już pojechały dalej w innej paczce
  const items = purchases.filter((p) => p.parcelUid === parcel.uid || (unpacked && (parcel.items || []).includes(p.uid)));
  const free = purchases.filter((p) => !inTransit(byUid.get(p.parcelUid || "")) && p.parcelUid !== parcel.uid);
  const children = parcels.filter((x) => x.parentUid === parcel.uid);
  const ancestors = new Set<string>();
  for (let x: Parcel | undefined = parcel, i = 0; x && i < 50; x = byUid.get(x.parentUid || ""), i++) ancestors.add(x.uid);
  const freeParcels = parcels.filter((x) => !ancestors.has(x.uid) && x.parentUid !== parcel.uid && inTransit(x));
  const [addingParcel, setAddingParcel] = useState(false);
  const setParent = (child: Parcel, parentUid: string) => void enqueue("parcels.save", { uid: child.uid, parentUid }, `Paczka w paczce: ${child.name || "bez nazwy"}`);
  const del = async () => {
    const msg = parcel.financeSentAt ? "Koszty tej paczki są już w Finansach – tam trzeba je usunąć osobno. Usunąć paczkę w MP?" : "Usunąć tę paczkę? Zakupy i paczki w środku wrócą jako wolne.";
    if (!confirm(msg)) return;
    await enqueue("parcels.delete", { uid: parcel.uid, force: !!parcel.financeSentAt }, `Usunięcie paczki: ${parcel.name || "bez nazwy"}`);
    toast.success("Usunięto paczkę");
    onDeleted();
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const setItems = (uids: string[]) => void enqueue("parcels.save", { uid: parcel.uid, items: uids }, `Paczka: ${f.name || "bez nazwy"}`);
  const save = async () => {
    const voiceNote = rec.blob ? { name: "voice", contentBase64: await blobToBase64(rec.blob), contentType: rec.mime.split(";")[0] } : undefined;
    await enqueue("parcels.save", { uid: parcel.uid, ...f, voiceNote }, `Paczka: ${f.name || "bez nazwy"}`);
    rec.clear();
    toast.success("Zapisano paczkę");
  };

  const finance = async (send: boolean) => {
    if (parcel.pending) return toast.error("Paczka jeszcze czeka na wysłanie z telefonu – spróbuj, gdy będzie internet");
    setBusy(true);
    try {
      if (!send) setFin(await api("finance.sendParcel", { uid: parcel.uid, preview: true }));
      else {
        // Ponowna wysyłka nadpisuje w Finansach to, co ktoś tam poprawił (status, kategorię, anulowanie)
        const r: any = await api("finance.sendParcel", { uid: parcel.uid });
        toast.success(`Wysłano do Finansów: ${r.sent} pozycji (nowe ${r.added ?? "?"}, zmienione ${r.changed ?? "?"})`);
        if (r.skippedColumns?.length) toast.warning(`Finanse pominęły kolumny: ${r.skippedColumns.join(", ")}`);
        setFin(null);
      }
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const inp = (k: keyof typeof f, label: string, extra: Record<string, unknown> = {}) => (
    <div><Label className="text-xs text-stone-500">{label}</Label><Input className="mt-1" value={f[k]} onChange={set(k)} {...extra} /></div>
  );

  return (
    <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-2 lg:grid-rows-[auto_auto_auto_auto_1fr] lg:gap-x-8 lg:gap-y-5 lg:items-start">
      <section className="grid grid-cols-2 gap-3 lg:row-span-5">
        <div className="col-span-2">{inp("name", "Nazwa paczki", { placeholder: "np. Peru – grudzień" })}</div>
        {inp("fromPlace", "Skąd", { placeholder: "np. Lima" })}
        {inp("toPlace", "Dokąd", { placeholder: "np. Wrocław, ELSTERSKA" })}
        {inp("sentAt", "Data wysłania / wylotu", { type: "date" })}
        {inp("plannedDelivery", "Planowana dostawa", { type: "date" })}
        {inp("transportCost", "Koszt transportu", { inputMode: "decimal" })}
        {inp("otherCost", "Inne koszty (cło, opłaty)", { inputMode: "decimal" })}
        <CurrencySelect label="Waluta kosztów" value={f.currency} onChange={(v) => setF((p) => ({ ...p, currency: v }))} />
        <PaymentSelect label="Transport zapłacony" value={f.transportPayment} onChange={(v) => setF((p) => ({ ...p, transportPayment: v }))}
          account={f.transportAccount} onAccount={(v) => setF((p) => ({ ...p, transportAccount: v }))} />
        {inp("person", "Kto wiezie / osoba")}
        {inp("flightNo", "Nr lotu / linia lotnicza", { placeholder: "np. LA 8065" })}
        <div className="col-span-2"><Label className="text-xs text-stone-500">Uwagi</Label><Textarea className="mt-1" rows={2} value={f.notes} onChange={set("notes")} /></div>
        <div className="col-span-2 space-y-1">
          <Label className="text-xs text-stone-500">Głosówka</Label>
          {parcel.voiceNoteId && <audio controls className="w-full h-10" src={`https://drive.google.com/uc?export=download&id=${parcel.voiceNoteId}`} />}
          {parcel.driveFolderId && <a className="block text-xs underline text-stone-500" href={driveLink(parcel.driveFolderId, true)} target="_blank" rel="noreferrer">Wszystkie nagrania paczki na Dysku</a>}
          {parcel.pendingVoice && <p className="text-xs text-stone-500">Nagranie czeka w telefonie na wysłanie.</p>}
          {!rec.url ? (
            <Button variant={rec.recording ? "destructive" : "outline"} className="w-full" onClick={rec.recording ? rec.stop : rec.start}>
              {rec.recording ? <><MicOff className="w-4 h-4 mr-2" /> Zatrzymaj</> : <><Mic className="w-4 h-4 mr-2" /> Nagraj głosówkę do paczki</>}
            </Button>
          ) : (
            <div className="flex items-center gap-2"><audio src={rec.url} controls className="flex-1 h-10" /><Button variant="ghost" size="icon" aria-label="Usuń nagranie" onClick={rec.clear}><X className="w-4 h-4" /></Button></div>
          )}
          {rec.url && <p className="text-[11px] text-stone-500">Nagranie zapisze się razem z paczką.</p>}
        </div>
        <Button className="col-span-2" onClick={save}>Zapisz paczkę</Button>
      </section>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-stone-800">W paczce: {items.length} · {totals(items) || "bez kosztów"}</h2>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" onClick={() => setAdding((a) => !a)}><Plus className="w-4 h-4 mr-1" /> Zakupy</Button>
            <Button size="sm" variant="outline" onClick={() => setAddingParcel((a) => !a)}><Package className="w-4 h-4 mr-1" /> Paczkę</Button>
          </div>
        </div>
        {parcel.parentUid && byUid.get(parcel.parentUid) && (
          <p className="text-xs text-stone-600 mb-2">Ta paczka jest w środku: <button className="underline" onClick={() => onOpenParcel(parcel.parentUid!)}>📦 {byUid.get(parcel.parentUid)!.name || "paczka"}</button>{" "}
            <button className="text-stone-400 underline" onClick={() => setParent(parcel, "")}>wyjmij</button></p>
        )}
        {addingParcel && (
          <div className="mb-3 rounded-lg border border-stone-200 bg-white p-2 space-y-1">
            {!freeParcels.length && <p className="text-xs text-stone-500">Brak innych nierozpakowanych paczek.</p>}
            {freeParcels.map((x) => (
              <button key={x.uid} className="w-full text-left text-sm px-2 py-1 rounded hover:bg-stone-100" onClick={() => setParent(x, parcel.uid)}>
                + 📦 {x.name || "bez nazwy"} <span className="text-stone-400">{x.fromPlace || "?"} → {x.toPlace || "?"}{x.parentUid ? ` · teraz w „${byUid.get(x.parentUid)?.name || "paczka"}”` : ""}</span>
              </button>
            ))}
          </div>
        )}
        {!!children.length && (
          <ul className="space-y-1 mb-2">
            {children.map((x) => (
              <li key={x.uid} className="flex items-center gap-2 bg-amber-50 rounded-lg border border-amber-200 p-2">
                <button className="flex-1 text-left text-sm" onClick={() => onOpenParcel(x.uid)}>📦 {x.name || "bez nazwy"} <span className="text-xs text-stone-500">{purchases.filter((p) => p.parcelUid === x.uid).length} zakupów · {inTransit(x) ? "nieotwarta" : "rozpakowana"}</span></button>
                <Button size="icon" variant="ghost" aria-label="Wyjmij paczkę" onClick={() => setParent(x, "")}><X className="w-4 h-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        {adding && (
          <div className="mb-3 rounded-lg border border-stone-200 bg-white p-2 space-y-1">
            {!free.length && <p className="text-xs text-stone-500">Wszystkie zakupy są już w paczkach.</p>}
            {free.map((p) => (
              <button key={p.uid} className="w-full text-left text-sm px-2 py-1 rounded hover:bg-stone-100" onClick={() => setItems([...(parcel.items || []), p.uid])}>
                + {p.name || "bez nazwy"} <span className="text-stone-400">{p.quantity}× {p.cost} {p.currency}{whereIs(p, byUid).text ? ` · 📍 ${whereIs(p, byUid).text}` : ""}</span>
              </button>
            ))}
          </div>
        )}
        <ul className="space-y-1">
          {items.map((p) => (
            <li key={p.uid} className="flex items-center gap-2 bg-white rounded-lg border border-stone-200 p-2">
              <button className="flex-1 flex items-center gap-2 text-left" onClick={() => onOpen(p)}>
                {thumb(p) ? <img src={thumb(p)} alt="" className="w-10 h-10 rounded object-cover" /> : <div className="w-10 h-10 rounded bg-stone-100" />}
                <span className="text-sm">{p.name || "bez nazwy"} <span className="text-xs text-stone-500">{p.quantity}× {p.cost} {p.currency}{p.parcelUid !== parcel.uid ? ` · teraz w „${byUid.get(p.parcelUid || "")?.name || "–"}”` : ""}</span></span>
              </button>
              {p.parcelUid === parcel.uid && <Button size="icon" variant="ghost" aria-label="Wyjmij z paczki" onClick={() => setItems((parcel.items || []).filter((x) => x !== p.uid))}><X className="w-4 h-4" /></Button>}
            </li>
          ))}
        </ul>
      </section>

      <RapeSection parcel={parcel} name={f.name} />

      <SupplierLink parcel={parcel} />

      <section className="rounded-lg border border-stone-200 bg-white p-3 space-y-3">
        <h2 className="text-sm font-semibold text-stone-800 flex items-center gap-2"><PackageOpen className="w-4 h-4" /> Rozpakowanie {unpacked && <span className="text-emerald-700 font-normal">· rozpakowana {String(parcel.unpackedAt || "").slice(0, 10)}</span>}</h2>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-xs text-stone-500">Data</Label><Input type="date" className="mt-1" value={un.unpackedAt} onChange={(e) => setUn((u) => ({ ...u, unpackedAt: e.target.value }))} /></div>
          <div><Label className="text-xs text-stone-500">Miejsce</Label><Input className="mt-1" value={un.unpackPlace} placeholder="np. ELSTERSKA" onChange={(e) => setUn((u) => ({ ...u, unpackPlace: e.target.value }))} /></div>
          <div className="col-span-2"><Label className="text-xs text-stone-500">Uwagi</Label><Textarea rows={2} className="mt-1" value={un.unpackNotes} onChange={(e) => setUn((u) => ({ ...u, unpackNotes: e.target.value }))} /></div>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => void enqueue("parcels.unpack", { uid: parcel.uid, ...un }, `Rozpakowanie: ${f.name}`).then(() => toast.success("Zapisano rozpakowanie"))}>{unpacked ? "Zapisz zmiany" : "Rozpakuj"}</Button>
          {unpacked && <Button variant="ghost" onClick={() => confirm("Cofnąć rozpakowanie?") && void enqueue("parcels.unpack", { uid: parcel.uid, undo: true }, `Cofnięcie: ${f.name}`)}>Cofnij</Button>}
        </div>
      </section>

      <section className="rounded-lg border border-stone-200 bg-white p-3 space-y-2">
        <h2 className="text-sm font-semibold text-stone-800">Koszty do aplikacji Finanse</h2>
        <p className="text-xs text-stone-500">
          {parcel.financeSentAt ? `Wysłano ${new Date(parcel.financeSentAt).toLocaleString("pl-PL")}. Ponowna wysyłka tylko aktualizuje pozycje do zatwierdzenia – w Finansach zmienione wrócą jako „zmienione”.` : "Transport i zakupy trafią w Finansach do zatwierdzenia. Gotówka zgrupowana po dniu i miejscu zakupu, karta i przelew – każdy zakup osobno (Finanse dopasują go do wyciągu)."}
        </p>
        {!fin ? <Button variant="outline" disabled={busy} onClick={() => finance(false)}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Pokaż, co pójdzie</Button> : (
          <>
            <ul className="text-xs space-y-1">
              {fin.rows.map((r) => <li key={r.id}><b>{r.kwota} {r.waluta}</b>{r.kwota_pln && r.waluta !== "PLN" ? ` (${r.kwota_pln} zł)` : ""} · {r.sposob_platnosci}{r.konto_platnosci ? ` (${r.konto_platnosci})` : ""} · {r.data_operacji} · {r.kategoria} · {r.kontrahent || "—"} · <span className="text-stone-500">{r.opis}</span></li>)}
              {!fin.rows.length && <li className="text-stone-500">Brak kosztów do wysłania.</li>}
              {fin.rows.some((r) => r.waluta !== "PLN" && !r.kwota_pln) && <li className="text-amber-700">Brak kursu NBP dla części pozycji.</li>}
            </ul>
            {!!fin.skipped?.length && (
              <div className="text-xs text-amber-700">
                <p className="font-medium">Uwagi:</p>
                <ul className="list-disc pl-4">{fin.skipped.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            )}
            {!fin.configured && <p className="text-xs text-amber-700">Najpierw ustaw adres API i token Finansów: Ustawienia → Integracje → Finanse.</p>}
            <div className="flex gap-2">
              <Button disabled={busy || !fin.rows.length || !fin.configured} onClick={() => finance(true)}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Wyślij do Finansów</Button>
              <Button variant="ghost" onClick={() => setFin(null)}>Anuluj</Button>
            </div>
          </>
        )}
        {parcel.financeSentAt && !fin && (
          <div className="space-y-1">
            <Button variant="outline" size="sm" disabled={busy} onClick={checkStatus}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Sprawdź w Finansach</Button>
            {stan && (
              <ul className="text-xs space-y-1">
                {stan.map((r) => (
                  <li key={r.id}>
                    <span className={`inline-block rounded px-1.5 mr-1 ${STATUS_FIN[r.status] || "bg-stone-100 text-stone-700"}`}>{r.status || "?"}</span>
                    <b>{r.kwota} {r.waluta}</b> · {r.sposob} · <span className="text-stone-500">{r.opis}</span>{r.uwagi ? <span className="text-amber-700"> · {r.uwagi}</span> : null}
                  </li>
                ))}
                {!stan.length && <li className="text-stone-500">W Finansach nie ma jeszcze pozycji z tej paczki.</li>}
              </ul>
            )}
          </div>
        )}
      </section>
      <button className="text-xs text-red-600 underline lg:col-start-2 justify-self-start" onClick={del}>Usuń paczkę</button>
    </div>
  );
}

/** Link dla producenta: formularz bez aplikacji MP, w wybranym języku; produkty trafiają do tej paczki. */
function SupplierLink({ parcel }: { parcel: Parcel }) {
  const [lang, setLang] = useState(parcel.supplierLang || "es");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(parcel.supplierCode || "");
  const link = code ? `${location.origin}${location.pathname}#/dostawca/${code}?api=${encodeURIComponent(getSettings().url)}&lang=${lang}` : "";
  const make = async (close = false) => {
    setBusy(true);
    try { const r: any = await api("parcels.supplierLink", { uid: parcel.uid, lang, close }); setCode(r.code); if (r.code) toast.success("Link gotowy – skopiuj i wyślij producentowi"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-3 space-y-2">
      <h2 className="text-sm font-semibold text-stone-800">Link dla producenta</h2>
      <p className="text-xs text-stone-500">Producent dodaje zdjęcia i dane produktów przez przeglądarkę, bez aplikacji. Produkty trafią do tej paczki.</p>
      <div className="flex gap-2 items-center">
        <select className="h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Język formularza">
          <option value="es">Español</option><option value="en">English</option><option value="pl">Polski</option>
        </select>
        <Button size="sm" variant="outline" disabled={busy || parcel.pending || !navigator.onLine} onClick={() => make()}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} {code ? "Nowy link" : "Utwórz link"}</Button>
        {code && <Button size="sm" variant="ghost" disabled={busy} onClick={() => make(true)}>Zamknij link</Button>}
      </div>
      {link && (
        <div className="flex gap-2">
          <Input readOnly value={link} className="text-xs" onFocus={(e) => e.target.select()} />
          <Button size="sm" onClick={() => void navigator.clipboard.writeText(link).then(() => toast.success("Skopiowano"))}>Kopiuj</Button>
        </div>
      )}
      {parcel.pending && <p className="text-[11px] text-stone-500">Link da się utworzyć, gdy paczka wyśle się z telefonu.</p>}
    </section>
  );
}

/** Rapé z zamówień Magazynu (karty ZAKUPY_ZAM/ZAKUPY_POZ) – MP dopisuje paczkę do karty ZAKUPY_PACZKI Magazynu. */
function RapeSection({ parcel, name }: { parcel: Parcel; name: string }) {
  const q = trpc.rape.orders.useQuery(undefined, { enabled: navigator.onLine });
  const data = q.data as any;
  const [lines, setLines] = useState<RapeLine[]>(() => parcel.rape || []);
  const [order, setOrder] = useState("");
  const [busy, setBusy] = useState(false);
  const packed: any[] = data?.packed || [];
  const positions: any[] = data?.positions || [];
  const magRow = (pos: string) => parcel.magazynId ? packed.find((r) => r.parcel === parcel.magazynId && r.position === pos) : undefined;
  const elsewhere = (pos: string) => packed.filter((r) => r.position === pos && /^nowa$/i.test(r.status) && r.parcel !== parcel.magazynId).reduce((a, r) => a + num(r.g), 0);
  const left = (p: any) => doSpakowania(p.ordered, p.received, elsewhere(p.id));
  const add = (p: any) => setLines((l) => l.some((x) => x.position === p.id) ? l : [...l, { position: p.id, order: p.order, symbol: p.symbol, family: p.family, producer: p.producer, g: left(p), notes: "" }]);
  const upd = (i: number, k: "g" | "notes", v: string) => setLines((l) => l.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const save = async () => {
    if (lines.some((x) => !(num(x.g) > 0))) return toast.error("Każda pozycja rapé musi mieć wagę > 0 g");
    await enqueue("parcels.save", { uid: parcel.uid, rape: lines.map((x) => ({ ...x, g: num(x.g) })) }, `Rapé w paczce: ${name || "bez nazwy"}`);
    toast.success("Zapisano – rapé pójdzie do Magazynu po wysłaniu kolejki");
  };
  const sync = async () => {
    setBusy(true);
    try { const r: any = await api("rape.sync", { uid: parcel.uid }); toast.success(`Magazyn: paczka ${r.magazynId || parcel.magazynId}`); void q.refetch(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const changed = JSON.stringify(lines) !== JSON.stringify(parcel.rape || []);
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-3 space-y-3">
      <h2 className="text-sm font-semibold text-stone-800">Rapé z zamówień Magazynu {parcel.magazynId && <span className="font-normal text-stone-500">· {parcel.magazynId}</span>}</h2>
      {!navigator.onLine && <p className="text-xs text-stone-500">Bez internetu widać tylko zapisane pozycje; listę zamówień pobiorę po połączeniu.</p>}
      {q.error && <p className="text-xs text-red-700">{(q.error as Error).message}</p>}
      {data?.cardMissing && <p className="text-xs text-amber-700">W arkuszu Magazynu nie ma karty ZAKUPY_PACZKI (Magazyn 3.29) – zapis do Magazynu się nie uda.</p>}
      {parcel.magazynError && <p className="text-xs text-red-700">Błąd zapisu do Magazynu: {parcel.magazynError}</p>}
      {data && (
        <div className="space-y-2">
          <select className="w-full h-9 rounded-md border border-stone-300 bg-white px-2 text-sm" value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Zamówienie rapé">
            <option value="">{data.orders.length ? "Wybierz zamówienie…" : "Brak otwartych zamówień"}</option>
            {data.orders.map((o: any) => <option key={o.id} value={o.id}>{o.id} · {o.date}{o.trip ? ` · ${o.trip}` : ""}{o.producers ? ` · ${o.producers}` : ""}</option>)}
          </select>
          {order && positions.filter((p) => p.order === order).map((p) => (
            <button key={p.id} disabled={lines.some((x) => x.position === p.id)} className="w-full text-left text-sm px-2 py-1 rounded hover:bg-stone-100 disabled:opacity-40" onClick={() => add(p)}>
              + {p.symbol || p.family} <span className="text-stone-500">{p.producer} · zamówiono {p.ordered} g · przyjęto {p.received} g · do spakowania {left(p)} g</span>
            </button>
          ))}
        </div>
      )}
      <ul className="space-y-2">
        {lines.map((x, i) => {
          const m = magRow(x.position), p = positions.find((y) => y.id === x.position);
          const locked = !!m && !/^nowa$/i.test(m.status);
          const over = p && num(x.g) > Math.max(0, p.ordered - p.received - elsewhere(p.id));
          return (
            <li key={x.position} className="rounded-lg border border-stone-200 p-2 space-y-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="flex-1">{x.symbol || x.family} <span className="text-xs text-stone-500">{x.position}{x.producer ? ` · ${x.producer}` : ""}</span></span>
                {m && <span className="text-[11px] rounded bg-stone-100 px-1.5">{m.status}{m.receipt ? ` · ${m.receipt}` : ""}{m.receivedG !== null && m.receivedG !== undefined ? ` · przyjęto ${m.receivedG} g` : ""}</span>}
                <Button size="icon" variant="ghost" disabled={locked} aria-label="Usuń z paczki" onClick={() => setLines((l) => l.filter((_, j) => j !== i))}><X className="w-4 h-4" /></Button>
              </div>
              <div className="flex gap-2">
                <Input className="w-28" inputMode="decimal" disabled={locked} value={String(x.g)} onChange={(e) => upd(i, "g", e.target.value)} aria-label="Ilość w gramach" />
                <Input className="flex-1" disabled={locked} placeholder="Uwagi dla Magazynu" value={x.notes || ""} onChange={(e) => upd(i, "notes", e.target.value)} />
              </div>
              {over && <p className="text-xs text-amber-700">Więcej niż zostało do spakowania ({Math.max(0, p.ordered - p.received - elsewhere(p.id))} g) – zapiszę, ale sprawdź.</p>}
              {m?.notesMag && <p className="text-xs text-stone-500">Magazyn: {m.notesMag}</p>}
            </li>
          );
        })}
        {!lines.length && <li className="text-xs text-stone-500">Brak rapé w tej paczce.</li>}
      </ul>
      <div className="flex gap-2 flex-wrap">
        <Button disabled={!changed} onClick={save}>Zapisz rapé</Button>
        {(parcel.magazynError || (parcel.rape?.length && !parcel.magazynSyncAt)) && <Button variant="outline" disabled={busy || parcel.pending} onClick={sync}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Wyślij rapé do Magazynu</Button>}
      </div>
      {parcel.magazynSyncAt && <p className="text-[11px] text-stone-500">W Magazynie od {new Date(parcel.magazynSyncAt).toLocaleString("pl-PL")}</p>}
    </section>
  );
}

// Statusy z karty WYDATKI_ZEWNETRZNE w Finansach
const STATUS_FIN: Record<string, string> = {
  "do zatwierdzenia": "bg-amber-100 text-amber-800", "przyjęte": "bg-emerald-100 text-emerald-800",
  "zmienione": "bg-sky-100 text-sky-800", "odrzucone": "bg-red-100 text-red-700",
};

/** Kafelek paczki na liście: trasa, daty, koszty, osoba (także dla rozpakowanych). */
function ParcelCard({ pa, purchases, parcels, onClick }: { pa: Parcel; purchases: Purchase[]; parcels: Map<string, Parcel>; onClick: () => void }) {
  const it = purchases.filter((p) => p.parcelUid === pa.uid || (!inTransit(pa) && (pa.items || []).includes(p.uid)));
  const inner = [...parcels.values()].filter((x) => x.parentUid === pa.uid).length;
  const d = (v?: string) => String(v || "").slice(0, 10);
  const koszty = [num(pa.transportCost) ? `transport ${pa.transportCost} ${pa.currency}` : "", num(pa.otherCost) ? `inne ${pa.otherCost} ${pa.currency}` : ""].filter(Boolean).join(" · ");
  return (
    <li>
      <button className="w-full h-full flex flex-col text-left bg-white rounded-lg border border-stone-200 p-3 lg:p-4 lg:space-y-1" onClick={onClick}>
        <div className="flex justify-between gap-2"><span className="font-medium">{pa.name || "Paczka"}</span>
          <span className={`text-xs lg:text-sm ${inTransit(pa) ? "text-amber-700" : "text-emerald-700"}`}>{inTransit(pa) ? "w drodze" : `rozpakowana ${d(pa.unpackedAt)}`}</span></div>
        <div className="text-xs lg:text-sm text-stone-600">{pa.fromPlace || "?"} → {pa.toPlace || "?"}{!inTransit(pa) && pa.unpackPlace ? ` · rozpakowana w: ${pa.unpackPlace}` : ""}</div>
        <div className="text-xs lg:text-sm text-stone-500">{[pa.sentAt && `wysłana ${d(pa.sentAt)}`, pa.plannedDelivery && `planowana dostawa ${d(pa.plannedDelivery)}`].filter(Boolean).join(" · ") || "bez dat"}</div>
        <div className="text-xs lg:text-sm text-stone-500">{it.length} zakupów{inner ? ` · ${inner} paczek w środku` : ""} · {totals(it) || "—"}{koszty ? ` · ${koszty}` : ""}</div>
        <div className="text-xs lg:text-sm text-stone-400 lg:text-stone-500">{[pa.person, pa.flightNo].filter(Boolean).join(" · ")}{pa.parentUid ? ` · w paczce „${parcels.get(pa.parentUid)?.name || "?"}”` : ""}{pa.pending ? " · czeka na wysłanie" : ""}{pa.financeSentAt ? " · w Finansach" : ""}</div>
      </button>
    </li>
  );
}

export default function Purchases() {
  const [sp, setSp] = useSearchParams();
  const view = sp.get("v") || "lista"; // lista | paczki | nowy | zakup | paczka
  const id = sp.get("id") || "";
  const go = (v: string, i = "") => setSp(i ? { v, id: i } : { v });
  const navigate = useNavigate();
  const { purchases, parcels, loading, error } = usePurchases();
  const { data: settings } = trpc.settings.get.useQuery();
  const tribes: string[] = (settings?.dictionaries || []).find((d: any) => d.name === "Plemię")?.values || [];
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [onlyFree, setOnlyFree] = useState(true);
  const parcelName = (u?: string) => parcels.find((p) => p.uid === u)?.name || "paczka";

  const parcelMap = new Map(parcels.map((p) => [p.uid, p]));
  const makeParcel = async () => {
    const u = uid();
    await enqueue("parcels.save", { uid: u, name: `Paczka ${today()}`, items: [...sel], ...(sel.size ? { sentAt: today() } : {}), createdAt: new Date().toISOString() }, "Nowa paczka");
    setSel(new Set());
    go("paczka", u);
  };

  const title = { nowy: "Nowy zakup", zakup: "Zakup", paczka: "Paczka" }[view] || "Zakupy i dostawy";
  const purchase = purchases.find((p) => p.uid === id);
  const parcel = parcels.find((p) => p.uid === id);
  const list = purchases.filter((p) => !onlyFree || !inTransit(parcelMap.get(p.parcelUid || "")));

  return (
    <div className="min-h-screen bg-stone-50 pb-24">
      <PageHeader title={title} back={view === "lista" || view === "paczki" ? "/" : view === "paczka" ? "/zakupy?v=paczki" : "/zakupy"} right={<OutboxBadge />} />
      <main className={`max-w-lg md:max-w-3xl mx-auto p-4 space-y-4 lg:[&_input]:bg-white lg:[&_textarea]:bg-white ${view === "lista" || view === "paczki" ? "md:max-w-none" : "lg:max-w-6xl lg:mx-0"}`}>
        {(view === "lista" || view === "paczki") && (
          <PurchaseTabs />
        )}
        {loading && <p className="text-sm text-stone-400">Ładowanie…</p>}
        {error && !purchases.length && <p className="text-sm text-amber-700">{navigator.onLine ? String(error.message) : "Bez internetu – widać zakupy zapisane w tym telefonie."}</p>}

        {view === "lista" && (
          <>
            <Button className="w-full h-14 md:w-auto md:h-11 md:px-6 text-base" onClick={() => go("nowy")}><Plus className="w-5 h-5 mr-2" /> Dodaj zakup</Button>
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Tylko na miejscu (bez paczek w drodze)
            </label>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-3 min-[1800px]:grid-cols-4">
              {list.map((p) => (
                <li key={p.uid} className="flex items-center gap-3 bg-white rounded-lg border border-stone-200 p-2 lg:p-3 min-w-0">
                  {!inTransit(parcelMap.get(p.parcelUid || "")) && <input type="checkbox" aria-label={`Zaznacz ${p.name || "zakup"}`} checked={sel.has(p.uid)}
                    onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(p.uid); else n.delete(p.uid); return n; })} />}
                  <button className="flex-1 min-w-0 flex items-center gap-3 text-left" onClick={() => go("zakup", p.uid)}>
                    {thumb(p) ? <img src={thumb(p)} alt="" className="w-14 h-14 lg:w-24 lg:h-24 shrink-0 rounded object-cover" /> : <div className="w-14 h-14 lg:w-24 lg:h-24 shrink-0 rounded bg-stone-100" />}
                    <div className="min-w-0">
                      <div className="text-sm lg:text-base font-medium truncate lg:whitespace-normal">{p.name || "bez nazwy"}</div>
                      <div className="text-xs lg:text-sm text-stone-500">{p.quantity || 1}× {p.cost || "?"} {p.currency} · {String(p.boughtAt || "").slice(0, 10)}</div>
                      <div className="text-xs lg:text-sm text-stone-400 lg:text-stone-500 truncate lg:whitespace-normal">{[p.shop, p.tribe, p.place].filter(Boolean).join(" · ")}</div>
                      {whereIs(p, parcelMap).text && <div className={`text-[11px] lg:text-sm ${whereIs(p, parcelMap).transit ? "text-amber-700" : "text-emerald-700"}`}>📍 {whereIs(p, parcelMap).text}</div>}
                      {(p.parcelUid || p.pending || p.productId) && <div className="text-[11px] lg:text-sm text-stone-500">{p.parcelUid ? `📦 ${parcelName(p.parcelUid)}` : ""}{p.productId ? ` · w katalogu ${p.productId}` : ""}{p.pending ? " · czeka na wysłanie" : ""}</div>}
                    </div>
                  </button>
                </li>
              ))}
              {!loading && !list.length && <p className="text-sm text-stone-500">Brak zakupów{onlyFree ? " na miejscu" : ""}.</p>}
            </ul>
            {sel.size > 0 && (
              <div className="fixed bottom-20 lg:bottom-6 inset-x-0 lg:left-48 px-4">
                <Button className="w-full max-w-lg mx-auto flex h-12 shadow-lg" onClick={makeParcel}><Package className="w-5 h-5 mr-2" /> Zrób paczkę z {sel.size} zakupów</Button>
              </div>
            )}
          </>
        )}

        {view === "paczki" && (
          <>
            <Button variant="outline" onClick={makeParcel}><Plus className="w-4 h-4 mr-1" /> Nowa pusta paczka</Button>
            {[["W drodze", parcels.filter(inTransit)], ["Rozpakowane", parcels.filter((pa) => !inTransit(pa))]].map(([label, group]) => (
              <section key={label as string} className="space-y-2">
                <h2 className="text-sm font-semibold text-stone-700">{label as string} ({(group as Parcel[]).length})</h2>
                <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3 xl:grid-cols-3 min-[1800px]:grid-cols-4">
                  {(group as Parcel[]).map((pa) => <ParcelCard key={pa.uid} pa={pa} purchases={purchases} parcels={parcelMap} onClick={() => go("paczka", pa.uid)} />)}
                  {!(group as Parcel[]).length && <p className="text-sm text-stone-500">{label === "W drodze" ? "Brak. Zaznacz zakupy na liście i „Zrób paczkę” albo utwórz pustą paczkę." : "Brak."}</p>}
                </ul>
              </section>
            ))}
          </>
        )}

        {view === "nowy" && <PurchaseForm tribes={tribes} onDone={() => go("lista")} />}
        {view === "zakup" && purchase && (
          <>
            {purchase.driveFolderId && <a className="text-xs underline text-stone-500" href={driveLink(purchase.driveFolderId, true)} target="_blank" rel="noreferrer">Folder na Dysku</a>}
            {purchase.parcelUid && <button className="block text-xs underline text-stone-500" onClick={() => go("paczka", purchase.parcelUid!)}>📦 {parcelName(purchase.parcelUid)}</button>}
            {whereIs(purchase, parcelMap).text && <p className={`text-sm ${whereIs(purchase, parcelMap).transit ? "text-amber-700" : "text-emerald-700"}`}>📍 Teraz: {whereIs(purchase, parcelMap).text}</p>}
            {purchase.productRowId
              ? <Link to={`/produkt/${purchase.productRowId}`} className="block text-sm text-emerald-700 underline">W katalogu: {purchase.productId || `produkt ${purchase.productRowId}`}</Link>
              : <Button variant="outline" className="w-full" disabled={purchase.pending} onClick={() => navigate(`/rejestracja?zakup=${encodeURIComponent(purchase.uid)}`)}>
                  Dodaj do katalogu („Dodaj produkt” z danymi i zdjęciami)
                </Button>}
            {purchase.pending && !purchase.productRowId && <p className="text-[11px] text-stone-500">Najpierw zakup musi się wysłać z telefonu.</p>}
            <PurchaseForm key={purchase.uid} edit={purchase} tribes={tribes} onDone={() => go("lista")} />
            {!inTransit(parcelMap.get(purchase.parcelUid || "")) && (
              <button className="w-full text-xs text-red-600 underline" onClick={() => confirm("Usunąć ten zakup z listy?") && void enqueue("purchases.save", { uid: purchase.uid, status: "anulowany" }, "Usunięcie zakupu").then(() => go("lista"))}>
                Usuń zakup
              </button>
            )}
          </>
        )}
        {view === "paczka" && parcel && <ParcelView key={parcel.uid} parcel={parcel} purchases={purchases} parcels={parcels} onOpen={(p) => go("zakup", p.uid)} onOpenParcel={(u) => go("paczka", u)} onDeleted={() => go("paczki")} />}
        {(view === "zakup" && !purchase) || (view === "paczka" && !parcel) ? <p className="text-sm text-stone-500">Nie znaleziono – może jeszcze się wczytuje.</p> : null}
      </main>
    </div>
  );
}
