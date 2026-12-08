import { Label } from "@/components/ui/label";

/**
 * Wybór kategorii z drzewa sklepu: Kategoria główna → Kategoria → Podkategoria.
 * Wartość to ścieżka jak w WooCommerce, np. „Biżuteria > Kolczyki > Kolczyki z piór”.
 */
export default function CategoryPicker({ paths, value, onChange }: { paths: string[]; value: string; onChange: (v: string) => void }) {
  const parts = (value || "").split(" > ").filter(Boolean);
  const level = (n: number, prefix: string[]) =>
    [...new Set(paths.map((p) => p.split(" > ")).filter((p) => p.length > n && prefix.every((x, i) => p[i] === x)).map((p) => p[n]))].sort((a, b) => a.localeCompare(b, "pl"));

  const l0 = level(0, []);
  const l1 = parts[0] ? level(1, parts.slice(0, 1)) : [];
  const l2 = parts[1] ? level(2, parts.slice(0, 2)) : [];
  const set = (n: number, v: string) => onChange([...parts.slice(0, n), v].filter(Boolean).join(" > "));

  const sel = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";
  return (
    <div className="space-y-2">
      <div>
        <Label className="text-xs text-stone-500">Kategoria główna</Label>
        <select className={sel} value={parts[0] || ""} onChange={(e) => set(0, e.target.value)}>
          <option value="">— wybierz —</option>
          {l0.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {l1.length > 0 && (
        <div>
          <Label className="text-xs text-stone-500">Kategoria</Label>
          <select className={sel} value={parts[1] || ""} onChange={(e) => set(1, e.target.value)}>
            <option value="">— (tylko {parts[0]}) —</option>
            {l1.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      )}
      {l2.length > 0 && (
        <div>
          <Label className="text-xs text-stone-500">Podkategoria</Label>
          <select className={sel} value={parts[2] || ""} onChange={(e) => set(2, e.target.value)}>
            <option value="">— (tylko {parts[1]}) —</option>
            {l2.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
