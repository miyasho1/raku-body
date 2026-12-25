const CACHE_NAME = 'raku-body-pwa-v4';
const SETTINGS_CACHE = 'raku-body-settings';
const TONE_URL = '/raku-body/__chat_tone';

const PUSH_LINES = {
  friend: {
    morning: ['おはよー！朝ごはんもう食べた？', '朝ごはん何食べた？教えて！', 'おはよ！朝ごはん食べた？'],
    noon: ['昼ごはんもう食べた？', 'お昼、何食べた？', 'おつかれ！昼ごはん食べた？'],
    evening: ['夜ごはんもう食べた？', '夜ごはん何食べた？', 'おつかれー！夜ごはん食べた？'],
    night: ['今日もおつかれ！今日1日どうだった？', 'ねえ、今日のこと話そ！', '寝る前に、今日どうだったか教えて！']
  },
  partner: {
    morning: ['おはよう。朝ごはんはもう食べた？', 'おはよう。朝ごはん、何食べたの？'],
    noon: ['おつかれさま。昼ごはんはもう食べた？', 'お昼、何食べたの？'],
    evening: ['おつかれさま。夜ごはんはもう食べた？', '夜ごはん、何食べたの？'],
    night: ['今日も一日おつかれさま。どんな日だった？', 'おつかれさま。今日のこと、聞かせてね。']
  }
};

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME && key !== SETTINGS_CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  if (
    event.request.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname === '/raku-body/' ||
    url.pathname === '/raku-body' ||
    url.pathname === '/'
  ) {
    event.respondWith(
      fetch(event.request.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

const readTone = async () => {
  try {
    const cache = await caches.open(SETTINGS_CACHE);
    const saved = await cache.match(TONE_URL);
    const tone = saved ? await saved.text() : 'friend';
    return PUSH_LINES[tone] ? tone : 'friend';
  } catch {
    return 'friend';
  }
};

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    const hour = new Date().getHours();
    const lines = PUSH_LINES[await readTone()][hour < 11 ? 'morning' : hour < 17 ? 'noon' : hour < 21 ? 'evening' : 'night'];
    await self.registration.showNotification('らく', {
      body: lines[Math.floor(Math.random() * lines.length)],
      icon: '/raku-body/icon-192.png',
      badge: '/raku-body/icon-192.png',
      tag: 'raku-chat',
      renotify: true
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const opened = windows.find((c) => new URL(c.url).pathname.startsWith('/raku-body'));
    if (opened) {
      opened.postMessage({ type: 'OPEN_CHAT' });
      await opened.focus();
      return;
    }
    await self.clients.openWindow('/raku-body/#chat');
  })());
});
