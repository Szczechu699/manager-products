import { useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import { onOutboxChange, outboxList, type OutboxItem } from "@/lib/outbox";

/** Liczba produktów czekających na wysłanie (kolejka offline). */
export default function OutboxBadge() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => {
    const load = () => void outboxList().then(setItems);
    load();
    const off = onOutboxChange(load);
    return () => { off(); };
  }, []);
  if (!items.length) return null;
  const err = items.find((i) => i.blad);
  return (
    <span
      title={err?.blad || "Wysyłam w tle"}
      className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full ${err ? "bg-amber-500 text-white" : "bg-stone-700 text-stone-100"}`}
    >
      <CloudUpload className="w-3 h-3" /> {items.length}
    </span>
  );
}
