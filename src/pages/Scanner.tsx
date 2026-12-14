import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { X, ScanLine } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Skaner: aparat czyta kod kreskowy (EAN, GTIN) albo wpisujesz Symbol – i od razu otwiera kartę produktu.
 * Działa na Androidzie w Chrome (BarcodeDetector). Gdy przeglądarka nie umie czytać kodów, zostaje pole do wpisania.
 */
export default function Scanner() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [camera, setCamera] = useState<"start" | "on" | "brak">(() =>
    (window as any).BarcodeDetector && typeof navigator.mediaDevices?.getUserMedia === "function" ? "start" : "brak");
  const { data: products } = trpc.products.list.useQuery({});
  const productsRef = useRef<any[]>([]);
  useEffect(() => { productsRef.current = products || []; }, [products]);

  const find = (raw: string) => {
    const c = String(raw || "").trim().replace(/^#/, "");
    if (!c) return false;
    // Kod produktu albo jednego z jego wariantów (warianty mają własne SKU i EAN) – otwiera kartę produktu
    const p = productsRef.current.find((x: any) => [x.ean, x.gtin, x.productId, ...(x.variants || []).flatMap((v: any) => [v.sku, v.ean, v.gtin])].some((v) => v && String(v) === c));
    if (p) { navigate(`/produkt/${p.id}`); return true; }
    setMsg(`Nie ma produktu z kodem ${c} w aplikacji.`);
    return false;
  };

  useEffect(() => {
    const Det = (window as any).BarcodeDetector;
    if (!Det || !navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    let stop = false;
    let last = "";
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stop || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCamera("on");
        const det = new Det({ formats: ["ean_13", "ean_8", "code_128", "upc_a", "qr_code", "data_matrix"] });
        const loop = async () => {
          if (stop || !videoRef.current) return;
          try {
            const r = await det.detect(videoRef.current);
            const v = r?.[0]?.rawValue;
            if (v && v !== last) { last = v; setCode(v); if (find(v)) return; }
          } catch { /* kolejna klatka */ }
          setTimeout(loop, 250);
        };
        loop();
      } catch {
        setCamera("brak");
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="mp-header bg-stone-900 text-stone-50 px-4 py-4 flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="mp-back p-1"><X className="w-5 h-5" /></button>
        <h1 className="text-lg font-semibold">Skaner</h1>
      </header>
      <main className="max-w-lg mx-auto p-4 space-y-3">
        {camera !== "brak" && (
          <div className="relative rounded-lg overflow-hidden bg-black aspect-[4/3]">
            <video ref={videoRef} className="w-full h-full object-cover" playsInline muted />
            <ScanLine className="absolute inset-0 m-auto w-24 h-24 text-white/60" />
          </div>
        )}
        {camera === "brak" && <p className="text-sm text-stone-600">Ta przeglądarka nie czyta kodów aparatem. Wpisz kod albo Symbol.</p>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setMsg(""); find(code); }}>
          <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" placeholder="EAN, GTIN albo Symbol" />
          <Button type="submit">Szukaj</Button>
        </form>
        {msg && <p className="text-sm text-amber-700">{msg}</p>}
      </main>
    </div>
  );
}
