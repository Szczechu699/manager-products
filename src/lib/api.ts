// Klient API Apps Script (wzorzec jak w OneRiver Finanse):
// POST na adres web app, treść JSON jako text/plain (bez preflight CORS),
// odpowiedź { ok, dane } albo { ok: false, blad }.

const KLUCZ = "mpUstawienia";

export interface ApiSettings {
  url: string;
  token: string;
  device: string;
}

export function getSettings(): ApiSettings {
  try {
    return { url: "", token: "", device: "", ...JSON.parse(localStorage.getItem(KLUCZ) || "{}") };
  } catch {
    return { url: "", token: "", device: "" };
  }
}

export function saveSettings(s: ApiSettings) {
  localStorage.setItem(KLUCZ, JSON.stringify(s));
}

export function isConfigured() {
  const s = getSettings();
  return !!(s.url && s.token);
}

export class ApiError extends Error {}
/** Serwer odpowiedział, ale odrzucił ten konkretny wpis (nie sieć i nie token). */
export class RejectedError extends ApiError {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function api<T = any>(akcja: string, dane?: unknown): Promise<T> {
  const s = getSettings();
  if (!s.url || !s.token) throw new ApiError("Uzupełnij adres API i token w Ustawieniach");
  const res = await fetch(s.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ akcja, token: s.token, urzadzenie: s.device, dane: dane ?? {} }),
    redirect: "follow",
  });
  if (!res.ok) throw new ApiError(`Błąd sieci ${res.status}`);
  const out = await res.json();
  if (!out.ok) throw new (/^Brak dostępu/.test(out.blad) ? ApiError : RejectedError)(out.blad || "Błąd API");
  return out.dane as T;
}

export const APP_VERSION = "0.28.0";

/** Link do podglądu pliku z Dysku (plik musi być udostępniony „każdy z linkiem”). */
export function driveThumb(id: string | null | undefined, size = 800) {
  return id ? `https://drive.google.com/thumbnail?id=${id}&sz=w${size}` : "";
}
export function driveLink(id: string | null | undefined, folder = false) {
  if (!id) return "";
  return folder ? `https://drive.google.com/drive/folders/${id}` : `https://drive.google.com/file/d/${id}/view`;
}
