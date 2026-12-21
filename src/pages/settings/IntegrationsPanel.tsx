import { useState } from "react";
import { CheckCircle2, XCircle, Loader2, ExternalLink, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { queryClient, trpc } from "@/providers/trpc";

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Field { key: string; label: string; secret?: boolean; hint?: string; multiline?: boolean }
interface Service { id: string; name: string; what: string; fields: Field[]; link?: string; linkLabel?: string; keyUrl?: string }

const SERVICES: Service[] = [
  {
    id: "anthropic", name: "Anthropic Claude – dane i opisy", what: "Wyciąga dane z głosówki, uzupełnia atrybuty i pisze opisy do sklepu, FB i IG.",
    keyUrl: "https://console.anthropic.com/settings/keys",
    fields: [
      { key: "ANTHROPIC_KEY", label: "Klucz API (sk-ant-…)", secret: true },
      { key: "MODEL_EKSTRAKCJA", label: "Model do rozkładania tekstu/głosówki na pola", hint: "claude-haiku-5-5 (szybki i tani); trudniejsze opisy: claude-sonnet-5-5" },
      { key: "MODEL_TEKST", label: "Model do opisów WordPress, FB i IG", hint: "claude-sonnet-5-5 (lepszy język); taniej: claude-haiku-5-5" },
    ],
  },
  {
    id: "photoroom", name: "Photoroom – zdjęcia produktów",
    what: "Packshot na białym tle (domyślnie lewitacja) i zbliżenia na cechę ze wskazówki. Claude najpierw ogląda zdjęcie: gdy produkt trzyma dłoń, Photoroom wycina sam produkt. Produkt nie jest przerysowywany – poza stylem ai. 1 zdjęcie = 1 wywołanie API Plus (ok. 0,10 USD).",
    keyUrl: "https://app.photoroom.com/api-dashboard",
    fields: [
      { key: "PHOTOROOM_KEY", label: "Klucz API", secret: true, hint: "Do pracy klucz produkcyjny sk_pr_…; sandbox_… jest darmowy, ale daje znak wodny" },
      { key: "PHOTOROOM_AUTO", label: "Packshot automatycznie po dodaniu", hint: "nie (domyślnie) = packshot tylko przyciskiem „packshot” przy zdjęciu; tak = aplikacja robi go sama z pierwszego zdjęcia" },
      { key: "PHOTOROOM_STYL", label: "Styl packshotu", hint: "lewitacja (domyślnie), auto = według kategorii (poniżej), albo na stałe: bialy, lezacy, stojacy, bez_cienia, ai" },
      { key: "PHOTOROOM_STYLE_KATEGORII", label: "Styl dla kategorii", multiline: true, hint: "Działa, gdy styl = auto. Jedna linia: początek ścieżki kategorii = styl. Wygrywa najdłuższy pasujący; * = wszystko inne." },
      { key: "PHOTOROOM_ANALIZA", label: "Analiza zdjęcia przez Claude", hint: "tak (domyślnie) = usuwa dłoń i czyta wskazówkę do zdjęcia; nie = wyłączone. Wymaga klucza Anthropic." },
      { key: "PHOTOROOM_TLO", label: "Kolor tła (HEX)", hint: "FFFFFF = czysta biel (wymóg Google Shopping i Allegro)" },
      { key: "PHOTOROOM_MARGINES", label: "Margines wokół produktu", hint: "Puste = ze stylu (10–15%). 0.1 = 10%" },
      { key: "PHOTOROOM_ROZMIAR", label: "Rozmiar zdjęcia", hint: "2000x2000 = kwadrat do sklepu (zoom w WooCommerce)" },
      { key: "PHOTOROOM_FORMAT", label: "Format pliku", hint: "jpeg (mniejsze pliki, szybszy sklep) albo png" },
      { key: "PHOTOROOM_SWIATLO", label: "Poprawa światła", hint: "brak albo zachowaj_kolory (AI wyrównuje światło bez zmiany barw – do ciemnych zdjęć)" },
      { key: "PHOTOROOM_PROMPT", label: "Prompt – styl ai", multiline: true, hint: "Po angielsku. Styl ai przerysowuje produkt (1024 px) – tylko do testów i grafik do social mediów." },
    ],
  },
  {
    id: "woo", name: "WooCommerce – kategorie i atrybuty", what: "Pobiera ze sklepu kategorie i atrybuty (przycisk „Aktualizuj ze sklepu” w Kategoriach i w Słownikach). Do odczytu wystarczy klucz Read, a do wysyłania i zmian nazw potrzebny jest Read/Write. Produktów aplikacja w sklepie nie zmienia.",
    keyUrl: "https://oneriver.pl/wp-admin/admin.php?page=wc-settings&tab=advanced&section=keys",
    fields: [
      { key: "WOO_URL", label: "Adres sklepu", hint: "domyślnie https://oneriver.pl" },
      { key: "WOO_KEY", label: "Consumer key (ck_…), uprawnienie Read", secret: true },
      { key: "WOO_SECRET", label: "Consumer secret (cs_…)", secret: true },
      { key: "WOO_ZAPIS", label: "Przenoś zmiany nazw do sklepu", hint: "tak (domyślnie) = zmiana nazwy kategorii, atrybutu albo wartości w aplikacji zmienia ją też w sklepie (klucz Odczyt/Zapis); nie = tylko w aplikacji" },
    ],
  },
  {
    id: "woo-stany", name: "Stany – sklep (OFI) i Magazyn (INCO), tylko odczyt", what: "OFI: osobny klucz WooCommerce z uprawnieniem Odczyt, a skrypt pobiera SKU i stany (z wariantami) do karty STANY_WOO. INCO: skrypt czyta Stan_Lacznie, rezerwacje i lokalizację z karty ST_INCO arkusza Magazyn do karty STANY_INCO. Wszystko dzieje się w tle, aplikacja czyta gotowe karty, więc nie zwalnia. Nic nie jest zapisywane w sklepie ani w Magazynie.",
    keyUrl: "https://oneriver.pl/wp-admin/admin.php?page=wc-settings&tab=advanced&section=keys",
    fields: [
      { key: "WOO_STANY_KEY", label: "Consumer key (ck_…), uprawnienie Odczyt", secret: true },
      { key: "WOO_STANY_SECRET", label: "Consumer secret (cs_…)", secret: true },
    ],
  },
  {
    id: "finanse", name: "Finanse – koszty zakupów i paczek", what: "Przycisk „Wyślij do Finansów” w paczce zapisuje transport i zakupy (zgrupowane po dniu i miejscu zakupu) jako wydatki w karcie TRANSAKCJE aplikacji Finanse. Ponowna wysyłka nadpisuje te same pozycje. Token najlepiej osobny, np. użytkownik „Manager Products”.",
    fields: [
      { key: "FINANSE_URL", label: "Adres API Finansów (…/exec)", hint: "Ten sam, który jest w Ustawieniach aplikacji Finanse" },
      { key: "FINANSE_TOKEN", label: "Token API Finansów", secret: true },
      { key: "FINANSE_KONTO", label: "Konto (nazwa jak w Finansach)", hint: "Puste = „bez ruchu na koncie”; z kontem = „oczekuje na wyciąg”" },
      { key: "FINANSE_PODMIOT", label: "Podmiot", hint: "np. OFI albo INCO, jak w Finansach (puste = bez podmiotu)" },
      { key: "FINANSE_KATEGORIA_ZAKUP", label: "Kategoria zakupów", hint: "domyślnie Towar i zakupy" },
      { key: "FINANSE_KATEGORIA_TRANSPORT", label: "Kategoria transportu", hint: "domyślnie Wysyłki" },
    ],
  },
  { id: "drive", name: "Google Drive – pliki", what: "Katalog produktów / Kategoria główna / Kategoria / Podkategoria / <Symbol> <nazwa> – zdjęcia, głosówki i packshoty. Zmiana kategorii przenosi folder. Zdjęcia usunięte albo dodane w folderze na Dysku aplikacja zauważa przy otwarciu produktu i co 15 minut.", fields: [], link: "folder", linkLabel: "Otwórz folder" },
  { id: "arkusz", name: "Arkusz Manager Products", what: "Baza produktów, dostaw, słowników i zgłoszeń.", fields: [], link: "arkusz", linkLabel: "Otwórz arkusz" },
  {
    id: "magazyn", name: "Arkusz Magazyn OneRiver", what: "Zajęte Symbole w ST_OFI (numeracja tylko z magazynu OFI) i kolejka druku etykiet DRUK_KOLEJKA.",
    fields: [
      { key: "MAGAZYN_ARKUSZ_ID", label: "Id albo adres arkusza magazynu", hint: "Można wkleić cały adres. Puste (Zapisz bez wpisywania) = Magazyn_OneRiver_Nowa_Struktura" },
      { key: "SYMBOL_OD", label: "Nadawaj Symbole od numeru", hint: "Gdy generator na Macu wydał numery, których nie ma jeszcze w Subiekcie – wpisz najwyższy z nich + 1" },
    ],
    link: "magazyn", linkLabel: "Otwórz magazyn",
  },
];

function FieldRow({ f, current, def }: { f: Field; current: string; def?: string }) {
  const [v, setV] = useState("");
  const [edit, setEdit] = useState(false);
  const set = trpc.integrations.set.useMutation();
  const shown = current || (def ? `domyślnie: ${def}` : "");
  const submit = async (value: string) => {
    await set.mutateAsync({ key: f.key, value });
    setV("");
    setEdit(false);
  };
  return (
    <div>
      <Label className="text-xs text-stone-500">{f.label}</Label>
      {!edit ? (
        <div className="flex items-center gap-2 mt-1">
          <span className={`flex-1 text-sm ${f.multiline ? "whitespace-pre-wrap line-clamp-4" : "font-mono truncate"} ${current ? "" : "text-stone-400"}`}>{shown || "nie ustawiono"}</span>
          <Button size="sm" variant="outline" onClick={() => { setV(f.multiline ? current || def || "" : ""); setEdit(true); }}>{current ? "Zmień" : "Ustaw"}</Button>
          {current && f.secret && (
            <Button size="sm" variant="ghost" className="text-red-600" disabled={set.isPending}
              onClick={() => confirm("Usunąć klucz?") && submit("")}>Usuń</Button>
          )}
        </div>
      ) : (
        <div className={`flex gap-2 mt-1 ${f.multiline ? "flex-col" : ""}`}>
          {f.multiline
            ? <Textarea rows={6} value={v} onChange={(e) => setV(e.target.value)} placeholder={f.hint} />
            : <Input type={f.secret ? "password" : "text"} autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder={f.hint} />}
          <div className="flex gap-2">
          <Button size="sm" disabled={set.isPending} onClick={() => submit(v)}>{set.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Zapisz"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>Anuluj</Button>
          {f.multiline && current && <Button size="sm" variant="ghost" disabled={set.isPending} onClick={() => submit("")}>Przywróć domyślny</Button>}
          </div>
        </div>
      )}
      {f.hint && !edit && <p className="text-[11px] text-stone-400 mt-0.5">{f.hint}</p>}
      {set.error && <p className="text-xs text-red-600">{String(set.error.message)}</p>}
    </div>
  );
}

function ReorganizeButton() {
  const [st, setSt] = useState<string>("");
  const run = async () => {
    if (!confirm("Przenieść foldery wszystkich produktów do układu Katalog produktów / kategorie / Symbol?")) return;
    setSt("Porządkuję… (może potrwać kilka minut)");
    try {
      const r: any = await api("drive.reorganize", {});
      setSt(`Gotowe: ${r.moved} folderów na miejscu${r.errors ? `, błędy: ${r.errors}` : ""}${r.remaining ? `, zostało ${r.remaining} – kliknij jeszcze raz` : ""}.`);
    } catch (e) {
      setSt("Błąd: " + (e as Error).message);
    }
  };
  return (
    <div className="text-sm">
      <Button size="sm" variant="outline" onClick={run} disabled={st.startsWith("Porządkuję")}>Uporządkuj foldery produktów</Button>
      {st && <p className="text-xs text-stone-600 mt-1">{st}</p>}
    </div>
  );
}

function StockSyncPanel() {
  const { data, refetch } = trpc.woo.stockState.useQuery();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async (input: any) => {
    setBusy(true); setMsg("");
    try {
      const r: any = await api("woo.syncStock", input);
      setMsg(r.schedule ? "Zapisano harmonogram." : [
        r.woo ? `Sklep (OFI): ${r.woo.products} produktów (${r.woo.seconds} s)` : r.wooError ? `Sklep: ${r.wooError}` : "",
        r.inco ? `Magazyn (INCO): ${r.inco.products} pozycji` : r.incoError ? `Magazyn: ${r.incoError}` : "",
      ].filter(Boolean).join(" · "));
      await refetch();
      await queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("products") });
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  if (!data) return null;
  return (
    <div className="text-sm space-y-2 border-t border-stone-100 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-stone-500">Pobieraj w tle:</span>
        <select className="h-8 rounded border border-stone-200 bg-white px-2" value={data.schedule} disabled={busy}
          onChange={(e) => run({ schedule: e.target.value })}>
          <option value="nie">wyłączone</option>
          <option value="1">co godzinę</option>
          <option value="6">co 6 godzin</option>
          <option value="24">raz dziennie (rano)</option>
        </select>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run({})}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : null} Pobierz teraz
        </Button>
      </div>
      <p className="text-xs text-stone-500">
        Sklep: {data.last ? new Date(data.last).toLocaleString("pl-PL") : "jeszcze nie"}{!data.key ? " (brak klucza)" : ""} · Magazyn INCO: {data.inco ? new Date(data.inco).toLocaleString("pl-PL") : "jeszcze nie"}{data.schedule !== "nie" && !data.trigger ? " · wyzwalacz nie działa – wybierz harmonogram jeszcze raz" : ""}
      </p>
      {msg && <p className="text-xs text-stone-700">{msg}</p>}
    </div>
  );
}

export default function IntegrationsPanel() {
  const { data, error } = trpc.integrations.state.useQuery();
  const [tests, setTests] = useState<Record<string, { ok: boolean; msg: string } | "busy">>({});

  const test = async (id: string) => {
    setTests((t) => ({ ...t, [id]: "busy" }));
    try {
      const r: any = await api("integrations.test", { service: id });
      setTests((t) => ({ ...t, [id]: { ok: true, msg: `${r.message} (${(r.ms / 1000).toFixed(1)} s)` } }));
    } catch (e) {
      setTests((t) => ({ ...t, [id]: { ok: false, msg: (e as Error).message } }));
    }
  };

  if (error) return <p className="text-sm text-red-600 p-4">{String(error.message)}. Jeśli pisze „Nieznana akcja”, wklej nowy Kod.gs i wdróż nową wersję.</p>;
  if (!data) return <p className="text-sm text-stone-500 p-4">Wczytuję…</p>;

  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">
        Klucze zapisują się we Właściwościach skryptu na Twoim koncie Google, aplikacja widzi tylko 4 ostatnie znaki.
        Po ustawieniu kliknij „Testuj”.
      </p>
      <Card className="bg-white">
        <CardContent className="p-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
          <span className="flex items-center gap-1">
            {data.triggerOk ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-red-500" />}
            Automat AI co minutę {data.triggerOk ? "działa" : "nie działa – uruchom instaluj"}
          </span>
          <span>Ostatni nadany Symbol: <b>{data.lastSymbol || "—"}</b></span>
          <span>Następny Symbol: <b>{data.nextSymbol ?? "?"}</b></span>
        </CardContent>
      </Card>
      {SERVICES.map((s) => {
        const t = tests[s.id];
        const link = s.link ? data.links?.[s.link] : "";
        return (
          <Card key={s.id} className="bg-white">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{s.name}</p>
                  <p className="text-xs text-stone-500">{s.what}</p>
                </div>
                <Button size="sm" variant="outline" disabled={t === "busy"} onClick={() => test(s.id)}>
                  {t === "busy" ? <Loader2 className="w-4 h-4 animate-spin" /> : <><PlugZap className="w-4 h-4 mr-1" /> Testuj</>}
                </Button>
              </div>
              {s.fields.map((f) => <FieldRow key={f.key} f={f} current={data.values?.[f.key] || ""} def={data.defaults?.[f.key]} />)}
              {s.id === "drive" && <ReorganizeButton />}
              {s.id === "woo-stany" && <StockSyncPanel />}
              <div className="flex flex-wrap gap-3 text-xs">
                {link && <a className="underline text-stone-600 inline-flex items-center gap-1" href={link} target="_blank" rel="noreferrer">{s.linkLabel} <ExternalLink className="w-3 h-3" /></a>}
                {s.keyUrl && <a className="underline text-stone-600 inline-flex items-center gap-1" href={s.keyUrl} target="_blank" rel="noreferrer">Gdzie wziąć klucz <ExternalLink className="w-3 h-3" /></a>}
              </div>
              {t && t !== "busy" && (
                <p className={`text-sm flex items-start gap-2 ${t.ok ? "text-emerald-700" : "text-red-600"}`}>
                  {t.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
                  <span>{t.msg.split(/(https:\/\/\S+)/).map((x, i) => x.startsWith("https://") ? <a key={i} href={x} target="_blank" rel="noreferrer" className="underline">otwórz plik</a> : x)}</span>
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
