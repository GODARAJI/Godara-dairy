// वीर तेजाजी - गोदारा डेयरी फार्म (PWA Offline & Safe Sync Support)
// कैश वर्ज़न v4: पुराने मोबाइलों में भी नया ऐप व सभी फीचर अपने-आप अपडेट हो जाएंगे
const CACHE_NAME = 'godara-dairy-v4';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png'
];

// Install इवेंट: हर फाइल को अलग-अलग कैश करें ताकि यदि icon.png न भी मिले तो भी बाकी फाइलें सुरक्षित कैश हों
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        CORE_ASSETS.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: 'reload' });
            if (response && response.ok) {
              await cache.put(assetUrl, response.clone());
            }
          } catch (err) {
            // किसी एक फाइल के न मिलने पर बाकी कैशिंग न रुके
          }
        })
      );
    })
  );
  self.skipWaiting();
});

// Activate इवेंट: पुराने कैश वर्ज़न (v1, v2, v3) को अपने-आप हटाएं
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

// क्लाइंट से तुरंत अपडेट का संदेश मिलने पर सक्रिय हों
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Fetch इवेंट: Google Sheet सिंक और बाहरी API को बिना रुकावट सीधे नेटवर्क पर भेजें
self.addEventListener('fetch', (event) => {
  const req = event.request;

  // POST/PUT जैसी रिक्वेस्ट को कभी कैश न करें
  if (req.method !== 'GET') return;

  let reqUrl;
  try {
    reqUrl = new URL(req.url);
  } catch (err) {
    return;
  }

  // बाहरी लिंक (Google Apps Script लाइव सिंक, Fonts, Tailwind CDN) को सीधे नेटवर्क पर जाने दें
  // इससे ऑफलाइन होने पर भी Google Sheet API को कभी गलती से index.html नहीं मिलेगा
  if (reqUrl.origin !== self.location.origin) {
    return;
  }

  // Same-origin फाइलों के लिए Network-First रणनीति (इंटरनेट होने पर हमेशा ताज़ा ऐप दिखे)
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          // Query params (जैसे ?syncUrl=...) से डुप्लीकेट कैश बनने से बचाएं
          const cacheKey = req.mode === 'navigate' ? './index.html' : reqUrl.pathname;
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(cacheKey, clone))
            .catch(() => {});
        }
        return res;
      })
      .catch(() => {
        // ऑफलाइन होने पर कैश से फाइल दें
        if (req.mode === 'navigate') {
          return caches.match('./index.html', { ignoreSearch: true })
            .then((cached) => cached || caches.match('./', { ignoreSearch: true }));
        }
        return caches.match(req, { ignoreSearch: true })
          .then((cached) => cached || caches.match(reqUrl.pathname));
      })
  );
});