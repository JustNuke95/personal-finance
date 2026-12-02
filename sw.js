// sw.js — service worker: precache ไฟล์แอป + vendor/ ให้เปิดออฟไลน์ได้
// ทุกครั้งที่แก้ไฟล์ที่ถูกแคช ต้องเพิ่มเลข CACHE_VERSION เพื่อให้มือถือโหลดของใหม่ (ดู CLAUDE.md)
// path ทั้งหมดเป็นแบบสัมพัทธ์กับ scope ของ SW จึงทำงานได้ทั้งที่ localhost:8080/ และ /personal-finance/

const CACHE_VERSION = 'pf-v1';
const CACHE_NAME = `personal-finance-${CACHE_VERSION}`;

const PRECACHE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/db.js',
  'js/i18n.js',
  'js/format.js',
  'js/ui.js',
  'js/prefs.js',
  'js/pwa.js',
  'js/seed.js',
  'js/modules/settings.js',
  'i18n/th.json',
  'i18n/en.json',
  'data/categories.seed.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'vendor/chart.umd.min.js',
  'vendor/Sortable.min.js',
  'vendor/fonts/inter-latin-wght-normal.woff2',
  'vendor/fonts/noto-sans-thai-thai-wght-normal.woff2',
];

const scopeUrl = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  // ไม่เรียก skipWaiting เอง: เวอร์ชันใหม่รอจนผู้ใช้กด "อัปเดต" (ข้อความ SKIP_WAITING)
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE.map(scopeUrl))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('personal-finance-') && k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  if (msg.type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage(CACHE_VERSION);
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // เช่น Google Identity Services ให้ไปเครือข่ายตรง ๆ

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cached = await caches.match(scopeUrl('index.html'));
      return cached || fetch(req);
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(req);
    return cached || fetch(req);
  })());
});
