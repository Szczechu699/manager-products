import { useState } from "react";
import { Bug, Lightbulb, Image } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import PageHeader from "@/components/PageHeader";
import { trpc } from "@/providers/trpc";
import { driveLink } from "@/lib/api";
import { REPORT_STATUSES } from "@contracts/index";

const label: Record<string, string> = { nowe: "Nowe", w_pracy: "W pracy", zrobione: "Zrobione", odrzucone: "Odrzucone" };
const color: Record<string, string> = {
  nowe: "bg-amber-100 text-amber-800", w_pracy: "bg-blue-100 text-blue-700",
  zrobione: "bg-emerald-100 text-emerald-700", odrzucone: "bg-stone-200 text-stone-600",
};

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Reports() {
  const [filter, setFilter] = useState<"wszystkie" | "problem" | "pomysl">("wszystkie");
  const [onlyOpen, setOnlyOpen] = useState(true);
  const { data } = trpc.reports.list.useQuery();
  const update = trpc.reports.update.useMutation();

  const list = (data || []).filter((r: any) =>
    (filter === "wszystkie" || r.type === filter) && (!onlyOpen || r.status === "nowe" || r.status === "w_pracy"));

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <PageHeader title="Zgłoszenia i pomysły" />
      <main className="max-w-4xl mx-auto p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {(["wszystkie", "problem", "pomysl"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} onClick={() => setFilter(f)}>
              {f === "wszystkie" ? "Wszystkie" : f === "problem" ? "Problemy" : "Pomysły"}
            </Button>
          ))}
          <Button size="sm" variant={onlyOpen ? "default" : "outline"} onClick={() => setOnlyOpen(!onlyOpen)}>Tylko otwarte</Button>
        </div>
        {list.map((r: any) => (
          <Card key={r.id} className="bg-white">
            <CardContent className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {r.type === "pomysl" ? <Lightbulb className="w-4 h-4 text-amber-500" /> : <Bug className="w-4 h-4 text-red-500" />}
                  <span className="font-medium">{r.title || "(bez tytułu)"}</span>
                </div>
                <Badge className={color[r.status]}>{label[r.status] || r.status}</Badge>
              </div>
              {r.description && <p className="text-sm text-stone-700 whitespace-pre-wrap">{r.description}</p>}
              <p className="text-xs text-stone-500">
                #{r.id} · {r.createdBy} · {new Date(r.createdAt).toLocaleString("pl-PL")} · ekran {r.screen}
                {r.screenshotId && (
                  <a href={driveLink(r.screenshotId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 ml-2 underline">
                    <Image className="w-3 h-3" /> zrzut
                  </a>
                )}
              </p>
              <div className="flex flex-wrap gap-1 pt-1">
                {REPORT_STATUSES.filter((s) => s !== r.status).map((s) => (
                  <Button key={s} size="sm" variant="ghost" className="h-7 text-xs" disabled={update.isPending}
                    onClick={() => update.mutate({ id: r.id, status: s })}>
                    → {label[s]}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
        {data && !list.length && <p className="text-sm text-stone-500 text-center py-8">Brak zgłoszeń.</p>}
      </main>
    </div>
  );
}
