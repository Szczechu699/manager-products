// Service worker: aplikacja działa offline (pliki z pamięci), API zawsze z sieci.
const CACHE = "mp-v4";

self.addEventListener("install", (e) => {
  // Główny JS i CSS (nazwy z index.html) od razu do pamięci – strona pobrała je, zanim ten plik zaczął działać
  e.waitUntil((async () => {
    const html = await (await fetch("./index.html", { cache: "no-cache" })).text();
    const assets = html.match(/\.\/assets\/[^"]+/g) || [];
    await (await caches.open(CACHE)).addAll(["./", "./index.html", "./manifest.webmanifest", ...assets]);
  })());
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  // Tylko własne stare wersje: inne aplikacje na github.io mają wspólną pamięć przeglądarki
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("mp-") && k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Najpierw sieć (świeża wersja), przy braku internetu – pamięć
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return r;
      })
      // ignoreVary: plik zapisany przy instalacji ma inne nagłówki żądania niż ten sam plik pobierany przez stronę
      .catch(() => caches.match(e.request, { ignoreVary: true }).then((r) => r || caches.match("./index.html"))),
  );
});
