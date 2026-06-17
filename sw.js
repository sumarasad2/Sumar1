/* ═══════════════════════════════════════════════
   Service Worker — الكشف العقاري
   يدعم: Offline · Background Sync · Periodic Sync · Push Notifications
═══════════════════════════════════════════════ */

const CACHE     = 'realestate-v4';
const ASSETS    = ['/', '/index.html', '/manifest.json'];

/* ─── INSTALL: cache all assets ─── */
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

/* ─── ACTIVATE: clean old caches ─── */
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* ─── FETCH: Cache-first with network fallback ─── */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (e.request.url.startsWith('chrome-extension://')) return;
  if (e.request.url.includes('fonts.googleapis.com') ||
      e.request.url.includes('fonts.gstatic.com')) return;

  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;
      return fetch(e.request).then(res => {
        if (!res || res.status !== 200 || res.type === 'opaque') return res;
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
        return res;
      });
    }).catch(() => {
      if (e.request.mode === 'navigate') return caches.match('/index.html');
    })
  );
});

/* ─── BACKGROUND SYNC ─── */
self.addEventListener('sync', e => {
  if (e.tag === 'sync-appointments') {
    e.waitUntil(syncAppointments());
  }
});

async function syncAppointments() {
  // قراءة أي بيانات معلّقة من IndexedDB وإرسالها
  // (التطبيق يعمل محلياً — هذا الحدث جاهز للتوسع مستقبلاً)
  const clients = await self.clients.matchAll();
  clients.forEach(client =>
    client.postMessage({ type: 'SYNC_COMPLETE', timestamp: Date.now() })
  );
}

/* ─── PERIODIC BACKGROUND SYNC ─── */
self.addEventListener('periodicsync', e => {
  if (e.tag === 'check-appointments') {
    e.waitUntil(checkUpcomingAppointments());
  }
});

async function checkUpcomingAppointments() {
  // تحقق من مواعيد اليوم وأرسل إشعاراً إذا وُجدت
  try {
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    // إرسال رسالة للتطبيق لفحص المواعيد
    clients.forEach(client =>
      client.postMessage({ type: 'PERIODIC_CHECK', timestamp: Date.now() })
    );
  } catch(err) {}
}

/* ─── PUSH NOTIFICATIONS ─── */
self.addEventListener('push', e => {
  let data = { title: 'الكشف العقاري', body: 'لديك مواعيد قادمة', icon: '/icons/icon-192.png' };

  if (e.data) {
    try { data = { ...data, ...e.data.json() }; } catch(err) {}
  }

  e.waitUntil(
    self.registration.showNotification(data.title, {
      body:    data.body,
      icon:    data.icon || '/icons/icon-192.png',
      badge:   '/icons/icon-96.png',
      vibrate: [200, 100, 200],
      dir:     'rtl',
      lang:    'ar',
      tag:     'appointment-reminder',
      renotify: true,
      data:    { url: '/' },
      actions: [
        { action: 'open',    title: '📅 فتح التطبيق' },
        { action: 'dismiss', title: '✕ إغلاق'       },
      ]
    })
  );
});

/* ─── NOTIFICATION CLICK ─── */
self.addEventListener('notificationclick', e => {
  e.notification.close();

  if (e.action === 'dismiss') return;

  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(clients => {
        // إذا التطبيق مفتوح، ركّز عليه
        const appClient = clients.find(c => c.url.includes(self.location.origin));
        if (appClient) return appClient.focus();
        // وإلا افتحه
        return self.clients.openWindow('/');
      })
  );
});

/* ─── MESSAGE FROM APP ─── */
self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (e.data?.type === 'CACHE_UPDATE') {
    caches.open(CACHE).then(c => c.addAll(ASSETS).catch(() => {}));
  }
});
