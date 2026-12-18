import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Produkty WP ↔ aplikacja po ID, przez API sklepu (zgł. 36, decyzja 18.12.2026).
 * Pobierz z WP – także stany (OmniSync wysyła je z Subiektu do WP). Wyślij do WP – bez stanów i statusu.
 * Zawsze najpierw podgląd zmian, potem zapis.
 */
export type WooMode = "pull" | "push";
const GROUPS: Record<WooMode, { key: string; label: string; on?: boolean }[]> = {
  pull: [
    { key: "stany", label: "Stany (ilości)", on: true },
    { key: "nazwa", label: "Nazwa" },
    { key: "ceny", label: "Ceny i promocje", on: true },
    { key: "opisy", label: "Opisy (pełny i krótki)" },
    { key: "kategorie", label: "Kategorie i tagi" },
    { key: "wysylka", label: "Waga i wymiary" },
    { key: "atrybuty", label: "Atrybuty" },
  ],
  push: [
    { key: "nazwa", label: "Nazwa", on: true },
    { key: "opisy", label: "Opisy (pełny i krótki)", on: true },
    { key: "ceny", label: "Ceny i promocje" },
    { key: "kategorie", label: "Kategorie i tagi" },
    { key: "wysylka", label: "Waga i wymiary" },
    { key: "atrybuty", label: "Atrybuty (produkty bez wariantów)" },
    { key: "sku", label: "SKU z aplikacji (zastępuje stare SKU w WP)" },
  ],
};

export default function WooProductsDialog({ mode, products, onClose, onDone }: {
  mode: WooMode | null; products: any[]; onClose: () => void; onDone: () => void;
}) {
  const [groups, setGroups] = useState<Record<string, boolean>>({});
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");
  if (!mode) return null;
  const list = GROUPS[mode];
  const isOn = (k: string) => groups[k] ?? !!list.find((g) => g.key === k)?.on;
  const chosen = list.filter((g) => isOn(g.key)).map((g) => g.key);
  const action = mode === "pull" ? "woo.pullProducts" : "woo.pushProducts";
  const tooMany = products.length > 40;

  const close = () => { setGroups({}); setPreview(null); setErr(""); setDone(""); onClose(); };
  const run = async (apply: boolean) => {
    setBusy(true); setErr(""); setDone("");
    try {
      const r: any = await api(action, { ids: products.map((p) => p.id), groups: chosen, preview: !apply });
      setPreview(r);
      if (apply) {
        setDone(mode === "pull" ? `Zapisano zmiany w ${r.changed} produktach.` : `Wysłano do WP: ${r.sent} produktów.`);
        onDone();
      }
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const changes = (preview?.items || []).reduce((a: number, it: any) => a + (it.diff?.length || 0), 0);

  return (
    <Dialog open={!!mode} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl lg:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{mode === "pull" ? "Pobierz z WP" : "Wyślij do WP"} · {products.length} produktów</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-stone-500">
          {mode === "pull"
            ? "Dane z WordPressa zastąpią dane w aplikacji (po ID z WP). Stany w WP są aktualne, bo OmniSync wysyła je z Subiektu."
            : "Dane z aplikacji zastąpią dane w WordPressie (po ID z WP). Stany i status publikacji zostają bez zmian. Nowe produkty dodawaj przez CSV."}
          {" "}Najpierw zobaczysz podgląd zmian.
        </p>
        {tooMany && <p className="text-sm text-red-600">Naraz najwyżej 40 produktów – zaznacz mniej.</p>}
        <div className="grid sm:grid-cols-2 gap-1.5">
          {list.map((g) => (
            <label key={g.key} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isOn(g.key)} onChange={(e) => { setGroups((s) => ({ ...s, [g.key]: e.target.checked })); setPreview(null); }} />
              {g.label}
            </label>
          ))}
        </div>
        {preview && (
          <div className="rounded-md border border-stone-200 max-h-[45vh] overflow-y-auto text-xs">
            {preview.items.map((it: any) => (
              <div key={it.id} className="border-b border-stone-100 p-2">
                <p className="font-medium">{it.symbol} · {it.name || "bez nazwy"}</p>
                {it.error && <p className="text-red-600">{it.error}</p>}
                {(it.warnings || []).map((w: string, i: number) => <p key={i} className="text-amber-700">{w}</p>)}
                {!it.error && !it.diff.length && <p className="text-stone-500">bez zmian</p>}
                {it.diff.map((d: any, i: number) => (
                  <p key={i} className="text-stone-700">
                    <b>{d.field}:</b> <span className="line-through text-stone-400">{d.from || "—"}</span> → <span className="text-emerald-800">{d.to || "—"}</span>
                  </p>
                ))}
              </div>
            ))}
          </div>
        )}
        {err && <p className="text-sm text-red-600">{err}</p>}
        {done && <p className="text-sm text-emerald-700">{done}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={close}>Zamknij</Button>
          {!preview || preview.applied ? (
            <Button disabled={busy || !chosen.length || tooMany || !products.length} onClick={() => run(false)}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Pokaż zmiany"}
            </Button>
          ) : (
            <Button disabled={busy || !changes} onClick={() => run(true)}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === "pull" ? `Zapisz w aplikacji (${changes} zmian)` : `Wyślij do WP (${changes} zmian)`}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
