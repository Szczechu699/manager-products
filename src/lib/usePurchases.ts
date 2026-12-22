import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/providers/trpc";
import { onOutboxChange, outboxList, type OutboxItem } from "@/lib/outbox";
import { mergePending } from "@/lib/purchases";

/** Zakupy i paczki z serwera razem z tym, co czeka w telefonie na wysłanie. */
export function usePurchases() {
  const q = trpc.purchases.list.useQuery();
  const [queue, setQueue] = useState<OutboxItem[]>([]);
  useEffect(() => {
    const load = () => void outboxList().then(setQueue);
    load();
    const off = onOutboxChange(load);
    return () => { off(); };
  }, []);
  return { ...useMemo(() => mergePending(q.data, queue), [q.data, queue]), loading: q.isLoading && !q.data, error: q.error };
}
