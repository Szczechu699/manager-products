import { useEffect, useState } from "react";
import { Save, Mic, MicOff, Sparkles, Loader2, X, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PackageNoPicker from "@/components/PackageNoPicker";
import CategoryPicker from "@/components/CategoryPicker";
import PhotosAndSymbol from "@/components/PhotosAndSymbol";
import VariantPhotos from "@/components/VariantPhotos";
import InternalData from "@/components/InternalData";
import ProductDataPanel, { type BasicFields } from "@/components/ProductDataPanel";
import type { Variant } from "@/lib/export";
import { productType, type ProductData } from "@/lib/productData";
import { trpc } from "@/providers/trpc";
import { api, driveThumb } from "@/lib/api";
import { blobToBase64 } from "@/lib/image";
import { useRecorder } from "@/lib/useRecorder";
import { usePhotoNames } from "@/lib/photoNames";
import CopyFromProduct from "@/components/CopyFromProduct";
import { dictByField, productAttributes, type Dict } from "@/lib/dictionaries";

/* eslint-disable @typescript-eslint/no-explicit-any */
const empty = {
  name: "", category: "", origin: "", material: "", dimensions: "", productDimensions: "", weight: "",
  purchaseCost: "", suggestedPrice: "", quantity: "1", descriptionRaw: "", usp: "", tags: "", location: "", packageNo: "", photoPrompt: "", entity: "",
  descriptionShort: "", descriptionShop: "", descriptionFb: "", descriptionIg: "",
};
type Form = typeof empty;
const AI_FIELDS: (keyof Form)[] = ["name", "category", "origin", "material", "productDimensions", "dimensions", "weight", "purchaseCost", "suggestedPrice", "quantity", "descriptionRaw", "usp"];

/** Lista podpowiedzi ze słownika (Ustawienia → Słowniki). Można wpisać też inną wartość. */
export function DictList({ id, values }: { id: string; values?: string[] }) {
  return (
    <datalist id={id}>
      {(values || []).map((v) => <option key={v} value={v} />)}
    </datalist>
  );
}

export default function ProductEditDialog({ product, onClose, onSaved, title = "Edytuj produkt" }: {
  product: any | null; onClose: () => void; onSaved?: () => void; title?: string;
}) {
  const [f, setF] = useState<Form>(empty);
  const [attrs, setAttrs] = useState<Record<string, string>>({});
  const [variants, setVariants] = useState<Variant[]>([]);
  const [pd, setPd] = useState<ProductData>({});
  const [symbol, setSymbol] = useState("");
  const [ean, setEan] = useState("");
  const [codesError, setCodesError] = useState(false);
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [dictation, setDictation] = useState("");
  const [aiBusy, setAiBusy] = useState<"" | "extract" | "desc">("");
  const [aiMsg, setAiMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [social, setSocial] = useState(false);
  const rec = useRecorder();
  const { data: settings } = trpc.settings.get.useQuery();
  const { data: full } = trpc.products.get.useQuery({ id: product?.id }, { enabled: !!product?.id });
  const photoNames = usePhotoNames(product?.id);
  const photoIds: string[] = full ? [full.packshotId, ...(full.detailPhotos || []), ...(full.rawPhotos || [])].filter(Boolean) : [];
  const update = trpc.products.update.useMutation();
  const dicts: Dict[] = settings?.dictionaries || [];
  const tagsDict = dictByField(dicts, "tags");

  useEffect(() => {
    if (!product) return;
    const o: any = { ...empty };
    Object.keys(empty).forEach((k) => { if (product[k] !== undefined && product[k] !== null) o[k] = String(product[k]); });
    setF(o);
    setAttrs(productAttributes(product, dicts));
    setVariants(Array.isArray(product.variants) ? product.variants : []);
    setPd({ ...(product.productData || {}), type: productType(product) });
    setSymbol(String(product.productId || ""));
    setEan(String(product.ean || ""));
    setCodesError(false);
    setChanged(new Set());
    setAiMsg(null);
    setDictation("");
    rec.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product, settings]);

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));
  const hl = (k: string) => (changed.has(k) ? "ring-2 ring-emerald-400" : "");

  /** Głosówka / dyktowany tekst → AI → pola formularza (do przejrzenia przed zapisem). */
  const extract = async () => {
    setAiBusy("extract");
    setAiMsg(null);
    try {
      const voiceNote = rec.blob ? { contentBase64: await blobToBase64(rec.blob), contentType: rec.mime.split(";")[0] } : undefined;
      const r: any = await api("ai.extract", { id: product.id, text: dictation, voiceNote, category: f.category });
      const d = r.data || {};
      const nf: any = { ...f };
      const ch = new Set<string>();
      AI_FIELDS.forEach((k) => {
        const v = d[k];
        if (v === undefined || v === null || v === "") return;
        // Opis ręczny dopisujemy, resztę zastępujemy
        nf[k] = k === "descriptionRaw" && f.descriptionRaw ? `${f.descriptionRaw}\n${v}` : String(v);
        ch.add(k);
      });
      const na = { ...attrs };
      Object.entries(d.attributes || {}).forEach(([k, v]: [string, any]) => {
        const val = Array.isArray(v) ? v.join(", ") : String(v ?? "").trim();
        if (val) { na[k] = val; ch.add("attr:" + k); }
      });
      setF(nf);
      setAttrs(na);
      setChanged(ch);
      rec.clear();
      setDictation("");
      setAiMsg({ ok: true, text: ch.size ? `Uzupełniono ${ch.size} pól (zielona ramka). Sprawdź i zapisz.` + (r.transcription ? ` Transkrypcja: „${r.transcription}”` : "") : "AI nie znalazło nowych danych." });
    } catch (e) {
      setAiMsg({ ok: false, text: (e as Error).message });
    } finally {
      setAiBusy("");
    }
  };

  const describe = async () => {
    setAiBusy("desc");
    setAiMsg(null);
    try {
      const r: any = await api("products.generateDescriptions", { id: product.id, preview: true, draft: { ...f, attributes: attrs, productData: pd } });
      setF((p) => ({ ...p, descriptionShop: r.descriptionShop, descriptionShort: r.descriptionShort, descriptionFb: r.descriptionFb, descriptionIg: r.descriptionIg }));
      const c = r.customs || {};
      const celne = Object.fromEntries(Object.entries({ hsCode: c.hsCode, customsCountry: c.customsCountry, customsDescription: c.customsDescription }).filter(([, v]) => v));
      if (Object.keys(celne).length) setPd((p) => ({ ...p, ...celne }));
      setChanged(new Set(["descriptionShop", "descriptionShort", "descriptionFb", "descriptionIg", ...Object.keys(celne)]));
      setAiMsg({ ok: true, text: "Opisy gotowe" + (Object.keys(celne).length ? " i dane celne (Dane produktu → Wysyłka)" : "") + " – popraw, jeśli trzeba, i zapisz." });
    } catch (e) {
      setAiMsg({ ok: false, text: (e as Error).message });
    } finally {
      setAiBusy("");
    }
  };

  const save = async () => {
    const vs = pd.type === "variable" ? variants.filter((v) => Object.values(v.values || {}).some((x) => String(x).trim())) : [];
    const vTotal = vs.reduce((a, v) => a + (Number(v.qty) || 0), 0);
    // Ręczna zmiana Symbolu (sprawdzana w skrypcie); EAN wewnętrzny przelicza się sam, jeśli nie wpisano innego
    const symChanged = (pd.type !== "variable" || pd.codes === "parent") && symbol.trim() && symbol.trim() !== String(product.productId);
    if (symChanged) {
      try { await api("products.changeSymbol", { id: product.id, symbol: symbol.trim() }); }
      catch (e) { setAiMsg({ ok: false, text: (e as Error).message }); return; }
    }
    const eanChanged = ean.trim() !== String(product.ean || "");
    await update.mutateAsync({
      ...(eanChanged ? { ean: ean.trim() } : {}),
      id: product.id, ...f, attributes: attrs, variants: vs, productData: pd,
      purchaseCost: f.purchaseCost, suggestedPrice: f.suggestedPrice, quantity: vs.length ? vTotal || 1 : parseInt(f.quantity) || 1,
    });
    onSaved?.();
    onClose();
  };

  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-none h-[100dvh] rounded-none p-3 sm:p-6 sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-lg lg:max-w-[min(96vw,1700px)] lg:max-h-[96vh] lg:p-8 overflow-y-auto content-start">
        <DialogHeader>
          <DialogTitle>{title}{product?.productId ? ` · ${product.productId}` : ""}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 mt-1 min-w-0">
          {/* Na górze zdjęcia produktu i wariantów */}
          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-6 lg:space-y-0 lg:items-start">
            {product?.id && <PhotosAndSymbol id={product.id} />}
            {pd.type === "variable" && product?.id && (
              <VariantPhotos variants={variants} setVariants={setVariants} productId={product.id}
                photos={photoIds.map((k) => ({ key: k, src: driveThumb(k, 200) }))} names={photoNames}
                parentPhotos={Array.isArray(pd.parentPhotos) ? pd.parentPhotos : []}
                setParentPhotos={(v) => setPd((p) => ({ ...p, parentPhotos: v }))} />
            )}
          </div>
          {/* Telefon: jedna kolumna (dane → Dane produktu → opisy); komputer: dane | opisy, pod spodem Dane produktu na całą szerokość */}
          <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-6 lg:items-start">
          <div className="space-y-3 lg:order-1">
          {/* Głos / tekst → pola */}
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-2">
            <p className="text-sm font-medium flex items-center gap-1"><Wand2 className="w-4 h-4" /> Uzupełnij z głosu albo tekstu</p>
            <p className="text-xs text-stone-500">Nagraj głosówkę albo podyktuj tekst (klawiatura telefonu, Wispr) – AI rozłoży go na pola i atrybuty poniżej.</p>
            <div className="flex gap-2">
              {!rec.url ? (
                <Button type="button" size="sm" variant={rec.recording ? "destructive" : "outline"} onClick={rec.recording ? rec.stop : rec.start}>
                  {rec.recording ? <><MicOff className="w-4 h-4 mr-1" /> Stop</> : <><Mic className="w-4 h-4 mr-1" /> Nagraj</>}
                </Button>
              ) : (
                <div className="flex items-center gap-1 flex-1">
                  <audio src={rec.url} controls className="h-8 flex-1" />
                  <Button type="button" size="icon" variant="ghost" onClick={rec.clear}><X className="w-4 h-4" /></Button>
                </div>
              )}
            </div>
            <Textarea rows={2} value={dictation} onChange={(e) => setDictation(e.target.value)}
              placeholder="np. kolczyki z piór z Meksyku, plemię Huichol, długość 7 cm, bigiel, kolor czerwony, cena 120" />
            <Button type="button" size="sm" className="w-full" disabled={aiBusy !== "" || rec.recording || (!rec.blob && !dictation.trim())} onClick={extract}>
              {aiBusy === "extract" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />} Rozłóż na pola
            </Button>
          </div>
          {aiMsg && <p className={`text-xs ${aiMsg.ok ? "text-emerald-700" : "text-red-600"}`}>{aiMsg.text}</p>}

          <div>
            <Label>Nazwa</Label>
            <Input className={`mt-1 ${hl("name")}`} value={f.name} onChange={set("name")} />
          </div>
          <CopyFromProduct excludeId={product?.id}
            onApply={(d) => {
              setF((p) => ({ ...p, ...d.fields, ...(d.attributes && d.from.origin ? { origin: String(d.from.origin) } : {}) }));
              if (d.attributes) setAttrs((a) => ({ ...a, ...d.attributes }));
              setChanged(new Set([...Object.keys(d.fields), ...(d.attributes ? Object.keys(d.attributes) : [])]));
            }} />
          <div className={`rounded-md ${hl("category")}`}>
            <CategoryPicker paths={settings?.categories || []} value={f.category} onChange={(v) => setF((p) => ({ ...p, category: v }))} />
          </div>
          <div>
            <Label>Znaczniki</Label>
            <Input className="mt-1" list="dl-tags" value={f.tags} onChange={set("tags")} placeholder="po przecinku" />
            <DictList id="dl-tags" values={tagsDict?.values} />
          </div>
          <InternalData cost={f.purchaseCost} setCost={(v) => setF((p) => ({ ...p, purchaseCost: v }))}
            price={f.suggestedPrice} setPrice={(v) => setF((p) => ({ ...p, suggestedPrice: v }))}
            productDimensions={f.productDimensions} setProductDimensions={(v) => setF((p) => ({ ...p, productDimensions: v }))}
            dicts={dicts} category={f.category} attrs={attrs} setAttrs={setAttrs} settings={settings} highlight={changed}>
            {pd.purchaseEur && <p className="text-xs text-stone-600">Koszt zakupu w walucie: <b>{pd.purchaseEur}</b></p>}
            <div>
              <Label className="text-xs text-stone-500">Uwagi wewnętrzne</Label>
              <Textarea className="mt-1 bg-white" rows={2} value={pd.notes || ""} onChange={(e) => setPd((p) => ({ ...p, notes: e.target.value }))}
                placeholder="np. uwagi z linku do uzupełnień" />
            </div>
            <div>
              <Label className="text-xs text-stone-500">Podmiot – gdzie produkt jest teraz</Label>
              <div className="flex gap-2 mt-1">
                {["INCO", "OFI"].map((e) => (
                  <button key={e} type="button" onClick={() => setF((p) => ({ ...p, entity: e }))}
                    className={`flex-1 h-9 rounded-md border text-sm ${f.entity === e ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-200"}`}>{e}</button>
                ))}
              </div>
              <p className="text-[11px] text-stone-500 mt-1">Eksport do WordPressa ustawia OFI samodzielnie; tu zmienisz ręcznie.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-stone-500">Lokalizacja</Label>
                <Input className="mt-1 bg-white" list="dl-loc" value={f.location} onChange={set("location")} />
                <DictList id="dl-loc" values={dictByField(dicts, "location")?.values} />
              </div>
              <div>
                <Label className="text-xs text-stone-500">Nr opakowania</Label>
                <PackageNoPicker className="mt-1" value={f.packageNo} settings={settings} onChange={(v) => setF((p) => ({ ...p, packageNo: v }))} />
              </div>
            </div>
          </InternalData>
          </div>

          <div className="lg:order-3 lg:col-span-2 min-w-0">
          <ProductDataPanel
            fields={{ suggestedPrice: f.suggestedPrice, purchaseCost: f.purchaseCost, quantity: f.quantity, weight: f.weight, dimensions: f.dimensions }}
            setField={(k: keyof BasicFields, v: string) => setF((p) => ({ ...p, [k]: v }))}
            pd={pd} setPd={setPd} attrs={attrs} setAttrs={setAttrs} variants={variants} setVariants={setVariants}
            dicts={dicts} category={f.category} settings={settings} highlight={changed}
            rowId={product?.id} symbol={product?.productId ? String(product.productId) : ""} ean={product?.gtin || product?.ean || ""}
            codes={{ symbol, ean, setSymbol, setEan, onError: setCodesError,
              original: { symbol: String(product?.productId || ""), ean: String(product?.ean || "") } }} />
          </div>

          {/* Opisy */}
          <div className="border-t border-stone-100 pt-3 space-y-3 lg:border-t-0 lg:pt-0 lg:order-2">
            <div>
              <Label>Opis ręczny (Twoje informacje o produkcie)</Label>
              <Textarea className={`mt-1 ${hl("descriptionRaw")}`} rows={3} value={f.descriptionRaw} onChange={set("descriptionRaw")}
                placeholder="Historia, kto zrobił, jak używać, na co uważać – z tego AI napisze opis do sklepu" />
            </div>
            <div>
              <Label>Wskazówka do zdjęcia</Label>
              <Input className="mt-1" value={f.photoPrompt} onChange={set("photoPrompt")} placeholder="np. pokaż z bliska kolibra z koralików – AI zrobi zbliżenie przy packshocie" />
            </div>
            <div>
              <Label>Wyróżniki (USP)</Label>
              <Textarea className={`mt-1 ${hl("usp")}`} rows={2} value={f.usp} onChange={set("usp")} />
            </div>
            <Button type="button" variant="outline" className="w-full" disabled={aiBusy !== ""} onClick={describe}>
              {aiBusy === "desc" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Sparkles className="w-4 h-4 mr-1" />}
              {f.descriptionShop ? "Napisz opisy AI od nowa" : "Napisz opisy AI do WordPress"}
            </Button>
            <div>
              <Label>Krótki opis (WooCommerce)</Label>
              <Textarea className={`mt-1 ${hl("descriptionShort")}`} rows={2} value={f.descriptionShort} onChange={set("descriptionShort")} />
            </div>
            <div>
              <Label>Opis do sklepu (WordPress, trafia do eksportu CSV)</Label>
              <Textarea className={`mt-1 font-mono text-xs lg:min-h-[300px] ${hl("descriptionShop")}`} rows={7} value={f.descriptionShop} onChange={set("descriptionShop")}
                placeholder="Pusty = w eksporcie pójdzie opis ręczny" />
            </div>
            <button type="button" className="text-xs underline text-stone-600" onClick={() => setSocial(!social)}>
              {social ? "Ukryj" : "Pokaż"} posty na Facebook i Instagram
            </button>
            {social && (
              <>
                <div>
                  <Label>Facebook</Label>
                  <Textarea className={`mt-1 ${hl("descriptionFb")}`} rows={3} value={f.descriptionFb} onChange={set("descriptionFb")} />
                </div>
                <div>
                  <Label>Instagram</Label>
                  <Textarea className={`mt-1 ${hl("descriptionIg")}`} rows={3} value={f.descriptionIg} onChange={set("descriptionIg")} />
                </div>
              </>
            )}
          </div>

          </div>


          {update.error && <p className="text-sm text-red-600">{String(update.error.message)}</p>}
          <div className="sticky bottom-0 bg-white pt-2">
            <Button className="w-full" onClick={save} disabled={update.isPending || aiBusy !== "" || codesError}>
              <Save className="w-4 h-4 mr-2" />
              {update.isPending ? "Zapisywanie..." : "Zapisz"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
