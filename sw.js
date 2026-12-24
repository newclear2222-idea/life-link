// 온라인이면 새 파일을 받고, 3초 안에 못 받으면 저장해 둔 파일을 보여 줍니다.
const CACHE = "lifelink-v1";
const FILES = ["./", "./styles.css", "./app.js", "./auth.js", "./config.js", "./manifest.webmanifest",
  "./vendor/supabase.js", "./vendor/do-hyeon.woff2", "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png"];
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("lifelink-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  const key = e.request.mode === "navigate" ? "./" : e.request;
  const saved = () => caches.match(key, { ignoreSearch: true });
  const fresh = fetch(e.request).then(async (res) => {
    if (res.ok) { const copy = res.clone(); await (await caches.open(CACHE)).put(key, copy); }
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  const slow = new Promise((ok) => setTimeout(ok, 3000)).then(saved);
  e.respondWith(Promise.race([fresh, slow.then((r) => r || fresh)]).catch(async () => (await saved()) || Response.error()));
});
