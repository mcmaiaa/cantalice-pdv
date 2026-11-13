const CACHE_NAME_PLACEHOLDER = '__CACHE_VERSION__';
const ACTIVE_CACHE_NAME =
  typeof CACHE_NAME_PLACEHOLDER === 'string' && !CACHE_NAME_PLACEHOLDER.startsWith('__')
    ? CACHE_NAME_PLACEHOLDER
    : 'cantalice-pdv-v1';

// Assets precacheados na instalação
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.svg',
  '/icons/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png',
  '/apple-touch-icon.png',
  '/icons/favicon-32.png',
  '__PRECACHE_ASSETS__'
];

// Limpa marcadores não substituídos
const precacheList = PRECACHE_ASSETS.filter(
  (item) => typeof item === 'string' && !item.startsWith('__')
);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(ACTIVE_CACHE_NAME)
      .then((cache) => {
        return Promise.allSettled(
          precacheList.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
              console.warn(`[SW] Falha ao precachear ${url}:`, err);
            })
          )
        );
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== ACTIVE_CACHE_NAME) {
              console.log('[SW] Removendo cache obsoleto:', key);
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // 1. NUNCA interceptar requisições que não sejam GET (ex: POST para Google Sheets webhook)
  if (req.method !== 'GET') {
    return;
  }

  const url = new URL(req.url);

  // 2. Não interceptar esquemas não-HTTP (ex: chrome-extension, serial, etc)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return;
  }

  // 3. NUNCA interceptar requisições de outras origens (APIs externas, Google Scripts, etc)
  if (url.origin !== self.location.origin) {
    return;
  }

  // 4. Em ambiente Vite dev, ignorar módulos internos, HMR e código fonte
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/__')
  ) {
    return;
  }

  // 5. Requisições de navegação (HTML): Network-First com timeout de 2.5s e fallback para cache do index.html
  if (req.mode === 'navigate') {
    let timeoutId;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Navigation timeout')), 2500);
    });
    const fetchWithTimeout = Promise.race([fetch(req), timeoutPromise]).finally(() => {
      clearTimeout(timeoutId);
    });

    event.respondWith(
      fetchWithTimeout
        .then((response) => {
          if (response && response.status === 200) {
            const resClone = response.clone();
            caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(req, resClone));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          const fallback = await caches.match('/index.html');
          if (fallback) return fallback;
          const rootFallback = await caches.match('/');
          if (rootFallback) return rootFallback;
          return new Response('Offline', {
            status: 503,
            statusText: 'Offline',
            headers: { 'Content-Type': 'text/html;charset=utf-8' }
          });
        })
    );
    return;
  }

  // 6. Assets estáticos (JS, CSS, Imagens, Fontes, Ícones, Manifest): Cache-First com fallback para Network
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        // Assets com hash em /assets/ são imutáveis; apenas revalida assets estáticos de raiz em segundo plano
        if (!url.pathname.startsWith('/assets/')) {
          fetch(req.url)
            .then((networkRes) => {
              if (networkRes && networkRes.status === 200) {
                caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(req, networkRes));
              }
            })
            .catch(() => {});
        }
        return cached;
      }

      return fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(ACTIVE_CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        })
        .catch(async () => {
          // Se for imagem e falhar offline, tenta fallback de imagem
          if (req.destination === 'image') {
            const fallbackImg = await caches.match('/icons/icon-192.png');
            if (fallbackImg) return fallbackImg;
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
