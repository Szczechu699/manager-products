import { useState } from "react";
import { useLocation } from "react-router";
import { toPng } from "html-to-image";
import { Bug, Lightbulb, MessageSquarePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { trpc } from "@/providers/trpc";
import { APP_VERSION, getSettings } from "@/lib/api";

/** Pływający przycisk na każdym ekranie: zgłoś problem albo pomysł (ze zrzutem ekranu). */
export default function ReportButton() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"problem" | "pomysl">("problem");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [shot, setShot] = useState<string | null>(null);
  const [withShot, setWithShot] = useState(true);
  const [done, setDone] = useState(false);
  const create = trpc.reports.create.useMutation();

  const openDialog = async () => {
    setDone(false);
    try {
      const png = await toPng(document.getElementById("root")!, { pixelRatio: 1, cacheBust: true });
      setShot(png);
    } catch {
      setShot(null);
    }
    setOpen(true);
  };

  const submit = async () => {
    await create.mutateAsync({
      type, title, description, screen: loc.pathname, appVersion: APP_VERSION,
      device: `${getSettings().device || ""} · ${navigator.userAgent}`.slice(0, 300),
      screenshot: withShot && shot ? { contentBase64: shot.split(",")[1], contentType: "image/png" } : undefined,
    });
    setTitle(""); setDescription(""); setDone(true);
    setTimeout(() => setOpen(false), 1200);
  };

  if (loc.pathname === "/zgloszenia") return null;

  return (
    <>
      <button
        onClick={openDialog}
        aria-label="Zgłoś problem lub pomysł"
        className="fixed right-3 bottom-20 z-40 w-11 h-11 rounded-full bg-stone-800/90 text-white shadow-lg flex items-center justify-center"
      >
        <MessageSquarePlus className="w-5 h-5" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Zgłoszenie</DialogTitle></DialogHeader>
          {done ? (
            <p className="text-emerald-700 py-6 text-center">Dziękuję, zapisane.</p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <Button variant={type === "problem" ? "default" : "outline"} onClick={() => setType("problem")}>
                  <Bug className="w-4 h-4 mr-1" /> Problem
                </Button>
                <Button variant={type === "pomysl" ? "default" : "outline"} onClick={() => setType("pomysl")}>
                  <Lightbulb className="w-4 h-4 mr-1" /> Pomysł
                </Button>
              </div>
              <div>
                <Label>Krótko</Label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={type === "problem" ? "np. Nie zapisuje zdjęcia" : "np. Skróty do kategorii"} className="mt-1" />
              </div>
              <div>
                <Label>Opis</Label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className="mt-1" placeholder="Co robiłeś, co się stało, czego oczekiwałeś" />
              </div>
              {shot && (
                <label className="flex items-center gap-2 text-sm text-stone-600">
                  <input type="checkbox" checked={withShot} onChange={(e) => setWithShot(e.target.checked)} />
                  Dołącz zrzut ekranu
                </label>
              )}
              {create.error && <p className="text-sm text-red-600">{String(create.error.message)}</p>}
              <Button className="w-full" onClick={submit} disabled={create.isPending || (!title && !description)}>
                {create.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Wyślij"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
