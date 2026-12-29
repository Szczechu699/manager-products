// Zakupy w podróży i paczki: typy i scalanie stanu z serwera z kolejką telefonu (bez internetu).
import type { OutboxItem } from "./outbox";
import type { PhotoData } from "./image";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Purchase {
  uid: string; name?: string; quantity?: number | string; cost?: string | number; currency?: string; boughtAt?: string;
  shop?: string; producer?: string; tribe?: string; place?: string; description?: string; status?: string;
  photos?: string[]; driveFolderId?: string; voiceNoteId?: string; parcelUid?: string; createdAt?: string;
  pendingPhotos?: PhotoData[]; pending?: boolean; payment?: string; paymentAccount?: string; productRowId?: number | string; productId?: string;
}
export interface Parcel {
  uid: string; name?: string; items?: string[]; transportCost?: string | number; otherCost?: string | number; currency?: string;
  person?: string; flightNo?: string; notes?: string; sentAt?: string; status?: string; unpackedAt?: string; unpackPlace?: string;
  unpackNotes?: string; financeSentAt?: string; createdAt?: string; pending?: boolean;
  fromPlace?: string; toPlace?: string; plannedDelivery?: string; voiceNoteId?: string; driveFolderId?: string; pendingVoice?: boolean; transportPayment?: string; transportAccount?: string;
  rape?: RapeLine[]; magazynId?: string; magazynSyncAt?: string; magazynError?: string;
}

/** Pozycja rapé z zamówienia Magazynu (ZAKUPY_POZ) w paczce. */
export interface RapeLine { position: string; order?: string; symbol?: string; family?: string; producer?: string; g: number | string; notes?: string }

/** Ile zostało do spakowania: zamówiono − przyjęto − „Nowa” w innych paczkach, min. 0 (spec. Magazyn 3.29). */
export const doSpakowania = (ordered: number, received: number, packedElsewhere: number) => Math.max(0, ordered - received - packedElsewhere);

export const num = (v: unknown) => parseFloat(String(v ?? "").replace(",", ".")) || 0;

/**
 * Stan z serwera + zapisy czekające w kolejce telefonu (w kolejności dodania) – tak, jak będzie po wysłaniu.
 * Poza komponentem, żeby dało się to sprawdzić bez przeglądarki.
 */
export function mergePending(server: { purchases?: Purchase[]; parcels?: Parcel[] } | undefined, queue: Pick<OutboxItem, "akcja" | "dane">[]) {
  const purchases = new Map<string, Purchase>((server?.purchases || []).map((p) => [p.uid, p]));
  const parcels = new Map<string, Parcel>((server?.parcels || []).map((p) => [p.uid, p]));
  for (const it of queue) {
    const d: any = it.dane || {};
    if (it.akcja === "purchases.save") {
      const rest = { ...d };
      delete rest.photos; delete rest.voiceNote; delete rest.requestId;
      const old = purchases.get(d.uid) || ({ uid: d.uid } as Purchase);
      purchases.set(d.uid, { ...old, ...rest, pending: true, pendingPhotos: [...(old.pendingPhotos || []), ...(d.photos || [])] });
    } else if (it.akcja === "parcels.save") {
      const rest = { ...d };
      delete rest.requestId; delete rest.voiceNote;
      const old = parcels.get(d.uid);
      parcels.set(d.uid, { status: "w_drodze", ...old, ...rest, pending: true, pendingVoice: !!(old?.pendingVoice || d.voiceNote) });
      if (d.items) {
        const nale = new Set<string>(d.items);
        purchases.forEach((p, k) => {
          if (nale.has(k)) purchases.set(k, { ...p, parcelUid: d.uid });
          else if (p.parcelUid === d.uid) purchases.set(k, { ...p, parcelUid: "" });
        });
        parcels.forEach((pa, k) => { if (k !== d.uid) parcels.set(k, { ...pa, items: (pa.items || []).filter((x) => !nale.has(x)) }); });
      }
    } else if (it.akcja === "parcels.unpack") {
      const pa = parcels.get(d.uid);
      if (pa) parcels.set(d.uid, d.undo ? { ...pa, status: "w_drodze", unpackedAt: "", pending: true }
        : { ...pa, status: "rozpakowana", unpackedAt: d.unpackedAt, unpackPlace: d.unpackPlace, unpackNotes: d.unpackNotes, pending: true });
    }
  }
  const byDate = (a: { createdAt?: string }, b: { createdAt?: string }) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  return { purchases: [...purchases.values()].filter((p) => p.status !== "anulowany").sort(byDate), parcels: [...parcels.values()].sort(byDate) };
}

/** Suma kosztów zakupów wg waluty, np. „120 PEN · 40 USD”. */
export function totals(list: Purchase[]) {
  const s: Record<string, number> = {};
  list.forEach((p) => { const c = (p.currency || "PLN").toUpperCase(); s[c] = (s[c] || 0) + num(p.cost) * (num(p.quantity) || 1); });
  return Object.entries(s).filter(([, v]) => v).map(([c, v]) => `${Math.round(v * 100) / 100} ${c}`).join(" · ");
}

