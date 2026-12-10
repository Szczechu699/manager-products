import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Plus, Trash2, Save, Loader2, ClipboardPaste } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/providers/trpc";
import WooSyncPanel from "@/components/WooSyncPanel";

interface Row { key: number; sciezka: string; aktywna: boolean; orig?: string }
let nextKey = 1;

const parts = (p: string) => p.split(" > ");
const last = (p: string) => parts(p).slice(-1)[0];
const parent = (p: string) => parts(p).slice(0, -1).join(" > ");

/**
 * Drzewo kategorii sklepu. Zmiana nazwy przenosi podkategorie i produkty;
 * ukrycie (oko) zostawia kategorię w produktach, ale znika z list wyboru.
 */
export default function CategoriesEditor({ admin }: { admin: boolean }) {
  const { data, refetch } = trpc.dict.get.useQuery();
  const save = trpc.dict.saveCategories.useMutation();
  const [rows, setRows] = useState<Row[]>([]);
  const [dirty, setDirty] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (data && !dirty) setRows(data.categories.map((c: { sciezka: string; aktywna: boolean }) => ({ key: nextKey++, sciezka: c.sciezka, aktywna: c.aktywna, orig: c.sciezka })));
  }, [data, dirty]);

  const uses: Record<string, number> = data?.categoryUses || {};
  const usesDeep = (path: string) => Object.entries(uses).reduce((s, [k, n]) => (k === path || k.startsWith(path + " > ") ? s + n : s), 0);

  const sorted = useMemo(() => [...rows].sort((a, b) => a.sciezka.localeCompare(b.sciezka, "pl")), [rows]);
  const visible = filter ? sorted.filter((r) => r.sciezka.toLowerCase().includes(filter.toLowerCase())) : sorted;

  const change = (fn: (rs: Row[]) => Row[]) => { setRows(fn); setDirty(true); setMsg(""); };

  const rename = (row: Row, name: string) => {
    const clean = name.replace(/>/g, "").replace(/\s+/g, " ");
    const from = row.sciezka;
    const to = parent(from) ? parent(from) + " > " + clean : clean;
    if (to !== from && rows.some((r) => r.sciezka === to)) return; // taka nazwa już jest obok
    change((rs) => rs.map((r) => (r.sciezka === from ? { ...r, sciezka: to } : r.sciezka.startsWith(from + " > ") ? { ...r, sciezka: to + r.sciezka.slice(from.length) } : r)));
  };

  const toggle = (row: Row) => change((rs) => rs.map((r) => (r.sciezka === row.sciezka || r.sciezka.startsWith(row.sciezka + " > ") ? { ...r, aktywna: !row.aktywna } : r)));

  const remove = (row: Row) => {
    const n = usesDeep(row.sciezka);
    if (!confirm(n
      ? `${n} produktów ma tę kategorię (lub podkategorię). Po zapisaniu stracą kategorię, ich foldery przejdą do „_Bez kategorii”, a folder kategorii trafi do kosza Dysku. Jeśli chcesz tylko schować kategorię, użyj oka. Usunąć?`
      : `Usunąć „${row.sciezka}” z podkategoriami? Folder na Dysku trafi do kosza.`)) return;
    change((rs) => rs.filter((r) => r.sciezka !== row.sciezka && !r.sciezka.startsWith(row.sciezka + " > ")));
  };

  const add = (base: string) => {
    const name = prompt(base ? `Nowa podkategoria w „${base}”` : "Nowa kategoria główna");
    if (!name?.trim()) return;
    const sciezka = [base, name.trim().replace(/>/g, "")].filter(Boolean).join(" > ");
    if (rows.some((r) => r.sciezka === sciezka)) return alert("Taka kategoria już jest");
    change((rs) => [...rs, { key: nextKey++, sciezka, aktywna: true }]);
  };

  const importPaste = () => {
    // Jedna ścieżka w wierszu albo format kolumny „Kategorie” z WooCommerce (po przecinku)
    const paths = (paste || "").split(/[\n,]/).map((x) => x.split(">").map((s) => s.trim()).filter(Boolean).join(" > ")).filter(Boolean);
    const have = new Set(rows.map((r) => r.sciezka));
    const nowe = [...new Set(paths)].filter((p) => !have.has(p));
    change((rs) => [...rs, ...nowe.map((sciezka) => ({ key: nextKey++, sciezka, aktywna: true }))]);
    setPaste(null);
    setMsg(`Dodano ${nowe.length} kategorii (brakujące kategorie nadrzędne dojdą przy zapisie).`);
  };

  const doSave = async () => {
    if (rows.some((r) => !last(r.sciezka).trim())) return alert("Któraś kategoria ma pustą nazwę – uzupełnij ją albo usuń.");
    const norm = (p: string) => p.split(">").map((x) => x.trim()).filter(Boolean).join(" > ");
    const renames = rows.filter((r) => r.orig && r.orig !== norm(r.sciezka)).map((r) => ({ from: r.orig, to: norm(r.sciezka) }));
    const res = await save.mutateAsync({ items: rows.map((r) => ({ sciezka: norm(r.sciezka), aktywna: r.aktywna })), renames });
    setDirty(false);
    const fo = res.folders || {};
    setMsg(`Zapisano ${res.saved} kategorii${res.productsMoved ? `, zmieniono kategorię w ${res.productsMoved} produktach` : ""}` +
      `${fo.created ? `, nowe foldery: ${fo.created}` : ""}${fo.deleted ? `, foldery w koszu: ${fo.deleted}` : ""}${fo.uncategorized ? `, produktów bez kategorii: ${fo.uncategorized}` : ""}.` + (res.shop ? ` ${res.shop}` : ""));
    refetch();
  };

  if (!data) return <p className="text-sm text-stone-500 p-4">Wczytuję…</p>;

  return (
    <div className="space-y-3">
      {admin && <WooSyncPanel />}
      <p className="text-sm text-stone-600">
        Drzewo kategorii jak w WordPressie – to samo drzewo folderów jest na Dysku w „Katalog produktów”. Zmień nazwę wprost w polu:
        po zapisaniu zmienią się produkty i foldery. Nowa kategoria = nowy folder, usunięta = folder do kosza. Oko tylko ukrywa kategorię w listach wyboru.
      </p>
      <div className="flex flex-wrap gap-2">
        <Input className="bg-white flex-1 min-w-40" placeholder="Szukaj kategorii" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {admin && <Button variant="outline" onClick={() => add("")}><Plus className="w-4 h-4 mr-1" /> Główna</Button>}
        {admin && <Button variant="outline" onClick={() => setPaste("")}><ClipboardPaste className="w-4 h-4 mr-1" /> Wklej listę</Button>}
      </div>

      {paste !== null && (
        <Card className="bg-white">
          <CardContent className="p-3 space-y-2">
            <p className="text-xs text-stone-500">Wklej ścieżki, jedna w wierszu, np. „Biżuteria &gt; Kolczyki &gt; Kolczyki z piór”, albo zawartość kolumny „Kategorie” z eksportu WooCommerce. Dodane zostaną tylko nowe.</p>
            <Textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" onClick={importPaste}>Dodaj</Button>
              <Button size="sm" variant="ghost" onClick={() => setPaste(null)}>Anuluj</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="bg-white">
        <CardContent className="p-2 divide-y divide-stone-100">
          {visible.map((r) => {
            const depth = parts(r.sciezka).length - 1;
            const n = uses[r.sciezka] || 0;
            return (
              <div key={r.key} className={`flex items-center gap-1 py-1 ${r.aktywna ? "" : "opacity-50"}`} style={{ paddingLeft: depth * 18 }}>
                {depth > 0 && <span className="text-stone-300 text-xs">└</span>}
                <Input className={`h-8 flex-1 min-w-0 ${depth === 0 ? "font-semibold" : ""}`} value={last(r.sciezka)} disabled={!admin}
                  onChange={(e) => rename(r, e.target.value)} />
                {r.orig && r.orig !== r.sciezka && <span className="text-[10px] text-amber-700 whitespace-nowrap" title={`było: ${r.orig}`}>zmieniona</span>}
                {n > 0 && <span className="text-[10px] text-stone-500 whitespace-nowrap w-12 text-right" title="produktów w tej kategorii">{n} prod.</span>}
                {admin && (
                  <>
                    <Button size="icon" variant="ghost" className="h-8 w-8" title={r.aktywna ? "Ukryj" : "Pokaż"} onClick={() => toggle(r)}>
                      {r.aktywna ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </Button>
                    {depth < 3 && (
                      <Button size="icon" variant="ghost" className="h-8 w-8" title="Dodaj podkategorię" onClick={() => add(r.sciezka)}>
                        <Plus className="w-4 h-4" />
                      </Button>
                    )}
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-red-600" title="Usuń" onClick={() => remove(r)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      {save.error && <p className="text-sm text-red-600">{String(save.error.message)}</p>}
      {admin && (
        <div className="sticky bottom-3 flex gap-2">
          <Button className="flex-1 h-11" disabled={!dirty || save.isPending} onClick={doSave}>
            {save.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
            Zapisz kategorie
          </Button>
          {dirty && <Button variant="outline" className="h-11" onClick={() => { setDirty(false); setMsg(""); }}>Cofnij</Button>}
        </div>
      )}
      {!admin && <p className="text-xs text-stone-500">Zmieniać może tylko administrator.</p>}
    </div>
  );
}
