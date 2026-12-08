import { useState } from "react";
import { useNavigate } from "react-router";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PageHeader from "@/components/PageHeader";
import { api, APP_VERSION, getSettings, saveSettings } from "@/lib/api";
import { queryClient, trpc } from "@/providers/trpc";

export default function Settings() {
  const [s, setS] = useState(getSettings());
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { data: server } = trpc.settings.get.useQuery(undefined, { enabled: !!(s.url && s.token) });

  const save = async () => {
    saveSettings(s);
    setBusy(true);
    try {
      const r = await api("ping");
      setTest({ ok: true, msg: `Połączono (rola: ${r.rola})` });
      queryClient.invalidateQueries();
      setTimeout(() => navigate("/"), 800);
    } catch (e) {
      setTest({ ok: false, msg: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Ustawienia" />
      {/* Szare X = klucz jeszcze nie dodany we Właściwościach skryptu */}
      <main className="max-w-lg mx-auto p-4 space-y-4">
        <Card className="bg-white">
          <CardContent className="p-4 space-y-4">
            <div>
              <Label>Adres API (web app Apps Script, kończy się na /exec)</Label>
              <Input className="mt-1" value={s.url} onChange={(e) => setS({ ...s, url: e.target.value.trim() })} placeholder="https://script.google.com/macros/s/…/exec" />
            </div>
            <div>
              <Label>Token</Label>
              <Input className="mt-1" type="password" value={s.token} onChange={(e) => setS({ ...s, token: e.target.value.trim() })} />
            </div>
            <div>
              <Label>Nazwa urządzenia</Label>
              <Input className="mt-1" value={s.device} onChange={(e) => setS({ ...s, device: e.target.value })} placeholder="np. iPhone Dariusa" />
            </div>
            <Button className="w-full" onClick={save} disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Zapisz i sprawdź połączenie"}
            </Button>
            {test && (
              <p className={`flex items-center gap-2 text-sm ${test.ok ? "text-emerald-700" : "text-red-600"}`}>
                {test.ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />} {test.msg}
              </p>
            )}
          </CardContent>
        </Card>

        {server && (
          <Card className="bg-white">
            <CardContent className="p-4 text-sm space-y-1">
              <p className="font-medium mb-2">Usługi po stronie serwera</p>
              {[
                ["Transkrypcja (Whisper)", server.ai?.transkrypcja],
                ["Ekstrakcja i opisy (AI)", server.ai?.tekst],
                ["Packshot (Photoroom)", server.ai?.packshot],
                ["Sprawdzanie Symboli w magazynie", server.ai?.magazyn],
              ].map(([n, ok]) => (
                <p key={String(n)} className="flex items-center gap-2">
                  {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-stone-400" />} {n}
                </p>
              ))}
              <p className="text-xs text-stone-500 pt-2">Szary X oznacza, że klucz nie jest jeszcze dodany we Właściwościach skryptu (Apps Script → Ustawienia projektu). Rejestracja działa i bez nich, tylko AI nic nie uzupełni.</p>
            </CardContent>
          </Card>
        )}
        <p className="text-xs text-stone-400 text-center">Manager Products {APP_VERSION}</p>
      </main>
    </div>
  );
}
