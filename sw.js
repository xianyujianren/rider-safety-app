// 最小可用 Service Worker：只为满足「可安装」与离线兜底，不做花哨缓存策略。
// 路径全部按注册作用域推导，站点部署在子路径（GitHub Pages）或 Capacitor 里都成立。
const SCOPE = new URL(self.registration.scope);
const BASE = SCOPE.pathname.replace(/\/$/, "");
const CACHE = "rider-safety-v3";
const SHELL = [`${BASE}/`, `${BASE}/rider/`, `${BASE}/station/`, `${BASE}/collect/`, `${BASE}/icons/icon-192.png`];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match(`${BASE}/rider/`))),
  );
});
