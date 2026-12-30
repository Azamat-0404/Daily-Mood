const CACHE = 'daily-mood-v3';
const ASSETS = [
    '/',
    '/static/styles.css',
    '/static/app.js',
    '/static/manifest.json',
    '/static/icon.svg',
];

self.addEventListener('install', e => {
    e.waitUntil(
        caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', e => {
    e.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', e => {
    const { request } = e;
    if (request.method !== 'GET') return;

    // API — всегда из сети
    if (request.url.includes('/api/')) return;

    e.respondWith(
        fetch(request)
            .then(res => {
                if (res.ok && request.url.startsWith(location.origin)) {
                    const clone = res.clone();
                    caches.open(CACHE).then(c => c.put(request, clone));
                }
                return res;
            })
            .catch(() => caches.match(request).then(r => r || caches.match('/')))
    );
});