import { useParams } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, FileText, Globe, Share2, Pencil, ImagePlus, Loader2, Trash2, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { useRef, useState } from "react";
import { driveLink, driveThumb } from "@/lib/api";
import { resizeImage } from "@/lib/image";
import { productAttributes } from "@/lib/dictionaries";
import ProductEditDialog from "@/components/ProductEditDialog";
import SymbolPicker from "@/components/SymbolPicker";
import { eanSvg } from "@/lib/ean";
import { PHOTO_STYLES } from "@/lib/photoroom";
import { isVariableParent } from "@/lib/productData";
import VariantsGallery from "@/components/VariantsGallery";

const statusLabels: Record<string, string> = {
  zarejestrowany: "Zarejestrowany",
  w_trakcie_obrobki: "W trakcie obróbki",
  do_uzupelnienia: "Do uzupełnienia",
  gotowy: "Gotowy",
  opublikowany: "Opublikowany",
  sprzedany: "Sprzedany",
  zarchiwizowany: "Zarchiwizowany",
};

export default function ProductView() {
  const { id } = useParams<{ id: string }>();
  const { data: product, refetch } = trpc.products.get.useQuery({ id: parseInt(id || "0") });
  const processMutation = trpc.products.processAI.useMutation();
  const setStatusMutation = trpc.products.setStatus.useMutation();
  const gtinMutation = trpc.codes.assignGtin.useMutation();
  const printMutation = trpc.products.printLabel.useMutation();
  const cancelPrint = trpc.products.cancelPrint.useMutation();
  const [printQty, setPrintQty] = useState("");
  const [editing, setEditing] = useState(false);
  const { data: settings } = trpc.settings.get.useQuery();
  const addPhotos = trpc.products.addPhotos.useMutation();
  const packshot = trpc.products.packshot.useMutation();
  const detail = trpc.products.detail.useMutation();
  const askDetail = (fid: string) => {
    const focus = prompt("Na czym ma się skupić zbliżenie? (np. koliber z koralików)", product?.photoPrompt || "");
    if (!focus) return;
    detail.mutateAsync({ id: product.id, photoId: fid, focus }).then(() => refetch()).catch((e: Error) => alert(e.message));
  };
  const makePackshot = (fid: string) =>
    packshot.mutateAsync({ id: product.id, photoId: fid, style: photoStyle || undefined })
      .then((r: { warning?: string }) => { refetch(); if (r?.warning) alert("Uwaga: " + r.warning); })
      .catch((e: Error) => alert(e.message));
  const [photoStyle, setPhotoStyle] = useState("");
  const photoInput = useRef<HTMLInputElement>(null);
  const photoEdit = trpc.products.photos.useMutation();
  const clearAiError = trpc.products.update.useMutation();
  const [symbolOpen, setSymbolOpen] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  const [activeTab, setActiveTab] = useState<"shop" | "fb" | "ig">("shop");
  const varParent = isVariableParent(product);

  if (!product) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <p className="text-stone-500">Ładowanie...</p>
      </div>
    );
  }

  const missing = (product.reviewFields as string[] | null) || [];
  const attrs = productAttributes(product, settings?.dictionaries);

  const editPhoto = (fileId: string, action: "delete" | "main" | "left" | "right") => {
    if (action === "delete" && !confirm("Usunąć to zdjęcie? Plik trafi do kosza na Dysku (można go przywrócić przez 30 dni).")) return;
    photoEdit.mutateAsync({ id: product.id, fileId, action }).then(() => refetch()).catch((e: Error) => alert(e.message));
  };
  const rawList: string[] = product.rawPhotos || [];

  const onPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setPhotoBusy(true);
    try {
      const photos: Awaited<ReturnType<typeof resizeImage>>[] = [];
      for (const f of files) photos.push(await resizeImage(f));
      await addPhotos.mutateAsync({ id: product.id, photos });
      await refetch();
    } catch (err) {
      alert("Nie udało się dodać zdjęć: " + (err as Error).message);
    } finally {
      setPhotoBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4">
        <div className="max-w-4xl lg:max-w-none mx-auto flex items-center gap-3">
          <button onClick={() => history.back()} className="mp-back p-1">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-semibold truncate">{product.name || "Bez nazwy"}</h1>
            <p className="text-xs text-stone-400 font-mono">Symbol {product.productId} · {product.entity}
              {product.exportedAt ? ` · CSV do WP ${String(product.exportedAt).slice(0, 10)}` : ""}{product.woo ? " · w sklepie WP" : ""}{product.ofi ? " · Subiekt OFI" : ""}{product.inco ? " · Subiekt INCO" : ""}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
            <Pencil className="w-4 h-4 mr-1" /> Edytuj
          </Button>
        </div>
      </header>

      <main className="max-w-4xl lg:max-w-none mx-auto p-4 space-y-4 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-5 lg:items-start">
        {/* Komputer: prawa kolumna jak w edytorze produktu WooCommerce (status, zdjęcia, kody); telefon: na górze */}
        <aside className="space-y-4 lg:col-start-2 lg:row-start-1">
        {/* Status i akcje */}
        <Card className="bg-white border-stone-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-2">
                <Badge className={statusLabels[product.status] === "Gotowy" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}>
                  {statusLabels[product.status]}
                </Badge>
                {product.needsReview && (
                  <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                    Braki: {missing.length}
                  </Badge>
                )}
              </div>
              <div className="flex gap-2">
                {product.status === "w_trakcie_obrobki" && (
                  <Button
                    size="sm"
                    onClick={() => processMutation.mutateAsync({ productId: product.id }).then(() => refetch())}
                    disabled={processMutation.isPending}
                  >
                    {processMutation.isPending ? "Przetwarzanie..." : "Uruchom AI"}
                  </Button>
                )}
                {product.status === "gotowy" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setStatusMutation.mutateAsync({ id: product.id, status: "opublikowany" }).then(() => refetch())}
                  >
                    Oznacz jako opublikowany
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {product.aiError && (
          <div className="text-xs bg-amber-50 text-amber-800 border border-amber-200 rounded-lg p-3 flex items-start gap-2">
            <p className="flex-1">AI (przy dodaniu produktu): {product.aiError}</p>
            <button type="button" className="underline shrink-0" disabled={clearAiError.isPending}
              onClick={() => clearAiError.mutateAsync({ id: product.id, clearAiError: true }).then(() => refetch())}>Ukryj</button>
          </div>
        )}

        {/* Zdjęcia */}
        {product.photoPrompt && <p className="text-xs text-stone-500">Wskazówka do zdjęcia: <i>{product.photoPrompt}</i></p>}
        <div className="flex items-center gap-2 text-xs text-stone-500">
          <span>Styl packshotu:</span>
          <select value={photoStyle} onChange={(e) => setPhotoStyle(e.target.value)} className="border rounded px-1 py-0.5 bg-white text-stone-700">
            {PHOTO_STYLES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="flex gap-2 overflow-x-auto lg:flex-wrap lg:overflow-visible">
          {[product.packshotId, ...(product.detailPhotos || []), ...(product.rawPhotos || [])].filter(Boolean).map((fid: string) => (
            <div key={fid} className={`shrink-0 relative ${photoEdit.isPending && photoEdit.variables?.fileId === fid ? "opacity-40" : ""}`}>
              <div className="absolute top-1 right-1 flex gap-0.5 z-10">
                {fid !== product.packshotId && rawList.indexOf(fid) > 0 && (
                  <>
                    <button title="Ustaw jako główne" onClick={() => editPhoto(fid, "main")} className="bg-white/90 rounded p-0.5 shadow"><Star className="w-3.5 h-3.5" /></button>
                    <button title="W lewo" onClick={() => editPhoto(fid, "left")} className="bg-white/90 rounded p-0.5 shadow"><ChevronLeft className="w-3.5 h-3.5" /></button>
                  </>
                )}
                {fid !== product.packshotId && rawList.indexOf(fid) >= 0 && rawList.indexOf(fid) < rawList.length - 1 && (
                  <button title="W prawo" onClick={() => editPhoto(fid, "right")} className="bg-white/90 rounded p-0.5 shadow"><ChevronRight className="w-3.5 h-3.5" /></button>
                )}
                <button title="Usuń zdjęcie" onClick={() => editPhoto(fid, "delete")} className="bg-white/90 text-red-600 rounded p-0.5 shadow"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
              {fid === rawList[0] && <span className="absolute top-1 left-1 text-[10px] bg-stone-800 text-white rounded px-1">główne</span>}
              <a href={driveLink(fid)} target="_blank" rel="noreferrer" className="block relative">
                <img src={driveThumb(fid, 400)} alt="" loading="lazy" decoding="async" className="w-32 h-32 object-cover rounded-lg bg-stone-200" />
                {fid === product.packshotId && <span className="absolute bottom-1 left-1 text-[10px] bg-emerald-600 text-white rounded px-1">packshot</span>}
                {(product.detailPhotos || []).includes(fid) && <span className="absolute bottom-1 left-1 text-[10px] bg-amber-600 text-white rounded px-1">zbliżenie</span>}
              </a>
              {fid === product.packshotId || (product.detailPhotos || []).includes(fid) ? null : (
                <div className="mt-1 w-32 flex flex-col gap-1">
                  <button disabled={packshot.isPending} title="Zrób packshot z tego zdjęcia (Photoroom)"
                    onClick={() => makePackshot(fid)}
                    className="text-xs border border-stone-300 bg-white hover:bg-stone-100 rounded-md px-2 py-1.5">
                    {packshot.isPending && packshot.variables?.photoId === fid ? "robię…" : "✨ packshot"}
                  </button>
                  <button disabled={detail.isPending} title="Zbliżenie na cechę: kadr z oryginalnego zdjęcia, nic nie jest generowane"
                    onClick={() => askDetail(fid)}
                    className="text-xs border border-stone-300 bg-white hover:bg-stone-100 rounded-md px-2 py-1.5">
                    {detail.isPending && detail.variables?.photoId === fid ? "robię…" : "🔍 zbliżenie"}
                  </button>
                </div>
              )}
            </div>
          ))}
          {(product.imageUrls || []).map((u: string) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="shrink-0">
              <img src={u} alt="" loading="lazy" decoding="async" className="w-32 h-32 object-cover rounded-lg bg-stone-200" />
            </a>
          ))}
          <input ref={photoInput} type="file" accept="image/*" multiple className="hidden" onChange={onPhotos} />
          <button onClick={() => photoInput.current?.click()} disabled={photoBusy}
            className="shrink-0 w-32 h-32 rounded-lg border-2 border-dashed border-stone-300 flex flex-col items-center justify-center gap-1 text-stone-500 text-xs">
            {photoBusy ? <Loader2 className="w-6 h-6 animate-spin" /> : <ImagePlus className="w-6 h-6" />}
            {photoBusy ? "Wysyłam..." : "Dodaj zdjęcia"}
          </button>
        </div>

        {/* Kody */}
        <Card className="bg-white border-stone-200">
          <CardContent className="p-4 flex flex-wrap items-center gap-6 text-sm">
            {!varParent && <div>
              <span className="text-stone-500">Symbol (SKU)</span>
              <p className="font-mono text-lg font-semibold flex items-center gap-2">{product.productId}
                <button onClick={() => setSymbolOpen(true)} className="text-xs font-sans font-normal underline text-stone-500">zmień</button>
              </p>
              <SymbolPicker product={product} open={symbolOpen} onClose={() => setSymbolOpen(false)} onSaved={() => refetch()} />
            </div>}
            {varParent && (
              <p className="text-sm text-sky-900 bg-sky-50 rounded-md px-3 py-2 flex-1 min-w-[220px]">
                Produkt z wariantami ({product.variants.length}) – bez SKU i EAN, jak w WordPressie (znacznik w aplikacji: {product.productId}).
                SKU, EAN, GS1 i etykiety mają poszczególne warianty – lista niżej.
              </p>
            )}
            {!varParent && <>
            <div>
              <span className="text-stone-500">EAN wewnętrzny (etykieta)</span>
              <div dangerouslySetInnerHTML={{ __html: eanSvg(product.ean) }} />
            </div>
            <div>
              <span className="text-stone-500">GS1</span>
              {product.gtin ? (
                <div dangerouslySetInnerHTML={{ __html: eanSvg(product.gtin) }} />
              ) : (
                <div className="mt-1">
                  <Button size="sm" variant="outline" disabled={gtinMutation.isPending}
                    onClick={() => gtinMutation.mutateAsync({ id: product.id }).then(() => refetch())}>
                    {gtinMutation.isPending ? "Nadaję..." : "Nadaj kod GS1"}
                  </Button>
                  {gtinMutation.error && <p className="text-xs text-red-600 mt-1">{String(gtinMutation.error.message)}</p>}
                </div>
              )}
            </div>
            <div className="flex items-end gap-2">
              <div>
                <span className="text-stone-500 text-xs">Sztuk</span>
                <input className="block w-14 h-8 border border-stone-200 rounded px-2" inputMode="numeric"
                  value={printQty} placeholder={String(product.quantity || 1)} onChange={(e) => setPrintQty(e.target.value.replace(/\D/g, ""))} />
              </div>
              <Button size="sm" disabled={printMutation.isPending}
                onClick={() => printMutation.mutate({ id: product.id, qty: printQty || product.quantity || 1, useGtin: !!product.gtin })}>
                {printMutation.isPending ? "Zlecam..." : "Drukuj etykietę"}
              </Button>
              {printMutation.data && <span className="text-xs text-emerald-700">W kolejce generatora ({printMutation.data.qty} szt.)</span>}
              {printMutation.error && <span className="text-xs text-red-600">{String(printMutation.error.message)}</span>}
              {product.printedAt && (
                <button className="text-xs underline text-stone-500" disabled={cancelPrint.isPending}
                  onClick={() => confirm("Anulować oczekujące zlecenia druku tego produktu? Generator ich nie pokaże.") &&
                    cancelPrint.mutateAsync({ id: product.id }).then((r: any) => alert(r.cancelled ? `Anulowano zleceń: ${r.cancelled}` : "Brak oczekujących zleceń – wszystko wydrukowane albo już anulowane.")).catch((e: Error) => alert(e.message))}>
                  {cancelPrint.isPending ? "anuluję…" : "anuluj zlecenie druku"}
                </button>
              )}
            </div>
            </>}
            {product.driveFolderId && (
              <a className="underline text-stone-600" href={driveLink(product.driveFolderId, true)} target="_blank" rel="noreferrer">Folder na Dysku</a>
            )}
          </CardContent>
        </Card>

        </aside>

        <div className="space-y-4 lg:col-start-1 lg:row-start-1">
        {varParent && <VariantsGallery product={product} />}
        {/* Dane podstawowe */}
        <Card className="bg-white border-stone-200">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Dane produktu
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <div>
                <span className="text-stone-500">Kategoria</span>
                <p className="font-medium">{product.category || "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Pochodzenie</span>
                <p className="font-medium">{product.origin || "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Wymiary produktu</span>
                <p className="font-medium">{product.productDimensions || "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Wymiary do wysyłki</span>
                <p className="font-medium">{product.dimensions || "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Materiał</span>
                <p className="font-medium">{product.material || "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Koszt zakupu</span>
                <p className="font-medium">{product.purchaseCost ? `${product.purchaseCost} zł` : "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Cena sprzedaży</span>
                <p className="font-medium">{product.suggestedPrice ? `${product.suggestedPrice} zł` : "—"}</p>
              </div>
              <div>
                <span className="text-stone-500">Marża</span>
                <p className="font-medium text-emerald-600">
                  {product.marginPercent ? `+${product.marginPercent}%` : "—"}
                </p>
              </div>
              <div>
                <span className="text-stone-500">Ilość</span>
                <p className="font-medium">{product.quantity || 1}</p>
              </div>
              <div>
                <span className="text-stone-500">Stan w sklepie (OFI)</span>
                <p className="font-medium">
                  {product.woo ? (product.woo.q ?? (product.woo.s === "instock" ? "dostępny" : "brak")) : "—"}
                  {product.woo && product.woo.st !== "publish" && <span className="text-xs text-stone-500"> ({product.woo.st === "private" ? "prywatny" : product.woo.st})</span>}
                </p>
                {product.inco && <p className="text-xs text-stone-600">INCO (Magazyn): <b>{product.inco.q ?? "—"}</b>{product.inco.r ? `, rezerwacja ${product.inco.r}` : ""}{product.inco.l ? ` · ${product.inco.l}` : ""}</p>}
                {product.woo?.v?.length > 0 && (
                  <ul className="text-xs text-stone-600 mt-1">
                    {product.woo.v.map((v: any, i: number) => <li key={i}>{v.a || "wariant"}: <b>{v.q ?? (v.s === "instock" ? "jest" : "brak")}</b></li>)}
                  </ul>
                )}
              </div>
            </div>
            {product.descriptionRaw && (
              <div className="pt-3 border-t border-stone-100">
                <span className="text-stone-500">Cechy / opis surowy</span>
                <p className="mt-1 text-stone-700">{product.descriptionRaw}</p>
              </div>
            )}
            {Object.keys(attrs).length > 0 && (
              <div className="pt-3 border-t border-stone-100">
                <span className="text-stone-500">Atrybuty sklepu</span>
                <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-1">
                  {Object.entries(attrs).map(([k, v]) => (
                    <p key={k}><span className="text-stone-500">{k}:</span> <span className="font-medium">{v}</span></p>
                  ))}
                </div>
              </div>
            )}
            {product.tags && (
              <p className="pt-3 border-t border-stone-100"><span className="text-stone-500">Znaczniki:</span> {product.tags}</p>
            )}
            {product.usp && (
              <div className="pt-3 border-t border-stone-100">
                <span className="text-stone-500">Wyróżniki (USP)</span>
                <p className="mt-1 text-stone-700">{product.usp}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Opisy per platforma */}
        <Card className="bg-white border-stone-200">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Share2 className="w-4 h-4" />
              Opisy marketingowe
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2 mb-4 border-b border-stone-200">
              {[
                { id: "shop" as const, label: "Sklep / WWW", icon: Globe },
                { id: "fb" as const, label: "Facebook", icon: Share2 },
                { id: "ig" as const, label: "Instagram", icon: Share2 },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                    activeTab === tab.id
                      ? "border-stone-900 text-stone-900"
                      : "border-transparent text-stone-500 hover:text-stone-700"
                  }`}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="bg-stone-50 rounded-lg p-4 min-h-[120px]">
              {activeTab === "shop" && (
                product.descriptionShop ? (
                  <div className="text-sm text-stone-700 space-y-2 [&_ul]:list-disc [&_ul]:pl-5"
                    dangerouslySetInnerHTML={{ __html: /<(p|ul|h\d)\b/i.test(product.descriptionShop) ? product.descriptionShop.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/ on\w+="[^"]*"/gi, "") : product.descriptionShop.replace(/[<>&]/g, "").replace(/\n/g, "<br>") }} />
                ) : (
                  <p className="text-sm text-stone-500">Brak – kliknij „Edytuj” i „Napisz opisy AI do WordPress”.</p>
                )
              )}
              {activeTab === "shop" && product.descriptionShort && (
                <p className="text-xs text-stone-500 mt-3 border-t border-stone-200 pt-2">Krótki opis: {product.descriptionShort}</p>
              )}
              {activeTab === "fb" && (
                <p className="text-sm text-stone-700 whitespace-pre-wrap">
                  {product.descriptionFb || "Opis zostanie wygenerowany po uzupełnieniu danych."}
                </p>
              )}
              {activeTab === "ig" && (
                <p className="text-sm text-stone-700 whitespace-pre-wrap">
                  {product.descriptionIg || "Opis zostanie wygenerowany po uzupełnieniu danych."}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Transkrypcja */}
        {product.transcription && (
          <Card className="bg-white border-stone-200">
            <CardHeader>
              <CardTitle className="text-base">Transkrypcja głosówki</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-stone-600 italic">"{product.transcription}"</p>
            </CardContent>
          </Card>
        )}
        </div>
      </main>
      {editing && <ProductEditDialog product={product} onClose={() => setEditing(false)} onSaved={() => refetch()} />}
    </div>
  );
}
