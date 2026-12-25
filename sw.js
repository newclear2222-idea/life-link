// 폰 알림을 받아 띄웁니다. 예전 사이트가 기기에 저장해 둔 화면도 지웁니다.
importScripts('config.js');
const C = self.LIFELINK;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let a = null;
  for (let i = 0; i < 3 && !a; i++) {
    try {
      const r = await fetch(C.url + '/rest/v1/rpc/last_alert', { method: 'POST', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: '{}' });
      a = r.ok ? await r.json() : null;
    } catch {}
    if (!a) await new Promise((ok) => setTimeout(ok, 1500));
  }
  await self.registration.showNotification(a && a.danger ? '[위험 알림] LIFE LINK' : 'LIFE LINK 소식', {
    body: a ? a.body : '새 소식이 있습니다. 눌러서 확인해 주세요.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png',
    tag: a ? 'll-' + a.id : 'll', requireInteraction: !!(a && a.danger), vibrate: a && a.danger ? [400, 150, 400, 150, 400] : [200],
  });
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil(self.clients.openWindow('./#notice')); });
