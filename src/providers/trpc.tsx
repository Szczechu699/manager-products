// Cienka warstwa zgodna z wywołaniami z MVP (trpc.products.list.useQuery itd.),
// ale pod spodem woła API Apps Script. Dzięki temu ekrany z Kimi działają bez przepisywania.
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { api } from "@/lib/api";

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } },
});

/* eslint-disable @typescript-eslint/no-explicit-any */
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
      useQuery({ queryKey: [path, input ?? null], queryFn: () => api(path, input), ...(opts || {}) }),
    useMutation: (opts?: any) => {
      const qc = useQueryClient();
      return useMutation({
        mutationFn: (input?: any) => api(path, input),
        ...(opts || {}),
        onSuccess: (...args: any[]) => {
          // Po każdej zmianie odświeżamy dane z tego samego obszaru i statystyki
          const scope = path.split(".")[0];
          qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(scope) || String(q.queryKey[0]).startsWith("shipments") || String(q.queryKey[0]).startsWith("products") });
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
