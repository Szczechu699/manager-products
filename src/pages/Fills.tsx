import { useState } from "react";
import { Link } from "react-router";
import { Check, X, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import PageHeader from "@/components/PageHeader";
import { FillTabs } from "@/components/SectionTabs";
import { trpc } from "@/providers/trpc";
import { fillLink } from "@/lib/fillLink";

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Linki „do uzupełnienia” i odpowiedzi czekające na zatwierdzenie (zgłoszenie 28). */
export default function Fills() {
  const { data, refetch, isLoading } = trpc.fill.list.useQuery({});
  const decide = trpc.fill.decide.useMutation();
  const close = trpc.fill.close.useMutation();
  const [copied, setCopied] = useState("");
  const [onlyWaiting, setOnlyWaiting] = useState(true);

  const run = async (ids: number[], approve: boolean) => { await decide.mutateAsync({ ids, approve }); refetch(); };
  const copy = (code: string) => { void navigator.clipboard.writeText(fillLink(code)); setCopied(code); setTimeout(() => setCopied(""), 1500); };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Do uzupełnienia" />
      <main className="max-w-5xl lg:max-w-none mx-auto p-4 space-y-3">
        <FillTabs />
        <p className="text-sm text-stone-600">
          Link tworzysz w Katalogu: zaznacz produkty → „Wyślij do uzupełnienia”. Odpowiedzi trafiają tutaj i zmieniają produkt dopiero po zatwierdzeniu.
        </p>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyWaiting} onChange={(e) => setOnlyWaiting(e.target.checked)} /> Tylko czekające na decyzję</label>
        {isLoading && <Loader2 className="w-5 h-5 animate-spin text-stone-400" />}
        {(data || []).length === 0 && !isLoading && <p className="text-sm text-stone-500">Nie ma jeszcze linków.</p>}
        {(data || []).map((z: any) => {
          const answers = (z.answers || []).filter((a: any) => !onlyWaiting || a.status === "czeka");
          const waiting = (z.answers || []).filter((a: any) => a.status === "czeka").map((a: any) => a.id);
          return (
            <Card key={z.id} className="bg-white py-0">
              <CardContent className="p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold flex-1">{z.tytul}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${z.status === "otwarte" ? "bg-emerald-100 text-emerald-800" : "bg-stone-200"}`}>{z.status}</span>
                  <span className="text-xs text-stone-500">{(z.produkty || []).length} produktów · do {String(z.wazneDo).slice(0, 10)}</span>
                  {z.status === "otwarte" && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => copy(z.kod)}><Copy className="w-4 h-4 mr-1" />{copied === z.kod ? "Skopiowano" : "Kopiuj link"}</Button>
                      <Button size="sm" variant="outline" onClick={() => close.mutateAsync({ id: z.id }).then(() => refetch())}>Zamknij link</Button>
                    </>
                  )}
                </div>
                {waiting.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={decide.isPending} onClick={() => run(waiting, true)}><Check className="w-4 h-4 mr-1" />Zatwierdź wszystkie ({waiting.length})</Button>
                    <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => run(waiting, false)}><X className="w-4 h-4 mr-1" />Odrzuć wszystkie</Button>
                  </div>
                )}
                {answers.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead><tr className="text-left text-xs text-stone-500"><th className="p-1">Produkt</th><th className="p-1">Pole</th><th className="p-1">Teraz</th><th className="p-1">Propozycja</th><th className="p-1">Kto</th><th /></tr></thead>
                      <tbody>
                        {answers.map((a: any) => (
                          <tr key={a.id} className="border-t border-stone-100 align-top">
                            <td className="p-1"><Link className="text-[#2271b1] hover:underline" to={`/produkt/${a.produktId}`}>{a.produktSymbol}</Link> <span className="text-stone-500">{a.produktNazwa}</span></td>
                            <td className="p-1 whitespace-nowrap">{a.pole === "uwagi" ? "Uwagi" : a.pole === "purchaseEur" ? "Koszt w EUR" : String(a.pole).replace(/^attr:/, "").replace(/^newattr:/, "+ ")}</td>
                            <td className="p-1 text-stone-500">{a.obecna || "—"}</td>
                            <td className="p-1 font-medium whitespace-pre-line">{a.wartosc}</td>
                            <td className="p-1 text-xs text-stone-500 whitespace-nowrap">{a.autor}<br />{String(a.createdAt).slice(0, 10)}</td>
                            <td className="p-1 whitespace-nowrap">
                              {a.status === "czeka" ? (
                                <span className="flex gap-1">
                                  <Button size="icon" variant="outline" className="h-7 w-7" title="Zatwierdź" onClick={() => run([a.id], true)}><Check className="w-4 h-4 text-emerald-700" /></Button>
                                  <Button size="icon" variant="outline" className="h-7 w-7" title="Odrzuć" onClick={() => run([a.id], false)}><X className="w-4 h-4 text-red-600" /></Button>
                                </span>
                              ) : <span className="text-xs text-stone-500">{a.status}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <p className="text-xs text-stone-500">{onlyWaiting ? "Nic nie czeka na decyzję." : "Brak odpowiedzi."}</p>}
              </CardContent>
            </Card>
          );
        })}
      </main>
    </div>
  );
}
