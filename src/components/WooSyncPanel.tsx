import { useState } from "react";
import { Loader2, RefreshCw, Upload } from "lucide-react";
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
  const [mode, setMode] = useState<"pull" | "push">("pull");
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");

  const run = async (apply: boolean, m: "pull" | "push" = mode) => {
    setBusy(apply ? "apply" : "check");
    setErr("");
    if (!apply) { setMode(m); setR(null); }
    try {
      const res: any = await api(m === "push" ? "woo.pushDicts" : "woo.syncDicts", { apply });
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
          <p className="flex-1 font-medium">Sklep WooCommerce</p>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(false, "pull")}>
            {busy === "check" && mode === "pull" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <RefreshCw className="w-4 h-4 mr-1" />} Aktualizuj ze sklepu
          </Button>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run(false, "push")}>
            {busy === "check" && mode === "push" ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Upload className="w-4 h-4 mr-1" />} Wyślij do sklepu
          </Button>
        </div>
        <p className="text-xs text-stone-500">„Aktualizuj ze sklepu” pobiera kategorie i atrybuty z wartościami i pokazuje, czego brakuje w aplikacji. „Wyślij do sklepu” pokazuje kategorie, atrybuty i wartości, których brakuje w sklepie, i po potwierdzeniu je tam dodaje. Zmiany nazw zapisane w aplikacji idą do sklepu same. Usunięcia nie są przenoszone w żadną stronę.</p>
        {err && <p className="text-xs text-red-600">{err}{/Nieznana akcja/.test(err) ? " – wdróż nową wersję skryptu." : ""}</p>}
        {r && (
          <div className="space-y-2">
            {mode === "pull" && <p className="text-xs text-stone-500">Źródło: {r.source} · w sklepie {r.shopCategories} kategorii i {r.shopAttributes} atrybutów.</p>}
            {mode === "push" && !r.applied && <p className="text-xs text-stone-500">Tego brakuje w sklepie (dodam, niczego nie usuwam):</p>}
            {nothing && <p className="text-emerald-700">{mode === "push"
              ? (r.applied ? "Wysłane. Sklep ma już wszystko z aplikacji." : "Sklep ma wszystkie kategorie i wartości z aplikacji.")
              : (r.applied ? "Dopisane. Aplikacja ma już wszystko ze sklepu." : "Aplikacja ma wszystkie kategorie i wartości ze sklepu.")}</p>}
            {r.applied && mode === "push" && !nothing && <p className="text-emerald-700">Wysłane do sklepu.</p>}
            {r.warning && <p className="text-xs text-amber-700">{r.warning}</p>}
            {r.errors?.length > 0 && <ul className="text-xs text-red-600 list-disc pl-5">{r.errors.map((x: string) => <li key={x}>{x}</li>)}</ul>}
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
                    <li key={a.name}><b>{a.name}</b>{a.exists ? "" : mode === "push" ? " (nowy atrybut globalny w sklepie)" : " (nowy)"}: {a.newValues.join(", ") || "bez wartości"}</li>
                  ))}
                </ul>
              </div>
            )}
            {mode === "pull" && r.appOnlyCategories?.length > 0 && (
              <p className="text-xs text-stone-500">Tylko w aplikacji (nie ma ich w sklepie, zostają bez zmian): {r.appOnlyCategories.join(" · ")}</p>
            )}
            {!nothing && !r.applied && (
              <Button size="sm" disabled={!!busy} onClick={() => run(true)}>
                {busy === "apply" && <Loader2 className="w-4 h-4 animate-spin mr-1" />} {mode === "push" ? "Dodaj to w sklepie" : "Dopisz brakujące do aplikacji"}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
