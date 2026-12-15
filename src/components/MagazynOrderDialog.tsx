// Okno „Zlecenie do Magazynu”: wybrane produkty → wiersze karty PACZKI_ZLEC w arkuszu Magazynu (16.12.2026).
// MP nie robi plików .epp – robi je Magazyn (PZ w OFI pod umowę, PW w INCO, RW w INCO) i wpisuje Status.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useState } from "react";
import { Loader2, Send, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { deriveRuch, fmtMoney, incoSymbol, orderLines, RUCH_LABEL, type Cel } from "@/lib/paczki";

interface Line {
  key: string; p: any; v: any | null; symbol: string; name: string;
  cel: Cel; qty: string; umowa: string; kategoria: string; grupa: string; cenaEur: string; cenaPln: string;
}

const sel = "h-8 rounded border border-stone-300 bg-white px-1 text-xs max-w-full";
const num = (s: string) => { const n = parseFloat(String(s || "").replace(",", ".")); return isNaN(n) ? null : n; };

function grupaDla(mapa: Record<string, string>, kat: string) {
  if (mapa[kat]) return mapa[kat];
  const cz = String(kat || "").split(">").map((x) => x.trim());
  for (let n = cz.length - 1; n >= 1; n--) { const k = cz.slice(0, n).join(" > "); if (mapa[k]) return mapa[k]; }
  return "";
}

export default function MagazynOrderDialog({ products, open, onClose, onDone }: { products: any[]; open: boolean; onClose: () => void; onDone?: () => void }) {
  const [state, setState] = useState<any>(null);
  const [err, setErr] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    // Każde otwarcie okna = świeże pozycje z zaznaczonych produktów i świeży odczyt umów z Magazynu
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setErr(""); setState(null);
    const ls: Line[] = products.flatMap((p) => orderLines(p)).map((l) => ({
      ...l, cel: "OFI", qty: String(l.qty), umowa: "", kategoria: "", grupa: "",
      cenaEur: String(l.p.purchaseCurrency).toUpperCase() === "EUR" && l.p.purchaseCost ? String(l.p.purchaseCost) : "",
      cenaPln: String(l.p.purchaseCurrency || "PLN").toUpperCase() === "PLN" && l.p.purchaseCost ? String(l.p.purchaseCost) : "",
    }));
    setLines(ls);
    const symbols = [...new Set(ls.map((l) => incoSymbol(l.p) || l.symbol).filter(Boolean))];
    api<any>("paczki.state", { symbols })
      .then((s) => {
        setState(s);
        // Domyślnie: umowa i kategoria z mapy Magazynu (stary produkt), grupa z zapamiętanej mapy kategorii
        setLines((prev) => prev.map((l) => {
          const m = s.mapa?.[incoSymbol(l.p) || l.symbol];
          return { ...l, umowa: m?.umowa || l.umowa, kategoria: m?.kategoria || l.kategoria, grupa: grupaDla(s.grupy || {}, l.p.category || ""),
            cenaEur: l.cenaEur || (m?.cenaEur ? String(m.cenaEur) : "") };
        }));
      })
      .catch((e) => setErr((e as Error).message));
  }, [open, products]);

  const umowy: any[] = useMemo(() => (state?.umowy || []).filter((u: any) => /^otwarta$/i.test(u.status)), [state]);
  const kategorie = (umowa: string) => (state?.rozpis || []).filter((r: any) => r.umowa === umowa);
  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const setAll = (patch: Partial<Line>) => setLines((ls) => ls.map((l) => ({ ...l, ...patch, ...(patch.umowa !== undefined ? { kategoria: "" } : {}) })));

  const rows = lines.map((l) => ({ l, d: deriveRuch(l.p, l.v, l.cel) }));
  const ok = rows.filter((r) => r.d.ruch);
  const problems: string[] = [];
  ok.forEach(({ l, d }) => {
    const q = parseInt(l.qty, 10);
    if (!(q >= 1)) problems.push(`${l.symbol}: ilość`);
    if (d.ruch === "PZ_OFI" && !l.umowa) problems.push(`${l.symbol}: wybierz umowę`);
    if (!l.grupa) problems.push(`${l.symbol}: wybierz grupę Subiekta`);
    if (d.ruch === "PW_INCO" && !l.umowa && !(num(l.cenaPln)! > 0)) problems.push(`${l.symbol}: koszt zakupu w zł (PW do INCO bez umowy)`);
  });
  // Ostrzeżenia pomocnicze (wiążąca kontrola jest w Magazynie): kwota umowy i rozpis kategorii
  const warnings: string[] = [];
  const perUmowa: Record<string, number> = {};
  const perKat: Record<string, number> = {};
  ok.forEach(({ l, d }) => {
    if (!l.umowa || d.ruch === "PW_INCO") return;
    perUmowa[l.umowa] = (perUmowa[l.umowa] || 0) + (num(l.cenaEur) || 0) * (parseInt(l.qty, 10) || 0);
    if (l.kategoria) perKat[l.umowa + "|" + l.kategoria] = (perKat[l.umowa + "|" + l.kategoria] || 0) + (parseInt(l.qty, 10) || 0);
  });
  Object.entries(perUmowa).forEach(([u, v]) => {
    const um = umowy.find((x) => x.id === u);
    if (um && um.zostalo !== null && v > um.zostalo) warnings.push(`${um.paczka || u}: zlecasz ok. ${fmtMoney(v, um.waluta)}, zostało ${fmtMoney(um.zostalo, um.waluta)} – zdecyduje Magazyn`);
  });
  Object.entries(perKat).forEach(([k, q]) => {
    const [u, kat] = k.split("|");
    const r = kategorie(u).find((x: any) => x.kategoria === kat);
    if (r && r.szt !== null) { const zost = (r.szt || 0) - (r.przyjetoSzt || 0); if (q > zost) warnings.push(`${kat}: ${q} szt., w rozpisie zostało ${zost} szt. (tylko ostrzeżenie)`); }
  });

  const submit = async () => {
    setBusy(true);
    try {
      const saveGroups: Record<string, string> = {};
      ok.forEach(({ l }) => { if (l.grupa && l.p.category) saveGroups[String(l.p.category).split(">")[0].trim()] = l.grupa; });
      const r: any = await api("paczki.submit", {
        items: ok.map(({ l, d }) => ({ id: l.p.id, sku: l.v ? l.v.sku : undefined, ruch: d.ruch, umowa: l.umowa, qty: parseInt(l.qty, 10),
          kategoria: l.kategoria, grupa: l.grupa, cenaEur: l.cenaEur || undefined, cenaPln: l.cenaPln || undefined })),
        saveGroups,
      });
      toast.success(`Zlecenie ${r.id} zapisane w Magazynie (${r.rows} poz.). Status zmieni Magazyn.`, { duration: 10000 });
      if (r.warnings?.length) toast.warning(r.warnings.join("; "), { duration: 12000 });
      onDone?.();
      onClose();
    } catch (e) {
      toast.error((e as Error).message, { duration: 12000 });
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Zlecenie do Magazynu ({lines.length} poz.)</DialogTitle></DialogHeader>
        <p className="text-xs text-stone-600">
          Magazyn sprawdzi stany i limity umów, zrobi pliki do Subiekta i wpisze status. Do sklepu produkt pójdzie, gdy status będzie „W Subiekcie”.
        </p>
        {err && <p className="text-sm text-red-600">{err}</p>}
        {!state && !err && <p className="text-sm text-stone-500"><Loader2 className="inline w-4 h-4 mr-1 animate-spin" />Czytam umowy z Magazynu…</p>}
        {state && !state.ready && (
          <p className="text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded p-2">
            Czeka na Magazyn: w arkuszu Magazynu nie ma jeszcze karty PACZKI_ZLEC (Magazyn 3.27). Możesz przejrzeć zlecenie, ale zapis będzie możliwy po wdrożeniu.
          </p>
        )}
        {state && (
          <div className="flex flex-wrap items-center gap-2 text-xs bg-stone-50 border rounded p-2">
            <span className="font-medium">Dla wszystkich:</span>
            <select className={sel} defaultValue="" onChange={(e) => e.target.value && setAll({ cel: e.target.value as Cel })}>
              <option value="">cel…</option><option value="OFI">do OFI</option><option value="INCO">zostaje w INCO</option>
            </select>
            <select className={sel} defaultValue="" onChange={(e) => setAll({ umowa: e.target.value })}>
              <option value="">umowa…</option>
              {umowy.map((u) => <option key={u.id} value={u.id}>{u.paczka || u.id} · {u.opis} · zostało {fmtMoney(u.zostalo, u.waluta)}</option>)}
            </select>
            <select className={sel} defaultValue="" onChange={(e) => e.target.value && setAll({ grupa: e.target.value })}>
              <option value="">grupa Subiekta…</option>
              {(state.grupyLista || []).map((g: string) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-stone-500 border-b">
              <th className="p-1">Symbol</th><th className="p-1">Nazwa</th><th className="p-1">Cel / ruch</th><th className="p-1">Szt.</th>
              <th className="p-1">Umowa (paczka)</th><th className="p-1">Kategoria rozpisu</th><th className="p-1">Grupa Subiekta</th><th className="p-1">Cena EUR / zł</th>
            </tr></thead>
            <tbody>
              {rows.map(({ l, d }) => (
                <tr key={l.key} className="border-b align-top">
                  <td className="p-1 font-mono whitespace-nowrap">{l.symbol}{d.symbolInco && d.symbolInco !== l.symbol ? <div className="text-stone-500">INCO: {d.symbolInco}</div> : null}</td>
                  <td className="p-1 max-w-[180px]">{l.name}{l.name.length > 50 && <div className="text-[10px] text-stone-400">do Subiekta: {l.name.slice(0, 50)}</div>}</td>
                  <td className="p-1">
                    <select className={sel} value={l.cel} onChange={(e) => set(l.key, { cel: e.target.value as Cel })}>
                      <option value="OFI">do OFI</option><option value="INCO">zostaje w INCO</option>
                    </select>
                    <div className={`mt-0.5 ${d.error ? "text-red-600" : "text-stone-500"}`}>{d.error ? `Pominięty: ${d.error}` : RUCH_LABEL[d.ruch!]}</div>
                  </td>
                  <td className="p-1"><input className={`${sel} w-14`} inputMode="numeric" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} /></td>
                  <td className="p-1">
                    <select className={sel} value={l.umowa} onChange={(e) => set(l.key, { umowa: e.target.value, kategoria: "" })}>
                      <option value="">{d.ruch === "PZ_OFI" ? "wybierz…" : d.ruch === "INCO_OFI" ? "z mapy Magazynu" : "bez umowy"}</option>
                      {umowy.map((u) => <option key={u.id} value={u.id}>{u.paczka || u.id} · {u.opis}</option>)}
                    </select>
                  </td>
                  <td className="p-1">
                    <select className={sel} value={l.kategoria} onChange={(e) => set(l.key, { kategoria: e.target.value })} disabled={!l.umowa}>
                      <option value="">{l.umowa ? "Magazyn weźmie z mapy" : "—"}</option>
                      {kategorie(l.umowa).map((k: any) => <option key={k.kategoria} value={k.kategoria}>{k.kategoria}</option>)}
                    </select>
                  </td>
                  <td className="p-1">
                    <select className={sel} value={l.grupa} onChange={(e) => set(l.key, { grupa: e.target.value })}>
                      <option value="">wybierz…</option>
                      {(state?.grupyLista || []).map((g: string) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </td>
                  <td className="p-1 whitespace-nowrap">
                    {d.ruch === "PW_INCO" && !l.umowa
                      ? <input className={`${sel} w-20`} inputMode="decimal" placeholder="zł" value={l.cenaPln} onChange={(e) => set(l.key, { cenaPln: e.target.value })} />
                      : <input className={`${sel} w-20`} inputMode="decimal" placeholder="EUR (opcj.)" value={l.cenaEur} onChange={(e) => set(l.key, { cenaEur: e.target.value })} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {warnings.length > 0 && (
          <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded p-2 space-y-0.5">
            {warnings.map((w) => <div key={w}><AlertTriangle className="inline w-3.5 h-3.5 mr-1" />{w}</div>)}
          </div>
        )}
        {problems.length > 0 && <p className="text-xs text-red-600">Do uzupełnienia: {problems.slice(0, 6).join("; ")}{problems.length > 6 ? "…" : ""}</p>}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-stone-500">{ok.length} z {lines.length} pozycji do zlecenia. Ceny EUR są pomocnicze – cenę na PZ ustala Magazyn (kurs umowy).</span>
          <Button disabled={busy || !state?.ready || !ok.length || problems.length > 0} onClick={submit}>
            {busy ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />}Zapisz zlecenie
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
