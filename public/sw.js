/* eslint-disable no-restricted-globals */
/**
 * ABHAYA Progressive Web App Service Worker
 *
 * Strict privacy & security policy:
 * - Caches ONLY public static app-shell assets (icons, manifest, offline fallback, hashed /assets/* JS/CSS).
 * - NEVER caches /api/* requests, Firebase Auth, Firestore, user profiles, contacts, medical cards,
 *   SOS records, location coordinates, or any cross-origin response.
 * - Uses Network-First for HTML navigations so deployed Cloudflare updates always load immediately online.
 */

const CACHE_NAME = 'abhaya-static-v2';
const OFFLINE_URL = '/offline.html';

const PRECACHE_URLS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon-32x32.png',
  '/favicon-16x16.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
];

const PUBLIC_SHELL_PATHS = new Set(PRECACHE_URLS);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
            .filter((key) => key.startsWith('abhaya-static-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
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

function isSafeToCache(response) {
  return (
    response &&
    response.ok &&
    response.status === 200 &&
    response.type === 'basic' &&
    !/no-store|private/i.test(response.headers.get('cache-control') || '')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only intercept GET requests
  if (request.method !== 'GET') return;

  // Never intercept authenticated requests carrying Authorization headers
  if (request.headers.has('authorization')) return;

  const url = new URL(request.url);

  // Never intercept or cache cross-origin requests (Firebase Auth, Firestore, maps, fonts, Gemini)
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes, Firebase auth handler paths, or the service worker script itself
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/__/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // HTML navigations: always Network-First; fall back to offline emergency card when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offline = await caches.match(OFFLINE_URL);
        return offline || new Response('Offline — please reconnect or call 112.', { status: 503 });
      })
    );
    return;
  }

  // Vite content-hashed immutable bundles (/assets/*): Cache-First for fast repeat loads
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkResponse) => {
          if (isSafeToCache(networkResponse)) {
            const copy = networkResponse.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // Public icons, manifest, and offline fallback: Stale-While-Revalidate
  if (PUBLIC_SHELL_PATHS.has(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (isSafeToCache(networkResponse)) {
              const copy = networkResponse.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return networkResponse;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
  }
});
