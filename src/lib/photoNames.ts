// Nazwy plików zdjęć produktu z Dysku: n = nazwa na Dysku, z = nazwa pliku źródłowego (z telefonu/komputera).
import { trpc } from "@/providers/trpc";

export type PhotoNames = Record<string, { n: string; z: string }>;

export function usePhotoNames(productId?: number): PhotoNames {
  const { data } = trpc.photos.names.useQuery({ id: productId || 0 }, { enabled: !!productId, staleTime: 5 * 60 * 1000 });
  return (data || {}) as PhotoNames;
}

/** Podpis zdjęcia: nazwa źródłowa, a gdy jej brak – nazwa na Dysku. */
export const photoLabel = (names: PhotoNames, id?: string) => (id && names[id] ? names[id].z || names[id].n : "");
