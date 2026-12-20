const CACHE_NAME = 'card-dashboard-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // HTML 문서는 항상 최신 배포본을 우선 확인(no-cache)하여 업데이트 누락 방지
  const fetchReq =
    event.request.mode === 'navigate'
      ? new Request(event.request, { cache: 'no-cache' })
      : event.request;

  event.respondWith(
    fetch(fetchReq)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
