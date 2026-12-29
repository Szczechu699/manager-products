// Kolejka wysyłek (IndexedDB): rejestracja zapisuje produkt lokalnie i od razu
// zwalnia telefon; wysyłka idzie w tle i ponawia się po utracie internetu.
import { api, RejectedError } from "./api";
import { hold, mustWait } from "./outboxOrder";

const DB = "mpOutbox";
const STORE = "q";

export interface OutboxItem {
  id?: number;
  akcja: string;
  dane: unknown;
  opis: string;
  proby: number;
  blad?: string;
  dodano: string;
}

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const r = fn(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

const listeners = new Set<() => void>();
export function onOutboxChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((f) => f());

export async function outboxList(): Promise<OutboxItem[]> {
  return tx("readonly", (s) => s.getAll() as IDBRequest<OutboxItem[]>);
}

// Co zrobić po wysłaniu pozycji (odświeżenie katalogu) – ustawiane w startOutbox,
// żeby także wysyłka zaraz po „Dodaj produkt” i przycisk „Wyślij teraz” odświeżały listy.
let poWyslaniu: (() => void) | undefined;

const newRequestId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export async function enqueue(akcja: string, dane: unknown, opis: string) {
  // Klucz wysyłki: ponowienie tej samej pozycji (brak odpowiedzi, druga karta przeglądarki) nie tworzy duplikatu na serwerze
  if (dane && typeof dane === "object" && !(dane as { requestId?: string }).requestId) {
    dane = { ...(dane as object), requestId: newRequestId() };
  }
  await tx("readwrite", (s) => s.add({ akcja, dane, opis, proby: 0, dodano: new Date().toISOString() }));
  notify();
  void flush();
}

let running = false;
export async function flush(onDone?: () => void) {
  if (running || !navigator.onLine) return;
  // Kilka otwartych kart aplikacji = kilka kolejek nad tą samą bazą. Wysyła tylko jedna naraz.
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  if (locks) {
    await locks.request("mpOutbox", { ifAvailable: true }, async (lock) => { if (lock) await flushNow(onDone); });
    return;
  }
  await flushNow(onDone);
}

async function flushNow(onDone?: () => void) {
  if (running) return;
  running = true;
  try {
    const items = await outboxList();
    const held = new Set<string>();
    for (let it of items) {
      if (mustWait(it.dane, held)) {
        hold(it.dane, held);
        continue;
      }
      try {
        // pozycja z poprzedniej wersji aplikacji – dostaje klucz przed wysłaniem, żeby kolejne ponowienia nie dublowały
        if (it.dane && typeof it.dane === "object" && !(it.dane as { requestId?: string }).requestId) {
          it = { ...it, dane: { ...(it.dane as object), requestId: newRequestId() } };
          const zKluczem = it;
          await tx("readwrite", (s) => s.put(zKluczem));
        }
        await api(it.akcja, it.dane);
        await tx("readwrite", (s) => s.delete(it.id!));
        (onDone || poWyslaniu)?.();
      } catch (e) {
        await tx("readwrite", (s) => s.put({ ...it, proby: it.proby + 1, blad: String((e as Error).message) }));
        if (!(e instanceof RejectedError)) break; // brak sieci albo dostępu – spróbujemy później
        hold(it.dane, held); // odrzucony wpis czeka, niezależne idą dalej
      } finally {
        notify();
      }
    }
  } finally {
    running = false;
  }
}

export function startOutbox(onSent: () => void) {
  poWyslaniu = onSent;
  void flush(onSent);
  window.addEventListener("online", () => void flush(onSent));
  setInterval(() => void flush(onSent), 30_000);
}
