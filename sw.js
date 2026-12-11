// Service Worker para funcionamento Offline-First (PWA) - AgroClima
const CACHE_NAME = 'agroclima-v5';

const CORE_ASSETS = [
    './',
    './index.html',
    './manifest.json',
    './assets/icons/favicon.svg',
    './src/css/styles.css',
    './src/js/config/tailwind.config.js',
    './src/js/services/db.js',
    './src/js/services/agronomy.js',
    './src/js/services/weatherApi.js',
    './src/js/pwa.js',
    './src/js/app.js',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then((cache) => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys
                        .filter((key) => key !== CACHE_NAME)
                        .map((oldKey) => caches.delete(oldKey))
                )
            )
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const requestUrl = new URL(event.request.url);
    const isSameOrigin = requestUrl.origin === self.location.origin;

    if (isSameOrigin) {
        // Network-First para assets locais: garante atualizações imediatas online e fallback offline
        event.respondWith(
            fetch(event.request)
                .then((networkResponse) => {
                    if (networkResponse && networkResponse.ok) {
                        const clone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                    }
                    return networkResponse;
                })
                .catch(() => caches.match(event.request))
        );
        return;
    }

    // Network-First para APIs externas e CDNs (salva no cache quando online para uso offline)
    event.respondWith(
        fetch(event.request)
            .then((networkResponse) => {
                if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
                    const clone = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
                }
                return networkResponse;
            })
            .catch(() => caches.match(event.request))
    );
});
