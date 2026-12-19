// PBD MEMO service worker — เพิ่มเลข VERSION ทุกครั้งที่อัปเดตไฟล์หน้าเว็บ
// ไฟล์แอป (html/js/css/config) ใช้ของใหม่จากเน็ตก่อน แล้วค่อยใช้แคชเมื่อออฟไลน์ · ไลบรารีใน lib/ ใช้แคชก่อน (ไฟล์ใหญ่ ไม่ค่อยเปลี่ยน)
const VERSION = 'pbd-memo-v2';
const SHELL = ['./', './index.html', './style.css?v=2', './app.js?v=2', './config.js?v=2', './manifest.json', './lib/pdf.min.js', './lib/pdf.worker.min.js', './lib/pdf-lib.min.js', './icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // API / LIFF / ฟอนต์ ไม่แคช
  const put = res => { if (res.ok) { const cp = res.clone(); caches.open(VERSION).then(c => c.put(req.mode === 'navigate' ? './index.html' : req, cp)); } return res; };
  if (/\/lib\//.test(url.pathname) || /\/icons\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(put)));
    return;
  }
  e.respondWith(fetch(req).then(put).catch(() => caches.match(req.mode === 'navigate' ? './index.html' : req)));
});
