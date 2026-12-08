import { useState, useRef, useCallback } from "react";
import { useParams, useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Camera, Mic, MicOff, Send, Loader2, CheckCircle2, X } from "lucide-react";
import { DEFAULT_CATEGORIES } from "@contracts/index";
import { enqueue } from "@/lib/outbox";
import { blobToBase64, resizeImage } from "@/lib/image";
import OutboxBadge from "@/components/OutboxBadge";

interface PhotoPreview {
  file: File;
  preview: string;
}

export default function Register() {
  const { shipmentId } = useParams<{ shipmentId: string }>();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [photos, setPhotos] = useState<PhotoPreview[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const [manualData, setManualData] = useState({
    name: "",
    category: "",
    purchaseCost: "",
    suggestedPrice: "",
    quantity: "1",
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const { data: shipments } = trpc.shipments.list.useQuery();
  const { data: settings } = trpc.settings.get.useQuery();
  const categories: string[] = settings?.categories?.length ? settings.categories : [...DEFAULT_CATEGORIES];
  const activeShipments = (shipments || []).filter((s: any) => s.status === "active");
  const shipment = (shipments || []).find((s: any) => String(s.id) === String(shipmentId));
  const [mimeType, setMimeType] = useState("audio/mp4");

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const newPhotos = files.map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));
    setPhotos((prev) => [...prev, ...newPhotos].slice(0, 4));
  };

  const removePhoto = (index: number) => {
    setPhotos((prev) => {
      const removed = prev[index];
      URL.revokeObjectURL(removed.preview);
      return prev.filter((_, i) => i !== index);
    });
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

  const handleSubmit = async () => {
    if (!shipment) return;
    if (photos.length === 0 && !audioBlob) {
      alert("Dodaj zdjęcie albo nagraj opis");
      return;
    }
    setIsSubmitting(true);
    try {
      const photosData = await Promise.all(photos.map((p) => resizeImage(p.file)));
      const voiceData = audioBlob
        ? { name: "voice", contentBase64: await blobToBase64(audioBlob), contentType: mimeType.split(";")[0] }
        : undefined;
      await enqueue(
        "products.register",
        {
          shipmentId: shipment.id,
          photos: photosData,
          voiceNote: voiceData,
          manualData: {
            name: manualData.name || undefined,
            category: manualData.category || undefined,
            purchaseCost: manualData.purchaseCost ? parseFloat(manualData.purchaseCost) : undefined,
            suggestedPrice: manualData.suggestedPrice ? parseFloat(manualData.suggestedPrice) : undefined,
            quantity: manualData.quantity ? parseInt(manualData.quantity) : 1,
          },
        },
        manualData.name || `Produkt z ${new Date().toLocaleTimeString("pl-PL")}`,
      );
      // Telefon od razu gotowy na kolejny produkt – wysyłka idzie w tle
      setSuccess(true);
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      setPhotos([]);
      setAudioBlob(null);
      setAudioUrl(null);
      setManualData({ name: "", category: "", purchaseCost: "", suggestedPrice: "", quantity: "1" });
      setTimeout(() => setSuccess(false), 900);
    } catch (error) {
      console.error(error);
      alert("Nie udało się przygotować produktu: " + (error as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!shipmentId || (shipments && !shipment)) {
    return (
      <div className="min-h-screen bg-stone-50">
        <header className="bg-stone-900 text-stone-50 px-4 py-4 flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="p-1"><X className="w-5 h-5" /></button>
          <h1 className="text-lg font-semibold">Wybierz dostawę</h1>
        </header>
        <main className="max-w-lg mx-auto p-4 space-y-3">
          {activeShipments.map((s: any) => (
            <Button key={s.id} variant="outline" className="w-full h-14 justify-between" onClick={() => navigate(`/rejestracja/${s.id}`)}>
              <span>{s.name}</span>
              <span className="text-xs text-stone-500">{s.entity} · {s.products?.length || 0} szt.</span>
            </Button>
          ))}
          {shipments && !activeShipments.length && <p className="text-sm text-stone-500">Brak aktywnych dostaw.</p>}
          <Button className="w-full" onClick={() => navigate("/dostawy")}>Nowa dostawa</Button>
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

  return (
    <div className="min-h-screen bg-stone-50 pb-24">
      <header className="bg-stone-900 text-stone-50 px-4 py-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-1">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1">
          <h1 className="text-lg font-semibold">Rejestracja produktu</h1>
          <p className="text-xs text-stone-400">{shipment?.name} · {shipment?.entity}</p>
        </div>
        <OutboxBadge />
      </header>

      <main className="max-w-lg mx-auto p-4 space-y-6">
        {/* Zdjęcia */}
        <section>
          <Label className="text-sm font-medium text-stone-700 mb-3 block">
            Zdjęcia produktu ({photos.length}/4)
          </Label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            capture="environment"
            onChange={handlePhotoSelect}
            className="hidden"
          />

          <div className="grid grid-cols-4 gap-2">
            {photos.map((p, i) => (
              <div key={i} className="relative aspect-square">
                <img
                  src={p.preview}
                  alt={`Zdjęcie ${i + 1}`}
                  className="w-full h-full object-cover rounded-lg"
                />
                <button
                  onClick={() => removePhoto(i)}
                  className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center"
                >
                  ×
                </button>
              </div>
            ))}
            {photos.length < 4 && (
              <button
                onClick={() => fileInputRef.current?.click()}
                className="aspect-square rounded-lg border-2 border-dashed border-stone-300 flex flex-col items-center justify-center gap-1 text-stone-400 hover:border-stone-400 hover:text-stone-500 transition-colors"
              >
                <Camera className="w-6 h-6" />
                <span className="text-xs">Dodaj</span>
              </button>
            )}
          </div>
        </section>

        {/* Głosówka */}
        <section>
          <Label className="text-sm font-medium text-stone-700 mb-3 block">Opis głosowy</Label>
          {!audioUrl ? (
            <Button
              variant={isRecording ? "destructive" : "outline"}
              className="w-full h-14"
              onClick={isRecording ? stopRecording : startRecording}
            >
              {isRecording ? (
                <>
                  <MicOff className="w-5 h-5 mr-2" />
                  Zatrzymaj nagrywanie
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 mr-2" />
                  Nagraj opis produktu
                </>
              )}
            </Button>
          ) : (
            <Card className="bg-stone-100 border-stone-200">
              <CardContent className="p-3 flex items-center gap-3">
                <audio src={audioUrl} controls className="flex-1 h-10" />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    setAudioBlob(null);
                    setAudioUrl(null);
                  }}
                >
                  <X className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          )}
          <p className="text-xs text-stone-500 mt-2">
            Powiedz: nazwa, kategoria, pochodzenie, wymiary, koszt zakupu, cena, cechy
          </p>
        </section>

        {/* Dane ręczne (opcjonalne) */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-stone-700">Dane ręczne</span>
            <span className="text-xs text-stone-400">(opcjonalne, nadpiszą głosówkę)</span>
          </div>

          <div className="space-y-3">
            <div>
              <Label htmlFor="name" className="text-xs text-stone-500">Nazwa produktu</Label>
              <Input
                id="name"
                value={manualData.name}
                onChange={(e) => setManualData((p) => ({ ...p, name: e.target.value }))}
                placeholder="np. Naszyjnik z kamieni"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="category" className="text-xs text-stone-500">Kategoria</Label>
              <Select
                value={manualData.category}
                onValueChange={(v) => setManualData((p) => ({ ...p, category: v }))}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Wybierz kategorię" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="purchaseCost" className="text-xs text-stone-500">Koszt zakupu (zł)</Label>
                <Input
                  id="purchaseCost"
                  type="number"
                  value={manualData.purchaseCost}
                  onChange={(e) => setManualData((p) => ({ ...p, purchaseCost: e.target.value }))}
                  placeholder="0.00"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="suggestedPrice" className="text-xs text-stone-500">Cena sprzedaży (zł)</Label>
                <Input
                  id="suggestedPrice"
                  type="number"
                  value={manualData.suggestedPrice}
                  onChange={(e) => setManualData((p) => ({ ...p, suggestedPrice: e.target.value }))}
                  placeholder="0.00"
                  className="mt-1"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="quantity" className="text-xs text-stone-500">Ilość sztuk</Label>
              <Input
                id="quantity"
                type="number"
                min="1"
                value={manualData.quantity}
                onChange={(e) => setManualData((p) => ({ ...p, quantity: e.target.value }))}
                className="mt-1"
              />
            </div>
          </div>
        </section>

        {/* Submit */}
        <Button
          className="w-full h-14 bg-stone-900 hover:bg-stone-800 text-white text-base"
          onClick={handleSubmit}
          disabled={isSubmitting || (photos.length === 0 && !audioBlob)}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 mr-2 animate-spin" />
              Przetwarzanie...
            </>
          ) : (
            <>
              <Send className="w-5 h-5 mr-2" />
              Zarejestruj produkt
            </>
          )}
        </Button>
      </main>
    </div>
  );
}
