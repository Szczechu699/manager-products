// Kolejka wysyłek (IndexedDB): rejestracja zapisuje produkt lokalnie i od razu
// zwalnia telefon; wysyłka idzie w tle i ponawia się po utracie internetu.
import { api } from "./api";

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

export async function enqueue(akcja: string, dane: unknown, opis: string) {
  await tx("readwrite", (s) => s.add({ akcja, dane, opis, proby: 0, dodano: new Date().toISOString() }));
  notify();
  void flush();
}

let running = false;
export async function flush(onDone?: () => void) {
  if (running || !navigator.onLine) return;
  running = true;
  try {
    const items = await outboxList();
    for (const it of items) {
      try {
        await api(it.akcja, it.dane);
        await tx("readwrite", (s) => s.delete(it.id!));
        (onDone || poWyslaniu)?.();
      } catch (e) {
        await tx("readwrite", (s) => s.put({ ...it, proby: it.proby + 1, blad: String((e as Error).message) }));
        break; // spróbujemy później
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
