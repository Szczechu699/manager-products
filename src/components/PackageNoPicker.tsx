import { useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, X } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Konfigurator numeru opakowania – jak spis z telefonu w aplikacji Magazyn.
 * Numer składa się z członów, np. SC + 9 + „/” + 2 = „SC9/2”, TOR + 1 = „TOR1”.
 * Człony i ich wartości są wspólne dla wszystkich (USTAWIENIA → KONFIGURATOR_OPAKOWAN),
 * każdy może dopisać nową wartość albo nowy człon.
 */
export interface Segment { name: string; sep: string; values: string[] }

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));

const DEFAULT_SEGMENTS: Segment[] = [
  { name: "Strefa", sep: "", values: ["SA", "SB", "SC", "SD", "TOR"] },
  { name: "Numer", sep: "", values: range(1, 16) },
  { name: "Półka", sep: "/", values: ["1", "2", "3"] },
];

function segmentsFrom(settings: any): Segment[] {
  try {
    const raw = settings?.KONFIGURATOR_OPAKOWAN;
    const s = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(s) && s.length) return sortSegments(s);
  } catch { /* domyślne */ }
  return DEFAULT_SEGMENTS;
}

/** Wartości członów alfabetycznie (liczby po kolei: 1, 2, … 10, a nie 1, 10, 2). */
const sortSegments = (segs: Segment[]): Segment[] =>
  segs.map((s) => ({ ...s, values: [...(s.values || [])].sort((a, b) => a.localeCompare(b, "pl", { numeric: true, sensitivity: "base" })) }));

/** Rozkłada istniejący numer (np. „SC9/2”) na człony – żeby po otwarciu było zaznaczone to, co jest w polu. */
function parse(value: string, segs: Segment[]): string[] {
  let rest = String(value || "").replace(/\s+/g, "").toUpperCase();
  const out: string[] = [];
  segs.forEach((s, i) => {
    if (i > 0 && s.sep) {
      if (!rest.startsWith(s.sep.toUpperCase())) { out.push(""); return; }
      rest = rest.slice(s.sep.length);
    }
    // Najdłuższa pasująca wartość (żeby „16” nie zostało wzięte jako „1”)
    const hit = [...s.values].sort((a, b) => b.length - a.length).find((v) => rest.startsWith(v.toUpperCase()) &&
      !(/^\d+$/.test(v) && /^\d/.test(rest.slice(v.length))));
    if (hit) { out.push(hit); rest = rest.slice(hit.length); } else out.push("");
  });
  return out;
}

function join(picked: string[], segs: Segment[]): string {
  let s = "";
  picked.forEach((v, i) => { if (v) s += (s && segs[i]?.sep ? segs[i].sep : "") + v; });
  return s;
}

export default function PackageNoPicker({ value, onChange, settings, className = "" }: {
  value: string; onChange: (v: string) => void; settings: any; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [localSegs, setSegs] = useState<Segment[] | null>(null); // po dopisaniu – zanim serwer odda nowe ustawienia
  const serverSegs = useMemo(() => segmentsFrom(settings), [settings]);
  const segs = useMemo(() => (localSegs ? sortSegments(localSegs) : serverSegs), [localSegs, serverSegs]);
  const [picked, setPicked] = useState<string[]>([]);
  const [adding, setAdding] = useState<number | null>(null); // indeks członu, do którego dopisujemy wartość
  const [newVal, setNewVal] = useState("");
  const [newSeg, setNewSeg] = useState<{ name: string; sep: string; values: string } | null>(null);
  const [err, setErr] = useState("");
  const [manual, setManual] = useState<string | null>(null); // wpisane ręcznie – ma pierwszeństwo przed członami
  const save = trpc.packageConfig.save.useMutation();
  const utils = trpc.useUtils();

  const openPicker = () => { setPicked(parse(value, segs)); setManual(null); setErr(""); setOpen(true); };

  const joined = useMemo(() => join(picked, segs), [picked, segs]);
  const preview = manual !== null ? manual.trim().toUpperCase() : joined;

  const persist = async (next: Segment[]) => {
    setSegs(next);
    setErr("");
    try {
      await save.mutateAsync({ segments: next });
      await utils.settings.get.invalidate();
    } catch (e) {
      setErr("Nie zapisano na serwerze: " + (e as Error).message + " (działa tylko na tym telefonie do odświeżenia)");
    }
  };

  const addValue = (i: number) => {
    const v = newVal.trim().toUpperCase();
    if (!v) { setAdding(null); return; }
    const next = segs.map((s, k) => (k === i && !s.values.includes(v) ? { ...s, values: [...s.values, v] } : s));
    setPicked((p) => { const n = [...p]; n[i] = v; return n; });
    setManual(null);
    setAdding(null); setNewVal("");
    void persist(next);
  };

  const addSegment = () => {
    if (!newSeg) return;
    const values = newSeg.values.split(/[,;\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean);
    if (!newSeg.name.trim() || !values.length) { setErr("Podaj nazwę członu i co najmniej jedną wartość"); return; }
    void persist([...segs, { name: newSeg.name.trim(), sep: newSeg.sep, values }]);
    setNewSeg(null);
  };

  const toggle = (i: number, v: string) => {
    setManual(null);
    setPicked((p) => { const n = [...p]; n[i] = n[i] === v ? "" : v; return n; });
  };

  return (
    <>
      <Input className={className} value={value} readOnly onClick={openPicker} placeholder="Dotknij, żeby wybrać" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nr opakowania</DialogTitle></DialogHeader>
          <div className="text-center text-2xl font-semibold tracking-wide py-2 bg-stone-100 rounded">{preview || "—"}</div>
          {segs.map((s, i) => (
            <div key={i} className="space-y-1">
              <p className="text-xs text-stone-500">{i + 1}. {s.name}{s.sep ? ` (przed nim „${s.sep}”)` : ""}</p>
              <div className="flex flex-wrap gap-1.5">
                {s.values.map((v) => (
                  <button key={v} type="button" onClick={() => toggle(i, v)}
                    className={`min-w-10 h-10 px-2 rounded border text-sm font-medium ${picked[i] === v ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-300 text-stone-800"}`}>
                    {v}
                  </button>
                ))}
                {adding === i ? (
                  <span className="flex gap-1">
                    <Input autoFocus className="h-10 w-20" value={newVal} onChange={(e) => setNewVal(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addValue(i)} />
                    <Button type="button" size="sm" className="h-10" onClick={() => addValue(i)}>OK</Button>
                  </span>
                ) : (
                  <button type="button" onClick={() => { setAdding(i); setNewVal(""); }} title="Dodaj wartość"
                    className="w-10 h-10 rounded border border-dashed border-stone-400 text-stone-500 flex items-center justify-center"><Plus className="w-4 h-4" /></button>
                )}
              </div>
            </div>
          ))}

          {newSeg ? (
            <div className="border rounded p-2 space-y-2 text-sm">
              <p className="font-medium">Nowy człon</p>
              <Input placeholder="Nazwa, np. Pudełko" value={newSeg.name} onChange={(e) => setNewSeg({ ...newSeg, name: e.target.value })} />
              <Input placeholder="Znak przed nim (np. / albo -), może być pusty" value={newSeg.sep} onChange={(e) => setNewSeg({ ...newSeg, sep: e.target.value })} />
              <Input placeholder="Wartości po przecinku, np. A, B, C" value={newSeg.values} onChange={(e) => setNewSeg({ ...newSeg, values: e.target.value })} />
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={addSegment}>Dodaj człon</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setNewSeg(null)}><X className="w-4 h-4" /></Button>
              </div>
            </div>
          ) : (
            <button type="button" className="text-xs text-stone-600 underline" onClick={() => setNewSeg({ name: "", sep: "-", values: "" })}>+ Dodaj nowy człon</button>
          )}

          <div>
            <p className="text-xs text-stone-500 mb-1">Albo wpisz ręcznie</p>
            <Input value={manual ?? joined} onChange={(e) => setManual(e.target.value)} />
          </div>
          {err && <p className="text-xs text-red-600">{err}</p>}
          <div className="flex gap-2">
            <Button type="button" className="flex-1" onClick={() => { onChange(preview); setOpen(false); }}>Wybierz {preview}</Button>
            <Button type="button" variant="outline" onClick={() => { onChange(""); setOpen(false); }}>Wyczyść</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
