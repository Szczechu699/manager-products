import { useState, useRef, useCallback, useEffect } from "react";
import { useParams, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Camera, Images, Mic, MicOff, Send, Loader2, CheckCircle2, X, ChevronDown, ChevronUp } from "lucide-react";
import { DEFAULT_CATEGORIES } from "@contracts/index";
import { enqueue } from "@/lib/outbox";
import { blobToBase64, photoSrc, resizeImage, type PhotoData } from "@/lib/image";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import { dictByField, type Dict } from "@/lib/dictionaries";
import OutboxBadge from "@/components/OutboxBadge";
import CategoryPicker from "@/components/CategoryPicker";
import ProductDataPanel, { type BasicFields } from "@/components/ProductDataPanel";
import VariantPhotos from "@/components/VariantPhotos";
import InternalData from "@/components/InternalData";
import type { Variant } from "@/lib/export";
import type { ProductData } from "@/lib/productData";
import { DictList } from "@/components/ProductEditDialog";
import PackageNoPicker from "@/components/PackageNoPicker";

/* eslint-disable @typescript-eslint/no-explicit-any */
const MAX_PHOTOS = 6;
const emptyForm = {
  name: "", category: "", purchaseCost: "", suggestedPrice: "", quantity: "1",
  dimensions: "", productDimensions: "", weight: "", descriptionRaw: "", tags: "", location: "", packageNo: "", photoPrompt: "",
  productId: "", ean: "", // puste = automatycznie
};

// Lokalizacja i nr opakowania „globalnie”: zostają na kolejne produkty, dopóki ich nie zmienisz (jak spis z telefonu w Magazynie).
const PLACE_KEY = "mp-ostatnie-miejsce";
function lastPlace(): { location: string; packageNo: string } {
  try { const o = JSON.parse(localStorage.getItem(PLACE_KEY) || "{}"); return { location: o.location || "", packageNo: o.packageNo || "" }; }
  catch { return { location: "", packageNo: "" }; }
}
function rememberPlace(location: string, packageNo: string) {
  try { localStorage.setItem(PLACE_KEY, JSON.stringify({ location, packageNo })); } catch { /* bez pamięci */ }
}

interface Draft {
  form: typeof emptyForm;
  attrs: Record<string, string>;
  pd?: ProductData;
  variants?: Variant[];
  photos: PhotoData[];
  audio?: Blob | null;
  audioType?: string;
  more?: boolean;
}

export default function Register() {
  const { shipmentId } = useParams<{ shipmentId: string }>();
  const navigate = useNavigate();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [form, setForm] = useState(() => ({ ...emptyForm, ...lastPlace() }));
  const [attrs, setAttrs] = useState<Record<string, string>>({});
  const [pd, setPd] = useState<ProductData>({ type: "simple" });
  const [variants, setVariants] = useState<Variant[]>([]);
  const [codesError, setCodesError] = useState(false);
  const [more, setMore] = useState(false);
  const [restored, setRestored] = useState(false);
  const [mimeType, setMimeType] = useState("audio/mp4");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const { data: shipments } = trpc.shipments.list.useQuery();
  const { data: settings } = trpc.settings.get.useQuery();
  const categories: string[] = settings?.categories?.length ? settings.categories : [...DEFAULT_CATEGORIES];
  const dicts: Dict[] = settings?.dictionaries || [];
  const activeShipments = (shipments || []).filter((s: any) => s.status === "active");
  const shipment = (shipments || []).find((s: any) => String(s.id) === String(shipmentId));
  const draftKey = `rejestracja-${shipmentId || ""}`;

  // Szkic: wczytanie po wejściu (także po przeładowaniu strony przez aparat)…
  useEffect(() => {
    if (!shipmentId) return;
    setRestored(false);
    loadDraft<Draft>(draftKey).then((d) => {
      if (d) {
        setForm({ ...emptyForm, ...lastPlace(), ...d.form });
        setAttrs(d.attrs || {});
        setPd(d.pd || { type: "simple" });
        setVariants(d.variants || []);
        setPhotos(d.photos || []);
        setMore(!!d.more);
        if (d.audio) {
          setAudioBlob(d.audio);
          setAudioUrl(URL.createObjectURL(d.audio));
          setMimeType(d.audioType || "audio/mp4");
        }
      }
      setRestored(true);
    });
  }, [draftKey, shipmentId]);

  // …i zapis przy każdej zmianie
  useEffect(() => {
    if (!restored || !shipmentId) return;
    void saveDraft(draftKey, { form, attrs, pd, variants, photos, audio: audioBlob, audioType: mimeType, more } satisfies Draft);
  }, [restored, draftKey, shipmentId, form, attrs, pd, variants, photos, audioBlob, mimeType, more]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = ""; // to samo zdjęcie można wybrać jeszcze raz
    if (!files.length) return;
    setLoadingPhotos((n) => n + files.length);
    for (const f of files) {
      try {
        const p = await resizeImage(f);
        setPhotos((prev) => [...prev, p].slice(0, MAX_PHOTOS));
      } catch (err) {
        alert("Nie udało się wczytać zdjęcia: " + (err as Error).message);
      } finally {
        setLoadingPhotos((n) => n - 1);
      }
    }
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    // zdjęcia wariantów wskazują numer zdjęcia – po usunięciu przesuwamy numery
    setVariants((vs) => vs.map((v) => {
      const n = /^#(\d+)$/.exec(v.photo || "");
      if (!n) return v;
      const k = Number(n[1]);
      return { ...v, photo: k === index ? "" : k > index ? `#${k - 1}` : v.photo };
    }));
  };

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => chunksRef.current.push(e.data);
      setMimeType(recorder.mimeType || "audio/mp4");
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/mp4" });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      setIsRecording(true);
    } catch {
      alert("Brak dostępu do mikrofonu");
    }
  }, []);

  const stopRecording = useCallback(() => {
    mediaRecorderRef.current?.stop();
    setIsRecording(false);
  }, []);

  const resetForm = () => {
    setPhotos([]);
    setAudioBlob(null);
    setAudioUrl(null);
    setForm((p) => ({ ...emptyForm, location: p.location, packageNo: p.packageNo }));
    setAttrs({});
    setPd({ type: "simple" });
    setVariants([]);
    void clearDraft(draftKey);
  };

  const handleSubmit = async () => {
    if (!shipment) return;
    if (photos.length === 0 && !audioBlob && !form.name) {
      alert("Dodaj zdjęcie, nagraj opis albo wpisz nazwę");
      return;
    }
    setIsSubmitting(true);
    try {
      const voiceData = audioBlob
        ? { name: "voice", contentBase64: await blobToBase64(audioBlob), contentType: mimeType.split(";")[0] }
        : undefined;
      const cleanAttrs = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v && String(v).trim()));
      const vs = pd.type === "variable" ? variants.filter((v) => Object.values(v.values || {}).some((x) => String(x).trim())) : [];
      const qty = vs.length ? vs.reduce((a, v) => a + (Number(v.qty) || 0), 0) || 1 : form.quantity ? parseInt(form.quantity) : 1;
      await enqueue(
        "products.register",
        {
          shipmentId: shipment.id,
          photos,
          voiceNote: voiceData,
          manualData: {
            name: form.name || undefined,
            category: form.category || undefined,
            purchaseCost: form.purchaseCost ? parseFloat(form.purchaseCost.replace(",", ".")) : undefined,
            suggestedPrice: form.suggestedPrice ? parseFloat(form.suggestedPrice.replace(",", ".")) : undefined,
            quantity: qty,
            dimensions: form.dimensions || undefined,
            productDimensions: form.productDimensions || undefined,
            weight: form.weight || undefined,
            descriptionRaw: form.descriptionRaw || undefined,
            photoPrompt: form.photoPrompt || undefined,
            tags: form.tags || undefined,
            location: form.location || undefined,
            packageNo: form.packageNo || undefined,
            attributes: cleanAttrs,
            productId: form.productId.trim() || undefined,
            ean: form.ean.trim() || undefined,
            productData: pd,
            variants: vs,
          },
        },
        form.name || `Produkt z ${new Date().toLocaleTimeString("pl-PL")}`,
      );
      rememberPlace(form.location, form.packageNo);
      // Telefon od razu gotowy na kolejny produkt – wysyłka idzie w tle
      setSuccess(true);
      resetForm();
      setTimeout(() => setSuccess(false), 900);
    } catch (error) {
      console.error(error);
      alert("Nie udało się przygotować produktu: " + (error as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const set = (k: keyof typeof emptyForm) => (e: { target: { value: string } }) => setForm((p) => ({ ...p, [k]: e.target.value }));

  if (!shipmentId || (shipments && !shipment)) {
    return (
      <div className="min-h-screen bg-stone-50">
        <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4 flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="mp-back p-1"><X className="w-5 h-5" /></button>
          <h1 className="text-lg font-semibold">Dodaj produkt</h1>
        </header>
        <main className="max-w-lg mx-auto p-4 space-y-3">
          <p className="text-sm text-stone-600">
            Z której dostawy jest produkt? Dostawa to paczka od dostawcy (podmiot OFI albo INCO) – produkty trafiają do jej folderu na Dysku.
          </p>
          {activeShipments.map((s: any) => (
            <Button key={s.id} variant="outline" className="w-full h-14 justify-between" onClick={() => navigate(`/rejestracja/${s.id}`)}>
              <span>{s.name}</span>
              <span className="text-xs text-stone-500">{s.entity} · {s.products?.length || 0} szt.</span>
            </Button>
          ))}
          {shipments && !activeShipments.length && <p className="text-sm text-stone-500">Brak aktywnych dostaw.</p>}
          <Button variant={activeShipments.length ? "ghost" : "default"} className="w-full" onClick={() => navigate("/dostawy")}>+ Załóż nową dostawę</Button>
        </main>
      </div>
    );
  }

  if (success) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <Card className="w-full max-w-sm bg-white border-emerald-200">
          <CardContent className="p-8 text-center">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto mb-4" />
            <h2 className="text-xl font-semibold text-stone-900">Zapisano, wysyłam w tle</h2>
          </CardContent>
        </Card>
      </div>
    );
  }

  const tagsDict = dictByField(dicts, "tags");
  const hasContent = photos.length > 0 || !!audioBlob || !!form.name;

  return (
    <div className="min-h-screen bg-stone-50 pb-24">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="mp-back p-1">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">Dodaj produkt</h1>
          <p className="text-xs text-stone-400">{shipment?.name} · {shipment?.entity}</p>
        </div>
        <OutboxBadge />
      </header>

      <main className="max-w-lg lg:max-w-4xl mx-auto p-4 space-y-6">
        {/* Zdjęcia */}
        <section>
          <Label className="text-sm font-medium text-stone-700 mb-3 block">
            Zdjęcia produktu ({photos.length}/{MAX_PHOTOS})
          </Label>
          {/* Aparat: jedno zdjęcie naraz (Android nie łączy aparatu z wieloma plikami). Galeria: kilka naraz. */}
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" onChange={handlePhotoSelect} className="hidden" />
          <input ref={galleryRef} type="file" accept="image/*" multiple onChange={handlePhotoSelect} className="hidden" />

          <div className="grid grid-cols-3 lg:grid-cols-6 gap-2">
            {photos.map((p, i) => (
              <div key={i} className="relative aspect-square">
                <img src={photoSrc(p)} alt={`Zdjęcie ${i + 1}`} className="w-full h-full object-cover rounded-lg" />
                <button
                  onClick={() => removePhoto(i)}
                  className="absolute -top-1 -right-1 w-6 h-6 bg-red-500 text-white rounded-full text-sm flex items-center justify-center"
                >
                  ×
                </button>
              </div>
            ))}
            {Array.from({ length: loadingPhotos }).map((_, i) => (
              <div key={`l${i}`} className="aspect-square rounded-lg bg-stone-200 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-stone-500" />
              </div>
            ))}
          </div>
          {photos.length > 0 && (
            <div className="mt-2">
              <Input value={form.photoPrompt} onChange={set("photoPrompt")}
                placeholder="Wskazówka do zdjęcia (opcjonalnie), np. pokaż z bliska kolibra z koralików" />
              <p className="text-[11px] text-stone-400 mt-0.5">AI zrobi dodatkowe zbliżenie na tę cechę – wycięte z Twojego zdjęcia, bez przerysowania. Dłoń trzymającą produkt usuwa samo.</p>
            </div>
          )}
          {photos.length < MAX_PHOTOS && (
            <div className="grid grid-cols-2 gap-2 mt-2">
              <Button variant="outline" className="h-12" onClick={() => cameraRef.current?.click()}>
                <Camera className="w-5 h-5 mr-2" /> Aparat
              </Button>
              <Button variant="outline" className="h-12" onClick={() => galleryRef.current?.click()}>
                <Images className="w-5 h-5 mr-2" /> Z galerii
              </Button>
            </div>
          )}
        </section>

        {pd.type === "variable" && variants.length > 0 && (
          <VariantPhotos variants={variants} setVariants={setVariants} photos={photos.map((p, i) => ({ key: `#${i}`, src: photoSrc(p) }))} />
        )}

        {/* Głosówka */}
        <section>
          <Label className="text-sm font-medium text-stone-700 mb-3 block">Opis głosowy</Label>
          {!audioUrl ? (
            <Button variant={isRecording ? "destructive" : "outline"} className="w-full h-14" onClick={isRecording ? stopRecording : startRecording}>
              {isRecording ? (
                <><MicOff className="w-5 h-5 mr-2" /> Zatrzymaj nagrywanie</>
              ) : (
                <><Mic className="w-5 h-5 mr-2" /> Nagraj opis produktu</>
              )}
            </Button>
          ) : (
            <Card className="bg-stone-100 border-stone-200">
              <CardContent className="p-3 flex items-center gap-3">
                <audio src={audioUrl} controls className="flex-1 h-10" />
                <Button variant="ghost" size="icon" onClick={() => { setAudioBlob(null); setAudioUrl(null); }}>
                  <X className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          )}
          <p className="text-xs text-stone-500 mt-2">
            Powiedz: nazwa, kategoria, pochodzenie, plemię, materiał, kolor, wymiary, koszt zakupu, cena, cechy
          </p>
        </section>

        {/* Dane ręczne */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-stone-700">Dane ręczne</span>
            <span className="text-xs text-stone-400">(opcjonalne, mają pierwszeństwo przed głosówką)</span>
          </div>

          <div className="space-y-3">
            <div>
              <Label htmlFor="name" className="text-xs text-stone-500">Nazwa produktu</Label>
              <Input id="name" value={form.name} onChange={set("name")} placeholder="np. Naszyjnik z kamieni" className="mt-1" />
            </div>

            <CategoryPicker paths={categories} value={form.category} onChange={(v) => setForm((p) => ({ ...p, category: v }))} />

          </div>

          {/* Dane wewnętrzne; miejsce zostaje na kolejne produkty, dopóki go nie zmienisz */}
          <InternalData cost={form.purchaseCost} setCost={(v) => setForm((p) => ({ ...p, purchaseCost: v }))}
            price={form.suggestedPrice} setPrice={(v) => setForm((p) => ({ ...p, suggestedPrice: v }))}
            productDimensions={form.productDimensions} setProductDimensions={(v) => setForm((p) => ({ ...p, productDimensions: v }))}
            dicts={dicts} category={form.category} attrs={attrs} setAttrs={setAttrs} settings={settings}>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs text-stone-500">Lokalizacja (Elsterska/Weteranów)</Label>
              <div className="mt-1 flex gap-1">
                {(dictByField(dicts, "location")?.values?.length ? dictByField(dicts, "location")!.values : ["WETERANÓW", "ELSTERSKA"]).map((v) => (
                  <button key={v} type="button" onClick={() => setForm((p) => ({ ...p, location: p.location === v ? "" : v }))}
                    className={`flex-1 h-9 rounded border text-[11px] font-medium ${form.location === v ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-300 text-stone-700"}`}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-xs text-stone-500">Nr opakowania</Label>
              <PackageNoPicker className="mt-1" value={form.packageNo} settings={settings} onChange={(v) => setForm((p) => ({ ...p, packageNo: v }))} />
            </div>
            <p className="col-span-2 -mt-2 text-[11px] text-stone-500">Lokalizacja i opakowanie zostają dla kolejnych produktów, dopóki ich nie zmienisz.</p>
          </div>
          </InternalData>
          <ProductDataPanel
            fields={{ suggestedPrice: form.suggestedPrice, purchaseCost: form.purchaseCost, quantity: form.quantity, weight: form.weight, dimensions: form.dimensions }}
            setField={(k: keyof BasicFields, v: string) => setForm((p) => ({ ...p, [k]: v }))}
            pd={pd} setPd={setPd} attrs={attrs} setAttrs={setAttrs} variants={variants} setVariants={setVariants}
            dicts={dicts} category={form.category} settings={settings}
            codes={{ symbol: form.productId, ean: form.ean, setSymbol: (v) => setForm((p) => ({ ...p, productId: v })),
              setEan: (v) => setForm((p) => ({ ...p, ean: v })), onError: setCodesError }} />
          <button type="button" onClick={() => setMore(!more)} className="w-full flex items-center justify-between text-sm font-medium text-stone-700 border border-stone-200 rounded-lg px-3 py-2 bg-white">
            Więcej danych (znaczniki, cechy)
            {more ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {more && (
            <div className="space-y-3">
              <div>
                <Label className="text-xs text-stone-500">Znaczniki (tagi)</Label>
                <Input className="mt-1" list="dl-tags-reg" value={form.tags} onChange={set("tags")} placeholder="po przecinku" />
                <DictList id="dl-tags-reg" values={tagsDict?.values} />
              </div>
              <div>
                <Label className="text-xs text-stone-500">Cechy / notatki</Label>
                <Textarea className="mt-1" rows={3} value={form.descriptionRaw} onChange={set("descriptionRaw")} placeholder="Co warto wiedzieć o produkcie" />
              </div>
            </div>
          )}
        </section>

        <Button
          className="w-full h-14 bg-stone-900 hover:bg-stone-800 text-white text-base"
          onClick={handleSubmit}
          disabled={isSubmitting || loadingPhotos > 0 || !hasContent || codesError}
        >
          {isSubmitting ? (
            <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Przetwarzanie...</>
          ) : (
            <><Send className="w-5 h-5 mr-2" /> Zarejestruj produkt</>
          )}
        </Button>
        {hasContent && (
          <button type="button" className="w-full text-xs text-stone-500 underline" onClick={() => confirm("Wyczyścić formularz?") && resetForm()}>
            Wyczyść formularz
          </button>
        )}
      </main>
    </div>
  );
}
