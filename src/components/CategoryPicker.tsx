import { Label } from "@/components/ui/label";

/**
 * Wybór kategorii z drzewa sklepu, dowolnie głęboko:
 * Kategoria główna → Kategoria → Podkategoria → Podkategoria 2. stopnia → …
 * Wartość to ścieżka jak w WooCommerce, np. „Rapé > Akcesoria do rapé > Kuripe > Kuripe drewniane”.
 */
const NAZWY = ["Kategoria główna", "Kategoria", "Podkategoria"];
const nazwaPoziomu = (n: number) => NAZWY[n] || `Podkategoria ${n - 1}. stopnia`;

export default function CategoryPicker({ paths, value, onChange }: { paths: string[]; value: string; onChange: (v: string) => void }) {
  const parts = (value || "").split(" > ").filter(Boolean);
  const level = (n: number, prefix: string[]) =>
    [...new Set(paths.map((p) => p.split(" > ")).filter((p) => p.length > n && prefix.every((x, i) => p[i] === x)).map((p) => p[n]))].sort((a, b) => a.localeCompare(b, "pl"));
  const set = (n: number, v: string) => onChange([...parts.slice(0, n), v].filter(Boolean).join(" > "));

  // Poziom 0 zawsze, kolejny tylko gdy poprzedni wybrany i ma dzieci
  const levels: { n: number; options: string[] }[] = [{ n: 0, options: level(0, []) }];
  for (let n = 1; n <= parts.length; n++) {
    const options = level(n, parts.slice(0, n));
    if (!options.length) break;
    levels.push({ n, options });
  }

  const sel = "mt-1 w-full h-9 rounded-md border border-stone-200 bg-white px-2 text-sm";
  return (
    <div className="space-y-2">
      {levels.map(({ n, options }) => (
        <div key={n}>
          <Label className="text-xs text-stone-500">{nazwaPoziomu(n)}</Label>
          <select className={sel} value={parts[n] || ""} onChange={(e) => set(n, e.target.value)}>
            <option value="">{n === 0 ? "— wybierz —" : `— (tylko ${parts[n - 1]}) —`}</option>
            {options.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}
