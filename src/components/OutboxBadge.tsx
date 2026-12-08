import { useEffect, useState } from "react";
import { CloudUpload, RefreshCw } from "lucide-react";
import { flush, onOutboxChange, outboxList, type OutboxItem } from "@/lib/outbox";

/** Produkty czekające na wysłanie (kolejka w telefonie). Kliknięcie pokazuje listę i ostatni błąd serwera. */
export default function OutboxBadge() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const load = () => void outboxList().then(setItems);
    load();
    const off = onOutboxChange(load);
    return () => { off(); };
  }, []);
  if (!items.length) return null;
  const err = items.find((i) => i.blad);
  return (
    <span className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full ${err ? "bg-amber-500 text-white" : "bg-stone-700 text-stone-100"}`}
      >
        <CloudUpload className="w-3 h-3" /> {items.length} {err ? "nie wysłano" : "wysyłam"}
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-50 w-72 rounded-lg border bg-white text-stone-800 shadow-lg p-3 text-xs space-y-2">
          <p className="font-medium">Czeka w telefonie na wysłanie: {items.length}</p>
          <p className="text-stone-500">Dane są bezpieczne w tym telefonie. Aplikacja ponawia wysyłkę co 30 sekund – nie czyść danych przeglądarki.</p>
          <ul className="space-y-1">
            {items.map((i) => (
              <li key={i.id} className="border-t pt-1">
                {i.opis || i.akcja} <span className="text-stone-400">· prób: {i.proby}</span>
                {i.blad && <span className="block text-red-600 break-words">Błąd serwera: {i.blad}</span>}
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void flush()} className="flex items-center gap-1 underline">
            <RefreshCw className="w-3 h-3" /> Spróbuj teraz
          </button>
        </div>
      )}
    </span>
  );
}
