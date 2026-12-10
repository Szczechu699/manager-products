import { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { queryClient } from "@/providers/trpc";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Pobranie kategorii i atrybutów ze sklepu WooCommerce – tylko odczyt, do sklepu nic nie idzie.
 * Najpierw podgląd różnic, potem „Dopisz brakujące” (nic nie jest usuwane ani przemianowane).
 */
export default function WooSyncPanel() {
  const [busy, setBusy] = useState<"" | "check" | "apply">("");
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");

  const run = async (apply: boolean) => {
    setBusy(apply ? "apply" : "check");
    setErr("");
    try {
      const res: any = await api("woo.syncDicts", { apply });
      setR(res);
      if (apply) await queryClient.invalidateQueries();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const nothing = r && !r.newCategories.length && !r.attributes.length;
  return (
    <Card className="bg-white">
      <CardContent className="p-4 space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <p className="flex-1 font-medium">Słowniki ze sklepu WooCommerce</p>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(false)}>
            {busy === "check" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RefreshCw className="w-4 h-4 mr-1" />} Aktualizuj ze sklepu
          </Button>
        </div>
        <p className="text-xs text-stone-500">Pobiera ze sklepu kategorie i atrybuty z wartościami (także atrybuty wpisane w samym produkcie, np. średnica rurki) i pokazuje, czego brakuje w aplikacji. Tylko odczyt – w sklepie nic się nie zmienia.</p>
        {err && <p className="text-xs text-red-600">{err}{/Nieznana akcja/.test(err) ? " – wdróż nową wersję skryptu." : ""}</p>}
        {r && (
          <div className="space-y-2">
            <p className="text-xs text-stone-500">Źródło: {r.source} · w sklepie {r.shopCategories} kategorii i {r.shopAttributes} atrybutów.</p>
            {nothing && <p className="text-emerald-700">{r.applied ? "Dopisane. Aplikacja ma już wszystko ze sklepu." : "Aplikacja ma wszystkie kategorie i wartości ze sklepu."}</p>}
            {r.newCategories.length > 0 && (
              <div>
                <p className="font-medium">Nowe kategorie ({r.newCategories.length})</p>
                <ul className="text-xs text-stone-700 list-disc pl-5 max-h-40 overflow-y-auto">{r.newCategories.map((k: string) => <li key={k}>{k}</li>)}</ul>
              </div>
            )}
            {r.attributes.length > 0 && (
              <div>
                <p className="font-medium">Atrybuty do uzupełnienia ({r.attributes.length})</p>
                <ul className="text-xs text-stone-700 list-disc pl-5 max-h-48 overflow-y-auto">
                  {r.attributes.map((a: any) => (
                    <li key={a.name}><b>{a.name}</b>{a.exists ? "" : " (nowy)"}: {a.newValues.join(", ") || "bez wartości"}</li>
                  ))}
                </ul>
              </div>
            )}
            {r.appOnlyCategories?.length > 0 && (
              <p className="text-xs text-stone-500">Tylko w aplikacji (nie ma ich w sklepie, zostają bez zmian): {r.appOnlyCategories.join(" · ")}</p>
            )}
            {!nothing && !r.applied && (
              <Button size="sm" disabled={!!busy} onClick={() => run(true)}>
                {busy === "apply" && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Dopisz brakujące do aplikacji
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
