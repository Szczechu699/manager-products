import { useMemo, useState } from "react";
import { parentWithoutCodes } from "@/lib/productData";
import { Link, useSearchParams } from "react-router";
import { Search, Download, Pencil, ImageOff, X, LayoutGrid, List, ChevronUp, ChevronDown, Plus, Trash2, RefreshCw, Send, Copy, Warehouse, Layers, CloudDownload, CloudUpload } from "lucide-react";
import MagazynOrderDialog from "@/components/MagazynOrderDialog";
import BulkEditDialog from "@/components/BulkEditDialog";
import WooProductsDialog, { type WooMode } from "@/components/WooProductsDialog";
import { readyForShop, ZLEC_STATUS_COLOR } from "@/lib/paczki";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import PageHeader from "@/components/PageHeader";
import ProductEditDialog from "@/components/ProductEditDialog";
import PhotoViewer, { productPhotos } from "@/components/PhotoViewer";
import { trpc } from "@/providers/trpc";
import { driveLink, driveThumb } from "@/lib/api";
import { splitMulti } from "@/lib/dictionaries";
import { internalNames } from "@/lib/dictionaries";
import { exportWooWithWebp, exportWooUpdate } from "@/lib/exportWoo";
import { UPDATE_GROUPS } from "@/lib/export";
import { fillLink } from "@/lib/fillLink";
import { api } from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PRODUCT_STATUSES, DEFAULT_CATEGORIES } from "@contracts/index";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const STATUS_LABEL: Record<string, string> = {
  zarejestrowany: "Zarejestrowany", w_trakcie_obrobki: "AI pracuje", do_uzupelnienia: "Do uzupełnienia",
  gotowy: "Gotowy", opublikowany: "Opublikowany", sprzedany: "Sprzedany", zarchiwizowany: "Archiwum",
};
export const STATUS_COLOR: Record<string, string> = {
  zarejestrowany: "bg-stone-100 text-stone-700", w_trakcie_obrobki: "bg-blue-100 text-blue-700",
  do_uzupelnienia: "bg-amber-100 text-amber-800", gotowy: "bg-emerald-100 text-emerald-700",
  opublikowany: "bg-violet-100 text-violet-700", sprzedany: "bg-stone-200 text-stone-600", zarchiwizowany: "bg-stone-200 text-stone-500",
};

const SORTS: Record<string, { label: string; fn: (a: any, b: any) => number }> = {
  nowe: { label: "Najnowsze", fn: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) },
  symbol: { label: "Symbol rosnąco", fn: (a, b) => (parseInt(a.productId) || 0) - (parseInt(b.productId) || 0) },
  symbolDesc: { label: "Symbol malejąco", fn: (a, b) => (parseInt(b.productId) || 0) - (parseInt(a.productId) || 0) },
  nazwa: { label: "Nazwa A–Z", fn: (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pl") },
  cena: { label: "Cena malejąco", fn: (a, b) => (parseFloat(b.suggestedPrice) || 0) - (parseFloat(a.suggestedPrice) || 0) },
  kategoria: { label: "Kategoria", fn: (a, b) => String(a.category || "~").localeCompare(String(b.category || "~"), "pl") },
  stare: { label: "Najstarsze", fn: (a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) },
  nazwaDesc: { label: "Nazwa Z–A", fn: (a, b) => String(b.name || "").localeCompare(String(a.name || ""), "pl") },
  cenaAsc: { label: "Cena rosnąco", fn: (a, b) => (parseFloat(a.suggestedPrice) || 0) - (parseFloat(b.suggestedPrice) || 0) },
  kategoriaDesc: { label: "Kategoria Z–A", fn: (a, b) => String(b.category || "").localeCompare(String(a.category || ""), "pl") },
  ilosc: { label: "Ilość rosnąco", fn: (a, b) => (Number(a.quantity) || 1) - (Number(b.quantity) || 1) },
  iloscDesc: { label: "Ilość malejąco", fn: (a, b) => (Number(b.quantity) || 1) - (Number(a.quantity) || 1) },
};

const thumb = (p: any) => productPhotos(p)[0]?.src || "";
const date = (v: any) => (v ? new Date(v).toLocaleDateString("pl-PL") : "");
const catParts = (c: string) => String(c || "").split(" > ");

/** Wartości atrybutu produktu, także z wariantów (np. Kolor, Wzór). */
const attrValues = (p: any, name: string): string[] => [
  ...splitMulti(p.attributes?.[name]),
  ...(p.variants || []).map((v: any) => String(v.values?.[name] || "").trim()).filter(Boolean),
];
const norm = (x: string) => x.toLowerCase().trim();
/** Kolory do filtra: atrybut Kolor i kolory dominujące. */
const colorValues = (p: any): string[] => ["Kolor", "Kolor dominujący 1", "Kolor dominujący 2"].flatMap((n) => attrValues(p, n));

const money = (v: any) => (v === "" || v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pl-PL")} zł`);

const wariantow = (n: number) => `${n} ${n === 1 ? "wariant" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "warianty" : "wariantów"}`;

/** Pod nazwą produktu z wariantami: poszarzone „6 wariantów” i wszystkie SKU wariantów. */
function VariantSkus({ p }: { p: any }) {
  const vs: any[] = p?.variants || [];
  if (!vs.length) return null;
  const skus = vs.map((v) => String(v.sku || "").trim()).filter(Boolean);
  return (
    <div className="text-[11px] leading-snug text-stone-400" title={vs.map((v) => `${v.sku || "bez SKU"}: ${Object.values(v.values || {}).join(", ")}`).join("\n")}>
      {wariantow(vs.length)}{skus.length ? <>: <span className="font-mono">{skus.join(", ")}</span></> : null}
    </div>
  );
}

export default function Catalog() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const status = params.get("status") || "";
  const entity = params.get("podmiot") || "";
  const cat = params.get("kat") || "";
  const flag = params.get("flaga") || "";
  const where = params.get("gdzie") || "";
  const loc = params.get("lok") || "";
  const sort = params.get("sort") || "nowe";
  const color = params.get("kolor") || "";
  const pattern = params.get("wzor") || "";
  const grid = params.get("widok") === "zdjecia";
  const setParam = (k: string, v: string) => {
    const n = new URLSearchParams(params);
    if (v) n.set(k, v); else n.delete(k);
    setParams(n, { replace: true });
  };

  const { data: products, isLoading, refetch } = trpc.products.list.useQuery({});
  const { data: settings } = trpc.settings.get.useQuery();
  const [editing, setEditing] = useState<any>(null);
  const [exporting, setExporting] = useState(false);
  const del = trpc.products.delete.useMutation();
  const [delMsg, setDelMsg] = useState("");
  /** Usunięcie produktu z potwierdzeniem; Symbol wraca do puli, o ile nie jest już w Subiekcie ani na wydrukowanej etykiecie. */
  const removeProduct = async (p: any) => {
    if (!confirm(`Usunąć produkt ${p.productId} „${p.name || "bez nazwy"}”?\n\nFolder ze zdjęciami trafi do kosza na Dysku (30 dni na przywrócenie), a Symbol zwolni się, o ile nie ma go już w Subiekcie.`)) return;
    try {
      const r: any = await del.mutateAsync({ id: p.id });
      setDelMsg(r.symbolFree ? `Usunięto. Symbol ${r.symbol} jest wolny.` : `Usunięto. Symbol ${r.symbol} nadal zajęty: ${r.symbolNote}`);
      refetch();
    } catch (e) { setDelMsg("Nie usunięto: " + (e as Error).message); }
  };
  const [limit, setLimit] = useState(100);
  const [viewer, setViewer] = useState<any>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [wooMode, setWooMode] = useState<WooMode | null>(null);
  const togglePick = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** Sortowanie po kliknięciu w nagłówek kolumny (jak w WordPressie): drugie kliknięcie odwraca kierunek. */
  const sortBy = (asc: string, desc: string) => setParam("sort", sort === asc ? desc : asc);
  const SortTh = ({ label, asc, desc, className = "" }: { label: string; asc: string; desc: string; className?: string }) => (
    <th className={`p-2 ${className}`}>
      <button className="inline-flex items-center gap-0.5 hover:text-[#2271b1]" onClick={() => sortBy(asc, desc)}>
        {label}
        {sort === asc ? <ChevronUp className="w-3.5 h-3.5" /> : sort === desc ? <ChevronDown className="w-3.5 h-3.5" /> : null}
      </button>
    </th>
  );
  const locations = useMemo(
    (): string[] => [...new Set<string>((products || []).map((p: any) => String(p.location || "")).filter(Boolean))].sort(),
    [products],
  );
  const Thumb = ({ p, size }: { p: any; size: string }) =>
    thumb(p) ? (
      <button onClick={() => setViewer(p)} className="shrink-0" title="Powiększ zdjęcie">
        <img src={thumb(p)} alt="" loading="lazy" className={`${size} rounded-lg object-cover bg-stone-200 hover:ring-2 hover:ring-stone-400`} />
      </button>
    ) : (
      <Link to={`/produkt/${p.id}`} className={`${size} shrink-0 rounded-lg bg-stone-100 flex items-center justify-center`} title="Brak zdjęcia – dodaj w karcie produktu">
        <ImageOff className="w-5 h-5 text-stone-300" />
      </Link>
    );

  const mainCats = useMemo(
    (): string[] => [...new Set<string>((products || []).map((p: any) => String(p.category || "").split(" > ")[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pl")),
    [products],
  );

  const colors = useMemo(
    (): string[] => [...new Set<string>((products || []).flatMap((p: any) => colorValues(p).map(norm)))].sort((a, b) => a.localeCompare(b, "pl")),
    [products],
  );
  const patterns = useMemo(
    (): string[] => [...new Set<string>((products || []).flatMap((p: any) => attrValues(p, "Wzór").map(norm)))].sort((a, b) => a.localeCompare(b, "pl")),
    [products],
  );

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (products || [])
      .filter((p: any) => {
        if (status && p.status !== status) return false;
        if (entity && p.entity !== entity) return false;
        if (loc && (loc === "-" ? p.location : p.location !== loc)) return false;
        if (cat && !(p.category === cat || String(p.category || "").startsWith(cat + " > "))) return false;
        if (color && !colorValues(p).map(norm).includes(color)) return false;
        if (pattern && !attrValues(p, "Wzór").map(norm).includes(pattern)) return false;
        if (flag === "braki" && !p.needsReview) return false;
        if (flag === "bezGs1" && p.gtin) return false;
        if (flag === "gs1" && !p.gtin) return false;
        if (flag === "bezZdjec" && (p.packshotId || p.rawPhotos?.length || p.imageUrls?.length)) return false;
        if (flag === "bezKategorii" && p.category) return false;
        if (flag === "woo" && p.source !== "woo") return false;
        if (flag === "rejestracja" && p.source === "woo") return false;
        if (where === "eksport" && !p.exportedAt) return false;
        if (where === "bezEksportu" && p.exportedAt) return false;
        if (where === "sklep" && !p.woo && !p.wooId) return false;
        if (where === "sgtInco" && !p.inco) return false;
        if (where === "sgtOfi" && !p.ofi) return false;
        if (where === "bezSgt" && (p.inco || p.ofi)) return false;
        if (words.length) {
          const hay = [p.productId, p.name, p.ean, p.gtin, p.category, p.tags, p.origin, p.material, p.shipment?.name, p.location, p.packageNo,
            ...Object.values(p.attributes || {}), ...(p.variants || []).flatMap((v: any) => [...Object.values(v.values || {}), v.sku, v.ean, v.gtin])].join(" ").toLowerCase();
          if (!words.every((w) => hay.includes(w))) return false;
        }
        return true;
      })
      .sort(SORTS[sort]?.fn || SORTS.nowe.fn);
  }, [products, q, status, entity, cat, flag, where, sort, loc, color, pattern]);

  /** Kafelki siatki zdjęć: jeden kafelek na produkt. Produkt z wariantami = jeden kafelek rodzica (warianty są w karcie produktu). */
  const tiles = useMemo(() => {
    return list.map((p: any) => {
      const vs = (p.variants || []).filter((v: any) => v.photo);
      // przy filtrze Wzór pokazujemy zdjęcie pasującego wariantu, inaczej główne zdjęcie (albo pierwszego wariantu, gdy rodzic go nie ma)
      const vPick = (pattern && vs.find((v: any) => norm(String(v.values?.["Wzór"] || "")) === pattern)) || (!thumb(p) && vs[0]) || null;
      return {
        key: String(p.id), p,
        src: vPick ? driveThumb(vPick.photo, 300) : thumb(p),
        full: vPick ? driveLink(vPick.photo) : "",
        qty: Number(p.quantity) || 1,
      };
    });
  }, [list, pattern]);

  const totals = useMemo(() => {
    let szt = 0, zakup = 0, sprzedaz = 0;
    list.forEach((p: any) => {
      const n = Number(p.quantity) || 1;
      szt += n;
      zakup += (parseFloat(p.purchaseCost) || 0) * n;
      sprzedaz += (parseFloat(p.suggestedPrice) || 0) * n;
    });
    return { szt, zakup: Math.round(zakup), sprzedaz: Math.round(sprzedaz) };
  }, [list]);

  const statusCount = useMemo(() => {
    const n: Record<string, number> = {};
    (products || []).forEach((p: any) => { n[p.status] = (n[p.status] || 0) + 1; });
    return n;
  }, [products]);

  const anyFilter = q || status || entity || cat || flag || where || loc || color || pattern;
  const sel = "h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";

  // Link dla innej osoby do uzupełnienia danych (zgłoszenie 28)
  const [fillOpen, setFillOpen] = useState(false);
  const [fillFields, setFillFields] = useState<Set<string>>(new Set(["origin", "material", "productDimensions"]));
  const [fillTitle, setFillTitle] = useState("Uzupełnij dane produktów");
  const [fillNote, setFillNote] = useState("");
  const [fillUrl, setFillUrl] = useState("");
  const [fillErr, setFillErr] = useState("");
  const [fillBusy, setFillBusy] = useState(false);
  const FILL_FIELDS: [string, string][] = [
    ["name", "Nazwa"], ["origin", "Pochodzenie"], ["material", "Materiał"], ["productDimensions", "Wymiary produktu"],
    ["dimensions", "Wymiary do wysyłki"], ["weight", "Waga"], ["purchaseCost", "Koszt zakupu"], ["suggestedPrice", "Cena"],
    ["descriptionRaw", "Opis / uwagi"], ["usp", "Wyróżniki"], ["location", "Lokalizacja"], ["packageNo", "Nr opakowania"],
  ];
  const fillAttrs: string[] = (settings?.dictionaries || []).filter((d: any) => d.kind !== "slownik").map((d: any) => d.name);
  const createFill = async () => {
    const items = picked.size ? list.filter((p: any) => picked.has(p.id)) : list;
    setFillBusy(true); setFillErr("");
    try {
      const r: any = await api("fill.create", { title: fillTitle, note: fillNote, ids: items.map((p: any) => p.id), fields: [...fillFields] });
      setFillUrl(fillLink(r.code));
    } catch (e) { setFillErr((e as Error).message); } finally { setFillBusy(false); }
  };
  const toggleFill = (k: string) => setFillFields((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  const [updOpen, setUpdOpen] = useState(false);
  const [updGroups, setUpdGroups] = useState<Set<string>>(new Set(["opisy", "atrybuty", "zdjecia"]));
  const runUpdate = async () => {
    const items = picked.size ? list.filter((p: any) => picked.has(p.id)) : list;
    setExporting(true);
    try {
      await exportWooUpdate(items, internalNames(settings?.dictionaries), updGroups, `woocommerce-aktualizacja_${new Date().toISOString().slice(0, 10)}.csv`);
      setUpdOpen(false);
    } finally {
      setExporting(false);
    }
  };

  const [orderOpen, setOrderOpen] = useState(false);
  const pickedList = useMemo(() => list.filter((p: any) => picked.has(p.id)), [list, picked]);

  const runExport = async (items: any[]) => {
    setExporting(true);
    try {
      await exportWooWithWebp(items, internalNames(settings?.dictionaries), `woocommerce_${new Date().toISOString().slice(0, 10)}.csv`);
      refetch();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 pb-20">
      <Dialog open={fillOpen} onOpenChange={(o) => { setFillOpen(o); if (!o) setFillUrl(""); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Wyślij do uzupełnienia</DialogTitle></DialogHeader>
          {fillUrl ? (
            <div className="space-y-3 text-sm">
              <p>Link gotowy. Wyślij go osobie, która ma uzupełnić dane – nie potrzebuje konta ani tokenu. Odpowiedzi zatwierdzasz w „Do uzupełnienia” → „Z linków”.</p>
              <div className="flex gap-2">
                <input readOnly className="flex-1 h-9 rounded-md border border-stone-200 px-2 text-xs" value={fillUrl} onFocus={(e) => e.target.select()} />
                <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(fillUrl)}><Copy className="w-4 h-4 mr-1" />Kopiuj</Button>
              </div>
              <Link to="/uzupelnienia" className="text-[#2271b1] underline">Przejdź do zatwierdzania</Link>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p className="text-stone-600">{picked.size ? `Zaznaczone produkty: ${picked.size}.` : `Produkty z listy: ${list.length} (np. filtr „Z brakami”).`} Druga osoba zobaczy tylko te produkty i wybrane pola.</p>
              <div>
                <span className="text-xs text-stone-500">Tytuł</span>
                <input className="mt-1 w-full h-9 rounded-md border border-stone-200 px-2" value={fillTitle} onChange={(e) => setFillTitle(e.target.value)} />
              </div>
              <div>
                <span className="text-xs text-stone-500">Pola</span>
                <div className="grid grid-cols-2 gap-1 mt-1">
                  {FILL_FIELDS.map(([k, l]) => (
                    <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={fillFields.has(k)} onChange={() => toggleFill(k)} />{l}</label>
                  ))}
                </div>
                {fillAttrs.length > 0 && <p className="text-xs text-stone-500 mt-2">Atrybuty</p>}
                <div className="grid grid-cols-2 gap-1 mt-1">
                  {fillAttrs.map((n) => (
                    <label key={n} className="flex items-center gap-2"><input type="checkbox" checked={fillFields.has(`attr:${n}`)} onChange={() => toggleFill(`attr:${n}`)} />{n}</label>
                  ))}
                </div>
              </div>
              <div>
                <span className="text-xs text-stone-500">Wiadomość dla tej osoby (opcjonalnie)</span>
                <textarea className="mt-1 w-full rounded-md border border-stone-200 p-2" rows={2} value={fillNote} onChange={(e) => setFillNote(e.target.value)} />
              </div>
              {fillErr && <p className="text-red-600">{fillErr}</p>}
              <Button className="w-full" disabled={fillBusy || !fillFields.size || !list.length} onClick={createFill}>
                <Send className="w-4 h-4 mr-1" /> Utwórz link (ważny 30 dni)
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={updOpen} onOpenChange={setUpdOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Aktualizacja produktów w sklepie</DialogTitle></DialogHeader>
          <p className="text-sm text-stone-600">
            {picked.size ? `Zaznaczone produkty: ${picked.size}.` : `Produkty z listy: ${list.length}.`} Plik CSV ma ID z WordPressa, SKU (Symbol) i tylko wybrane kolumny.
            Produkty i warianty z importu WP sklep znajdzie po ID, więc dostaną SKU z aplikacji (także nowe). Stany i status publikacji zostają bez zmian.
          </p>
          <div className="space-y-1.5">
            {UPDATE_GROUPS.map((g) => (
              <label key={g.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={updGroups.has(g.key)} onChange={() => setUpdGroups((s) => { const n = new Set(s); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n; })} />
                {g.label}
              </label>
            ))}
          </div>
          <p className="text-xs text-stone-500">W WordPressie: Produkty → Import → wybierz plik → zaznacz „Aktualizuj istniejące produkty”. Najpierw sprawdź na jednym produkcie.</p>
          <Button disabled={exporting || !updGroups.size} onClick={runUpdate}>
            <Download className="w-4 h-4 mr-1" /> Pobierz CSV do aktualizacji
          </Button>
        </DialogContent>
      </Dialog>
      <PageHeader
        title="Katalog produktów"
        right={
          <div className="flex items-center gap-2">
            <Link to="/rejestracja" className="hidden lg:inline-flex items-center h-8 px-2.5 text-[13px] rounded border border-[#2271b1] text-[#2271b1] bg-[#f6f7f7] hover:bg-[#f0f0f1]">
              <Plus className="w-4 h-4 mr-1" /> Dodaj nowy
            </Link>
            <Button size="sm" variant="secondary"
              title={picked.size ? "Eksport tylko zaznaczonych produktów" : "Eksport wszystkich produktów z listy"}
              disabled={exporting || !list.length} onClick={() => runExport(picked.size ? list.filter((p: any) => picked.has(p.id)) : list)}>
              <Download className="w-4 h-4 mr-1" /> CSV{picked.size ? ` (${picked.size})` : ""}
            </Button>
            <Button size="sm" variant="secondary" title="CSV do aktualizacji produktów, które już są w sklepie (po SKU)"
              disabled={exporting || !list.length} onClick={() => setUpdOpen(true)}>
              <RefreshCw className="w-4 h-4 mr-1" />Aktualizuj<span className="hidden sm:inline">&nbsp;w sklepie</span>{picked.size ? ` (${picked.size})` : ""}
            </Button>
            <Button size="sm" variant="secondary" className="md:hidden" title="Pobierz z WordPressa po ID (stany, ceny, opisy…) – zaznaczone"
              disabled={!picked.size} onClick={() => setWooMode("pull")}>
              <CloudDownload className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Z WP</span>
            </Button>
            <Button size="sm" variant="secondary" className="md:hidden" title="Wyślij do WordPressa po ID (bez stanów) – zaznaczone"
              disabled={!picked.size} onClick={() => setWooMode("push")}>
              <CloudUpload className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Do WP</span>
            </Button>
            <Button size="sm" variant="secondary" className="md:hidden" title="Edycja masowa zaznaczonych (jak „Edycja zbiorcza” w WordPressie)"
              disabled={!picked.size} onClick={() => setBulkOpen(true)}>
              <Layers className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Edytuj masowo</span>{picked.size ? ` (${picked.size})` : ""}
            </Button>
            <Button size="sm" variant="secondary" title="Zlecenie do Magazynu: przeniesienie do OFI (PZ pod umowę paczki) albo przyjęcie w INCO – tylko zaznaczone"
              disabled={!picked.size} onClick={() => setOrderOpen(true)}>
              <Warehouse className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Do Magazynu</span>{picked.size ? ` (${picked.size})` : ""}
            </Button>
            <Button size="sm" variant="secondary" title="Link dla innej osoby do uzupełnienia danych (zaznaczone albo cała lista)"
              disabled={!list.length} onClick={() => setFillOpen(true)}>
              <Send className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Do uzupełnienia</span>
            </Button>
          </div>
        }
      />
      <main className="max-w-6xl lg:max-w-none mx-auto p-4 space-y-3">
        {delMsg && <p className="text-sm bg-white border border-stone-200 rounded px-3 py-2 flex justify-between gap-2">{delMsg}<button onClick={() => setDelMsg("")}><X className="w-4 h-4" /></button></p>}
        {/* Zakładki statusów z licznikami, jak „Wszystkie | Opublikowane | Szkice” w WordPressie (komputer) */}
        <ul className="hidden lg:flex flex-wrap gap-x-1 text-[13px] text-[#646970]">
          {[["", "Wszystkie", products?.length ?? 0] as const, ...PRODUCT_STATUSES.map((st) => [st, STATUS_LABEL[st], statusCount[st] || 0] as const)]
            .filter(([st, , n]) => !st || n > 0)
            .map(([st, label, n], i) => (
              <li key={st || "all"}>
                {i > 0 && <span className="mr-1">|</span>}
                <button onClick={() => setParam("status", st)}
                  className={status === st ? "font-semibold text-[#1d2327]" : "text-[#2271b1] hover:text-[#135e96]"}>
                  {label} <span className="text-[#50575e] font-normal">({n})</span>
                </button>
              </li>
            ))}
        </ul>

        {/* Szukaj i filtry */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <Input className="pl-9 bg-white" placeholder="Szukaj: Symbol, nazwa, EAN, kategoria, kolor, plemię…" value={q} onChange={(e) => setParam("q", e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={sel} value={status} onChange={(e) => setParam("status", e.target.value)}>
            <option value="">Każdy status</option>
            {PRODUCT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select className={sel} value={cat} onChange={(e) => setParam("kat", e.target.value)}>
            <option value="">Każda kategoria</option>
            {mainCats.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className={sel} value={entity} onChange={(e) => setParam("podmiot", e.target.value)}>
            <option value="">OFI i INCO</option>
            <option>OFI</option>
            <option>INCO</option>
          </select>
          <select className={sel} value={where} onChange={(e) => setParam("gdzie", e.target.value)} title="Gdzie produkt już jest">
            <option value="">WP i Subiekt – wszystkie</option>
            <option value="eksport">Wyeksportowane do WP (CSV)</option>
            <option value="bezEksportu">Jeszcze nie eksportowane</option>
            <option value="sklep">Są w sklepie WP</option>
            <option value="sgtOfi">Są w Subiekcie OFI</option>
            <option value="sgtInco">Są w Subiekcie INCO</option>
            <option value="bezSgt">Nie ma w Subiekcie</option>
          </select>
          <select className={sel} value={loc} onChange={(e) => setParam("lok", e.target.value)}>
            <option value="">Każda lokalizacja</option>
            {locations.map((l) => <option key={l}>{l}</option>)}
            <option value="-">Bez lokalizacji</option>
          </select>
          <select className={sel} value={flag} onChange={(e) => setParam("flaga", e.target.value)}>
            <option value="">Wszystkie</option>
            <option value="braki">Z brakami</option>
            <option value="bezKategorii">Bez kategorii</option>
            <option value="bezZdjec">Bez zdjęć</option>
            <option value="gs1">Z kodem GS1</option>
            <option value="bezGs1">Bez kodu GS1</option>
            <option value="rejestracja">Z rejestracji</option>
            <option value="woo">Z importu WooCommerce</option>
          </select>
          {colors.length > 0 && (
            <select className={sel} value={color} onChange={(e) => setParam("kolor", e.target.value)}>
              <option value="">Każdy kolor</option>
              {colors.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
          {patterns.length > 0 && (
            <select className={sel} value={pattern} onChange={(e) => setParam("wzor", e.target.value)}>
              <option value="">Każdy wzór</option>
              {patterns.map((c) => <option key={c}>{c}</option>)}
            </select>
          )}
          <select className={sel} value={sort} onChange={(e) => setParam("sort", e.target.value)}>
            {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
          <Button size="sm" variant={grid ? "default" : "outline"} onClick={() => setParam("widok", grid ? "" : "zdjecia")}
            title={grid ? "Widok listy" : "Same zdjęcia – szybkie sprawdzenie, czy produkt już jest"}>
            {grid ? <><List className="w-4 h-4 mr-1" /> Lista</> : <><LayoutGrid className="w-4 h-4 mr-1" /> Zdjęcia</>}
          </Button>
          {anyFilter && (
            <Button size="sm" variant="ghost" onClick={() => setParams(grid ? { widok: "zdjecia" } : {}, { replace: true })}>
              <X className="w-4 h-4 mr-1" /> Wyczyść
            </Button>
          )}
        </div>

        <p className="text-sm text-stone-600">
          {isLoading ? "Wczytuję…" : <>
            <b>{list.length}</b> produktów · {totals.szt} szt. · zakup {totals.zakup.toLocaleString("pl-PL")} zł · sprzedaż {totals.sprzedaz.toLocaleString("pl-PL")} zł
          </>}
        </p>

        {/* Siatka zdjęć – szybkie sprawdzenie przy dostawie, czy taki produkt już jest */}
        {grid && (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
            {tiles.slice(0, limit).map((t) => (
              <div key={t.key} className="bg-white rounded-lg overflow-hidden shadow-sm">
                {t.src ? (
                  <button className="block w-full" onClick={() => (t.full ? window.open(t.full, "_blank") : setViewer(t.p))} title="Powiększ">
                    <img src={t.src} alt="" loading="lazy" className="w-full aspect-square object-cover bg-stone-200" />
                  </button>
                ) : (
                  <Link to={`/produkt/${t.p.id}`} className="w-full aspect-square bg-stone-100 flex items-center justify-center"><ImageOff className="w-6 h-6 text-stone-300" /></Link>
                )}
                <Link to={`/produkt/${t.p.id}`} className="block px-1.5 py-1 text-[11px] leading-tight hover:bg-stone-50">
                  <span className="font-mono font-semibold">{parentWithoutCodes(t.p) ? "" : t.p.productId}</span>{parentWithoutCodes(t.p) ? "" : " · "}{t.qty} szt.
                  <div className="text-stone-700 line-clamp-2">{t.p.name || "bez nazwy"}</div>
                  <VariantSkus p={t.p} />
                </Link>
              </div>
            ))}
          </div>
        )}

        {/* Tabela (komputer) – układ jak zakładka Produkty w starym Menedżerze */}
        {picked.size > 0 && !grid && (
          <div className="hidden md:flex items-center gap-3 text-sm bg-white border border-[#c3c4c7] px-3 py-2">
            <span>Zaznaczono: <b>{picked.size}</b></span>
            <Button size="sm" variant="outline" disabled={exporting} onClick={() => runExport(list.filter((p: any) => picked.has(p.id)))}>
              <Download className="w-4 h-4 mr-1" /> Eksportuj zaznaczone do CSV
            </Button>
            <Button size="sm" variant="outline" onClick={() => setOrderOpen(true)}>
              <Warehouse className="w-4 h-4 mr-1" /> Zleć do Magazynu
            </Button>
            <Button size="sm" variant="outline" onClick={() => setBulkOpen(true)}>
              <Layers className="w-4 h-4 mr-1" /> Edytuj masowo
            </Button>
            <Button size="sm" variant="outline" onClick={() => setWooMode("pull")}>
              <CloudDownload className="w-4 h-4 mr-1" /> Pobierz z WP
            </Button>
            <Button size="sm" variant="outline" onClick={() => setWooMode("push")}>
              <CloudUpload className="w-4 h-4 mr-1" /> Wyślij do WP
            </Button>
            <button className="text-[#2271b1] underline" onClick={() => setPicked(new Set())}>Odznacz</button>
          </div>
        )}
        <Card className={`bg-white hidden ${grid ? "" : "md:block"} overflow-x-auto p-0 rounded-none border-[#c3c4c7] shadow-sm`}>
          <table className="w-full text-sm">
            <thead className="text-[#2c3338] text-[13px] border-b border-[#c3c4c7]">
              <tr>
                <th className="p-2 w-8">
                  <input type="checkbox" aria-label="Zaznacz wszystkie"
                    checked={list.length > 0 && list.slice(0, limit).every((p: any) => picked.has(p.id))}
                    onChange={(e) => setPicked(e.target.checked ? new Set(list.slice(0, limit).map((p: any) => p.id)) : new Set())} />
                </th>
                <th className="p-2 text-left">Zdjęcie</th>
                <SortTh label="Symbol" asc="symbol" desc="symbolDesc" className="text-left" />
                <SortTh label="Nazwa" asc="nazwa" desc="nazwaDesc" className="text-left" />
                <SortTh label="Kategoria" asc="kategoria" desc="kategoriaDesc" className="text-left" />
                <SortTh label="Ilość" asc="ilosc" desc="iloscDesc" className="text-right" />
                <th className="p-2 text-left font-normal">EAN / GS1</th>
                <SortTh label="Cena" asc="cenaAsc" desc="cena" className="text-right" />
                <th className="p-2 text-left font-normal">Status</th>
                <th className="p-2 text-left font-normal">Miejsce</th>
                <SortTh label="Dodano" asc="stare" desc="nowe" className="text-left" />
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((p: any, i: number) => {
                const c = catParts(p.category);
                return (
                  <tr key={p.id} className={`group border-t border-[#f0f0f1] hover:bg-[#f6f7f7] align-top ${picked.has(p.id) ? "bg-[#f0f6fc]" : i % 2 ? "" : "bg-[#f9f9f9]"}`}>
                    <td className="p-2 pt-3"><input type="checkbox" aria-label="Zaznacz" checked={picked.has(p.id)} onChange={() => togglePick(p.id)} /></td>
                    <td className="p-2"><Thumb p={p} size="w-14 h-14" /></td>
                    <td className="p-2 font-mono font-semibold whitespace-nowrap">
                      <Link to={`/produkt/${p.id}`} className="hover:underline">{p.productId}</Link>
                      <div className="text-[10px] font-normal text-stone-400">{p.entity}</div>
                      <WhereBadges p={p} />
                    </td>
                    <td className="p-2 max-w-xs">
                      <Link to={`/produkt/${p.id}`} className="font-semibold text-[#2271b1] hover:text-[#135e96]">{p.name || <span className="text-stone-400">bez nazwy</span>}</Link>
                      <VariantSkus p={p} />
                      {/* Akcje pod nazwą po najechaniu, jak w WordPressie */}
                      <div className="text-[12px] text-[#2271b1] opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex gap-1 mt-0.5">
                        <button className="hover:text-[#135e96]" onClick={() => setEditing(p)}>Edytuj</button>
                        <span className="text-stone-300">|</span>
                        <Link className="hover:text-[#135e96]" to={`/produkt/${p.id}`}>Podgląd</Link>
                        {thumb(p) && <><span className="text-stone-300">|</span><button className="hover:text-[#135e96]" onClick={() => setViewer(p)}>Zdjęcia</button></>}
                        {p.driveFolderId && <><span className="text-stone-300">|</span><a className="hover:text-[#135e96]" href={driveLink(p.driveFolderId, true)} target="_blank" rel="noreferrer">Dysk</a></>}
                        <span className="text-stone-300">|</span>
                        <button className="text-[#b32d2e] hover:text-red-800" onClick={() => removeProduct(p)}>Usuń</button>
                      </div>
                    </td>
                    <td className="p-2 text-xs">
                      {p.category ? <><div className="font-medium">{c[0]}</div><div className="text-stone-500">{c.slice(1).join(" › ")}</div></>
                        : <span className="text-amber-600">bez kategorii</span>}
                    </td>
                    <td className="p-2 text-right">
                      {p.quantity || 1}
                      {p.woo && <div className={`text-[11px] ${p.woo.q > 0 || p.woo.s === "instock" ? "text-emerald-700" : "text-red-600"}`} title="Stan w sklepie WooCommerce">sklep: {p.woo.q ?? (p.woo.s === "instock" ? "jest" : "brak")}</div>}
                      {p.inco && <div className="text-[11px] text-stone-500" title="Stan INCO z arkusza Magazyn">INCO: {p.inco.q ?? "—"}</div>}
                    </td>
                    <td className="p-2 text-xs font-mono text-stone-500">
                      {parentWithoutCodes(p) ? <div className="text-sky-800 font-sans" title="Kody mają warianty">{p.variants.length} wariantów</div>
                        : p.ean && <div title="EAN wewnętrzny">{p.ean}</div>}
                      {p.gtin && <div className="text-emerald-700" title="GS1">{p.gtin}</div>}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      <div className="font-medium">{money(p.suggestedPrice)}</div>
                      {p.purchaseCost !== "" && p.purchaseCost !== undefined && (
                        <div className="text-[11px] text-stone-500">zakup {money(p.purchaseCost)}{p.marginPercent ? ` · ${Math.round(p.marginPercent)}%` : ""}</div>
                      )}
                    </td>
                    <td className="p-2"><span className={`px-2 py-0.5 rounded-full text-xs whitespace-nowrap ${STATUS_COLOR[p.status] || ""}`}>{STATUS_LABEL[p.status] || p.status}</span></td>
                    <td className="p-2 text-xs">{p.location}<div className="text-stone-500">{p.packageNo}</div></td>
                    <td className="p-2 text-xs text-stone-500 whitespace-nowrap">{date(p.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>

        {/* Lista (telefon) */}
        <div className={`${grid ? "hidden" : "md:hidden"} space-y-2`}>
          {list.slice(0, limit).map((p: any) => (
            <Card key={p.id} className="bg-white py-0">
              <CardContent className="p-3 flex gap-3 items-center">
                <Thumb p={p} size="w-20 h-20" />
                <Link to={`/produkt/${p.id}`} className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{p.productId}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${STATUS_COLOR[p.status] || ""}`}>{STATUS_LABEL[p.status] || p.status}</span>
                    {p.gtin && <span className="text-[10px] text-emerald-700">GS1</span>}
                    <span className="text-[10px] text-stone-400">{p.entity}</span>
                  </div>
                  <WhereBadges p={p} />
                  <div className="font-medium text-stone-900 leading-snug line-clamp-2">{p.name || "bez nazwy"}</div>
                  <VariantSkus p={p} />
                  <div className="text-xs text-stone-500 truncate">{catParts(p.category).slice(-2).join(" › ") || "bez kategorii"}</div>
                  <div className="text-xs text-stone-700">
                    {money(p.suggestedPrice)} · {p.quantity || 1} szt.{p.location ? ` · ${p.location}` : ""}{p.packageNo ? ` / ${p.packageNo}` : ""}
                  </div>
                </Link>
                <div className="flex flex-col">
                  <Button size="icon" variant="ghost" onClick={() => setEditing(p)}><Pencil className="w-4 h-4" /></Button>
                  <Button size="icon" variant="ghost" className="text-red-600" onClick={() => removeProduct(p)} aria-label="Usuń"><Trash2 className="w-4 h-4" /></Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {(grid ? tiles.length : list.length) > limit && (
          <Button variant="outline" className="w-full" onClick={() => setLimit(limit + 200)}>Pokaż więcej ({(grid ? tiles.length : list.length) - limit})</Button>
        )}
        {!isLoading && !list.length && <p className="text-center text-stone-500 py-8">Nic nie pasuje do filtrów.</p>}
      </main>
      {/* „+” nad przyciskiem zgłoszeń – dodanie nowego produktu (telefon) */}
      <Link to="/rejestracja" aria-label="Dodaj produkt"
        className="lg:hidden fixed right-3 bottom-[8.5rem] z-40 w-11 h-11 rounded-full bg-stone-900 text-white shadow-lg flex items-center justify-center">
        <Plus className="w-5 h-5" />
      </Link>
      {viewer && <PhotoViewer photos={productPhotos(viewer)} title={`${viewer.productId} · ${viewer.name || ""}`} onClose={() => setViewer(null)} />}
      <ProductEditDialog product={editing} onClose={() => setEditing(null)} onSaved={() => refetch()} />
      <WooProductsDialog mode={wooMode} products={pickedList} onClose={() => setWooMode(null)} onDone={() => refetch()} />
      <BulkEditDialog products={pickedList} open={bulkOpen} onClose={() => setBulkOpen(false)} onDone={() => refetch()}
        categories={settings?.categories?.length ? settings.categories : [...DEFAULT_CATEGORIES]} dicts={settings?.dictionaries || []} />
      <MagazynOrderDialog products={pickedList} open={orderOpen} onClose={() => setOrderOpen(false)} onDone={() => { setPicked(new Set()); refetch(); }} />
    </div>
  );
}

/**
 * Gdzie produkt już jest (prośba Dariusza 15.12): zawsze dwa znaczniki – „SGT” (niebieski, gdy jest w Subiekcie OFI
 * albo zlecenie w Magazynie ma status „W Subiekcie”) i „WP” (fioletowy po eksporcie CSV albo gdy jest w sklepie); szare = jeszcze nie.
 * Obok: SGT INCO (stan w Subiekcie INCO) i status zlecenia w Magazynie.
 */
function WhereBadges({ p }: { p: any }) {
  const b = (on: boolean, label: string, title: string, cls: string) =>
    <span title={title} className={`px-1 rounded text-[9px] font-sans font-medium ${on ? cls : "bg-stone-100 text-stone-400"}`}>{label}</span>;
  const z = p.zlec || (p.zlecVar ? Object.values(p.zlecVar)[0] : null) as any;
  const sgt = readyForShop(p);
  const wp = !!(p.exportedAt || p.woo || p.wooId); // wooId = produkt z importu WP albo połączony z nim
  return (
    <div className="flex flex-wrap gap-0.5 mt-0.5">
      {b(sgt, "SGT", sgt ? "Jest w Subiekcie OFI" : "Jeszcze nie ma go w Subiekcie OFI", "bg-blue-100 text-blue-800")}
      {b(wp, "WP", p.woo || p.wooId ? `Jest w sklepie WordPress${p.wooId ? ` (ID ${p.wooId})` : ""}` : p.exportedAt ? `Wyeksportowany do WP ${String(p.exportedAt).slice(0, 10)}` : "Jeszcze nie wyeksportowany do WP", "bg-violet-100 text-violet-800")}
      {p.inco && b(true, "SGT INCO", "Jest w Subiekcie INCO (karta ST_INCO w Magazynie)", "bg-amber-100 text-amber-800")}
      {z && b(true, `MAG: ${z.st}`, `Zlecenie ${z.id} (${z.ruch}) w Magazynie: ${z.st}${z.done !== null ? `, wykonano ${z.done} z ${z.q}` : ""}${z.uw ? ` – ${z.uw}` : ""}`, ZLEC_STATUS_COLOR[z.st] || "bg-stone-100 text-stone-700")}
    </div>
  );
}
