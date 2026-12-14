// Pamięć danych na telefonie/komputerze: po otwarciu aplikacji od razu widać ostatnio
// pobrane listy (katalog, dostawy, ustawienia), a świeże dane dociągają się w tle.
// Bez dodatkowych bibliotek – dehydrate/hydrate z react-query + localStorage.
import { dehydrate, hydrate, type QueryClient } from "@tanstack/react-query";
import { APP_VERSION, getSettings } from "./api";

const KLUCZ = "mpCache";
const MAKS_WIEK = 7 * 24 * 3600 * 1000; // starsze dane wyrzucamy
// Tylko listy i dane do formularzy; pojedyncze cięższe rzeczy (np. źródła zdjęć) pomijamy
const POMIN = new Set(["labels.pending", "photos.source", "symbols.free", "integrations.state", "woo.stockState", "codes.check", "inco.read", "inco.unifyPreview", "inco.map"]);

function znacznik() {
  const s = getSettings();
  // Inna wersja aplikacji albo inne API/token → stare dane się nie nadają
  return `${APP_VERSION}|${s.url}|${s.token.slice(0, 6)}`;
}

export function restoreCache(qc: QueryClient) {
  try {
    const raw = localStorage.getItem(KLUCZ);
    if (!raw) return;
    const z = JSON.parse(raw);
    if (z.buster !== znacznik() || Date.now() - z.ts > MAKS_WIEK) {
      localStorage.removeItem(KLUCZ);
      return;
    }
    hydrate(qc, z.state);
  } catch {
    localStorage.removeItem(KLUCZ);
  }
}

export function clearCache() {
  localStorage.removeItem(KLUCZ);
}

export function persistCache(qc: QueryClient) {
  let t: ReturnType<typeof setTimeout> | undefined;
  const zapisz = () => {
    try {
      const state = dehydrate(qc, {
        shouldDehydrateQuery: (q) => q.state.status === "success" && !POMIN.has(String(q.queryKey[0])),
      });
      const json = JSON.stringify({ buster: znacznik(), ts: Date.now(), state });
      // localStorage ma ok. 5 MB – przy dużym katalogu lepiej nie zapisać niż zablokować telefon
      if (json.length > 3_500_000) return clearCache();
      localStorage.setItem(KLUCZ, json);
    } catch {
      clearCache();
    }
  };
  qc.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || e.action.type !== "success") return;
    clearTimeout(t);
    t = setTimeout(zapisz, 1500);
  });
  // Przy zamknięciu/schowaniu aplikacji zapisujemy od razu
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      clearTimeout(t);
      zapisz();
    }
  });
}
