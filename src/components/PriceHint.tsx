import { Calculator } from "lucide-react";
import { quote, readLists, SETTINGS_KEY } from "@/lib/pricing";

/** Podpowiedź ceny z cennika (Ustawienia → Wycena) z przyciskiem „Użyj”. Nic nie pokazuje, gdy kategoria nie ma cennika. */
export default function PriceHint({ settings, category, attrs, cost, price, onUse }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  settings: any; category: string; attrs: Record<string, string>; cost?: string; price?: string; onUse: (v: string) => void;
}) {
  if (!settings || !category) return null;
  const q = quote(readLists(settings[SETTINGS_KEY]), category, attrs, cost);
  if (!q) return null;
  if (!q.price) {
    return (
      <p className="text-xs text-stone-500 flex items-start gap-1.5">
        <Calculator className="w-3.5 h-3.5 mt-0.5 shrink-0" />
        Wycena ({q.list.name}): uzupełnij {q.missing.join(", ")}.
      </p>
    );
  }
  const same = parseFloat(String(price || "").replace(",", ".")) === q.price;
  return (
    <div className={`rounded-md border px-3 py-2 text-xs flex items-center gap-2 ${q.belowMin ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
      <Calculator className="w-4 h-4 shrink-0 text-stone-600" />
      <div className="flex-1">
        <div className="font-medium text-sm">Wycena: {q.price} zł</div>
        <div className="text-stone-600">{q.explanation}</div>
        {q.margin !== undefined && (
          <div className={q.belowMin ? "text-amber-700" : "text-stone-500"}>
            narzut na koszt {q.margin}%{q.belowMin ? ` – poniżej minimum ${q.list.minMargin}%` : ""}
          </div>
        )}
      </div>
      {!same && (
        <button type="button" onClick={() => onUse(String(q.price))}
          className="px-2.5 py-1 rounded-md bg-stone-900 text-white text-xs">Użyj</button>
      )}
    </div>
  );
}
