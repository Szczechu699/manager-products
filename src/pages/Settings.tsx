import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import PageHeader from "@/components/PageHeader";
import { api, APP_VERSION, getSettings, saveSettings } from "@/lib/api";
import { queryClient, trpc } from "@/providers/trpc";
import CategoriesEditor from "./settings/CategoriesEditor";
import DictionariesEditor from "./settings/DictionariesEditor";
import IntegrationsPanel from "./settings/IntegrationsPanel";
import BrandPanel from "./settings/BrandPanel";
import PricingPanel from "./settings/PricingPanel";

const TABS = [
  { id: "polaczenie", label: "Połączenie" },
  { id: "kategorie", label: "Kategorie" },
  { id: "slowniki", label: "Słowniki i atrybuty" },
  { id: "wycena", label: "Wycena" },
  { id: "integracje", label: "Integracje", admin: true },
  { id: "marka", label: "Teksty marki" },
];

export default function Settings() {
  const [s, setS] = useState(getSettings());
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { data: server } = trpc.settings.get.useQuery(undefined, { enabled: !!(s.url && s.token) });
  const [params, setParams] = useSearchParams();
  const tab = params.get("t") || "polaczenie";
  const admin = server?.role === "admin";
  const connected = !!server;

  const save = async () => {
    saveSettings(s);
    setBusy(true);
    try {
      const r = await api("ping");
      setTest({ ok: true, msg: `Połączono (rola: ${r.rola})` });
      queryClient.invalidateQueries();
      if (!connected) setTimeout(() => navigate("/"), 800);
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
      {connected && (
        <div className="bg-white border-b border-stone-200 sticky top-0 z-10">
          <div className="max-w-3xl lg:max-w-none lg:px-5 mx-auto flex gap-1 overflow-x-auto px-2">
            {TABS.filter((t) => !t.admin || admin).map((t) => (
              <button key={t.id} onClick={() => setParams({ t: t.id }, { replace: true })}
                className={`px-3 py-3 text-sm whitespace-nowrap border-b-2 ${tab === t.id ? "border-stone-900 font-medium" : "border-transparent text-stone-500"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {connected && tab === "kategorie" && <main className="max-w-3xl lg:max-w-5xl lg:mx-0 mx-auto p-4"><CategoriesEditor admin={admin} /></main>}
      {connected && tab === "slowniki" && <main className="max-w-3xl lg:max-w-none mx-auto p-4"><DictionariesEditor admin={admin} /></main>}
      {connected && tab === "wycena" && <main className="max-w-3xl lg:max-w-5xl lg:mx-0 mx-auto p-4"><PricingPanel admin={admin} /></main>}
      {connected && tab === "integracje" && admin && <main className="max-w-3xl lg:max-w-5xl lg:mx-0 mx-auto p-4"><IntegrationsPanel /></main>}
      {connected && tab === "marka" && <main className="max-w-3xl lg:max-w-5xl lg:mx-0 mx-auto p-4"><BrandPanel admin={admin} /></main>}
      {(!connected || tab === "polaczenie") && (
      <main className="max-w-lg lg:max-w-3xl lg:mx-0 mx-auto p-4 space-y-4">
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
                ["Ekstrakcja i opisy (AI)", server.ai?.tekst],
                ["Packshot (Photoroom)", server.ai?.packshot],
                ["Sprawdzanie Symboli w magazynie", server.ai?.magazyn],
              ].map(([n, ok]) => (
                <p key={String(n)} className="flex items-center gap-2">
                  {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-stone-400" />} {n}
                </p>
              ))}
              <p className="text-xs text-stone-500 pt-2">Szary X oznacza, że klucz nie jest jeszcze ustawiony. {admin ? "Ustawisz go w zakładce Integracje." : "Poproś administratora."} Rejestracja działa i bez nich, tylko AI nic nie uzupełni.</p>
            </CardContent>
          </Card>
        )}
        {server && server.apiVersion !== 2 && (
          <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3">
            Serwer ma starszy Kod.gs. Wklej nowy Kod.gs z repozytorium, uruchom „instaluj” i wdróż nową wersję – wtedy zadziałają słowniki i integracje.
          </p>
        )}
        {server && server.apiVersion === 2 && server.scriptVersion !== APP_VERSION && (
          <p className="text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-3">
            Skrypt na serwerze ma wersję {server.scriptVersion || "starszą niż 0.4.2"}, a aplikacja {APP_VERSION}. Wklej nowy Kod.gs z repozytorium, zapisz i wdróż nową wersję (Wdróż → Zarządzaj wdrożeniami → ołówek → Nowa wersja). Do tego czasu nowe funkcje (np. foldery według kategorii) nie działają.
          </p>
        )}
        <p className="text-xs text-stone-400 text-center">Aplikacja {APP_VERSION} · skrypt {server?.scriptVersion || "?"}{server?.role ? ` · ${server.role}` : ""}</p>
      </main>
      )}
    </div>
  );
}
