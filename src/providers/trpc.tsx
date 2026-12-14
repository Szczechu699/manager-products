// Cienka warstwa zgodna z wywołaniami z MVP (trpc.products.list.useQuery itd.),
// ale pod spodem woła API Apps Script. Dzięki temu ekrany z Kimi działają bez przepisywania.
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { persistCache, restoreCache } from "@/lib/persist";

// Każde wywołanie Apps Script trwa 1–3 s, więc nie pytamy serwera bez potrzeby:
// dane są „świeże” przez 2 min, a po powrocie do aplikacji odświeżają się w tle (ekran nie miga).
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 120_000, gcTime: 24 * 3600_000, retry: 1, refetchOnWindowFocus: true } },
});
// Ostatnie dane z poprzedniego otwarcia – ekran pokazuje je od razu
restoreCache(queryClient);
persistCache(queryClient);

/* eslint-disable @typescript-eslint/no-explicit-any */
// Zdjęcia dodane ręcznie na Dysku: sprawdzamy w tle po otwarciu produktu (najwyżej raz na 2 min),
// zamiast kazać czekać na to przy każdym otwarciu karty produktu.
const ostatniSync: Record<string, number> = {};
function syncPhotosInBackground(id: any) {
  if (!id || Date.now() - (ostatniSync[id] || 0) < 120_000) return;
  ostatniSync[id] = Date.now();
  api<{ changed?: boolean }>("products.syncPhotos", { id })
    .then((r) => {
      if (r?.changed) {
        queryClient.invalidateQueries({ queryKey: ["products.get"] });
        queryClient.invalidateQueries({ queryKey: ["products.list"] });
      }
    })
    .catch(() => { /* starszy skrypt nie ma tej akcji – sam sprawdza Dysk w products.get */ });
}

/** Produkt z już pobranej listy (katalog, kolejka) – karta produktu otwiera się od razu, pełne dane dochodzą w tle. */
function productFromLists(id: any) {
  for (const [, data] of queryClient.getQueriesData<any[]>({ queryKey: ["products.list"] })) {
    const p = Array.isArray(data) ? data.find((x) => x && x.id === id) : null;
    if (p) return p;
  }
  return undefined;
}

// Po zmianie w danym obszarze odświeżamy tylko to, czego zmiana może dotyczyć
const DOTYCZY_PRODUKTOW = new Set(["products", "shipments", "codes", "dict", "woo", "drive", "photos", "ai", "fill", "inco"]);

type Procedure = {
  useQuery: (input?: any, opts?: any) => { data: any; isLoading: boolean; error: any; refetch: () => Promise<any> };
  useMutation: (opts?: any) => {
    mutate: (input?: any) => void;
    mutateAsync: (input?: any) => Promise<any>;
    data: any;
    isPending: boolean;
    variables: any;
    error: any;
  };
};
type Router = Record<string, Procedure>;
type Utils = Record<string, Record<string, { invalidate: () => Promise<void> }>>;

function procedure(path: string): Procedure {
  return {
    useQuery: (input?: any, opts?: any) =>
      useQuery({
        queryKey: [path, input ?? null],
        queryFn:
          path === "products.get"
            ? async () => {
                const r = await api(path, { ...(input || {}), skipSync: true });
                syncPhotosInBackground(input?.id);
                return r;
              }
            : () => api(path, input),
        ...(path === "products.get" ? { placeholderData: () => productFromLists(input?.id) } : {}),
        ...(opts || {}),
      }),
    useMutation: (opts?: any) => {
      const qc = useQueryClient();
      return useMutation({
        mutationFn: (input?: any) => api(path, input),
        ...(opts || {}),
        onSuccess: (...args: any[]) => {
          // Po każdej zmianie odświeżamy dane z tego samego obszaru i statystyki
          const scope = path.split(".")[0];
          const zProduktami = DOTYCZY_PRODUKTOW.has(scope);
          qc.invalidateQueries({
            predicate: (q) => {
              const k = String(q.queryKey[0]);
              if (k.startsWith(scope)) return true;
              if (zProduktami && (k.startsWith("shipments") || k.startsWith("products"))) return true;
              // słowniki/kategorie siedzą też w settings.get
              return ["dict", "woo", "packageConfig", "integrations"].includes(scope) ? k === "settings.get" : false;
            },
          });
          opts?.onSuccess?.(...args);
        },
      });
    },
  };
}

const routerProxy = (scope: string): Router =>
  new Proxy({} as Router, { get: (_t, name: string) => procedure(`${scope}.${name}`) });

function useUtils(): Utils {
  const qc = useQueryClient();
  return new Proxy({} as Utils, {
    get: (_t, scope: string) =>
      new Proxy({}, {
        get: (_t2, name: string) => ({
          invalidate: () => qc.invalidateQueries({ queryKey: [`${scope}.${name}`] }),
        }),
      }),
  });
}

export const trpc = new Proxy({} as Record<string, Router> & { useUtils: typeof useUtils }, {
  get: (_t, scope: string) => (scope === "useUtils" ? useUtils : routerProxy(scope)),
}) as Record<string, Router> & { useUtils: typeof useUtils };

export function TRPCProvider({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
