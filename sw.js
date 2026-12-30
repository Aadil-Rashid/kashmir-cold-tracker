// Keeps a copy of the site so it opens without internet. The version is filled in when the site is published.
const VERSION = "__VERSION__";
const SHELL = `shell-${VERSION}`, DATA = "data";
const FILES = ["./", "district.html", "about.html", "css/style.css", "js/app.js", "js/district.js", "js/page.js", "js/logic.js",
  "js/config.js", "js/live.js", "js/charts.js", "js/card.js", "js/vendor/echarts.min.js", "manifest.webmanifest", "img/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/** Newest weather first. The saved copy is marked, so the page can say that it is saved. */
async function weather(request) {
  const cache = await caches.open(DATA);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) await cache.put(request.url, fresh.clone());
    return fresh;
  } catch (error) {
    const saved = await cache.match(request.url);
    if (!saved) throw error;
    const headers = new Headers(saved.headers);
    headers.set("x-saved-copy", "1");
    return new Response(await saved.blob(), { headers });
  }
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Requests to Open-Meteo hold the user's location, so they are never touched or saved here.
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.includes("/data/")) event.respondWith(weather(event.request));
  else event.respondWith(caches.open(SHELL).then((c) => c.match(event.request, { ignoreSearch: true })).then((saved) => saved ?? fetch(event.request)));
});
