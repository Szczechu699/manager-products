// Szkic rejestracji w IndexedDB. Na Androidzie przeglądarka potrafi przeładować stronę
// po powrocie z aparatu – wtedy formularz i zdjęcia wracają ze szkicu, nic nie ginie.
const DB = "mpDraft";
const STORE = "d";

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function loadDraft<T>(key: string): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const r = d.transaction(STORE, "readonly").objectStore(STORE).get(key);
      r.onsuccess = () => res(r.result as T | undefined);
      r.onerror = () => rej(r.error);
    });
  } catch {
    return undefined;
  }
}

export async function saveDraft(key: string, value: unknown) {
  try {
    const d = await db();
    d.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
  } catch {
    /* brak IndexedDB – trudno */
  }
}

export async function clearDraft(key: string) {
  try {
    const d = await db();
    d.transaction(STORE, "readwrite").objectStore(STORE).delete(key);
  } catch {
    /* */
  }
}
