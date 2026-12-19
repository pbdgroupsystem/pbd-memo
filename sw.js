// PBD MEMO service worker — เพิ่มเลข VERSION ทุกครั้งที่อัปเดตไฟล์หน้าเว็บ
const VERSION = 'pbd-memo-v1';
const SHELL = ['./', './index.html', './style.css?v=1', './app.js?v=1', './config.js?v=1', './manifest.json', './lib/pdf.min.js', './lib/pdf.worker.min.js', './lib/pdf-lib.min.js', './icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // API / LIFF / ฟอนต์ ไม่แคช
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put('./index.html', cp)); return res; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req, cp)); } return res; })));
});
