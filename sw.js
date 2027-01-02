// वीर तेजाजी - गोदारा डेयरी फार्म — PWA Service Worker (Offline एवं Safe Sync)
// कैश वर्ज़न v5: GitHub Pages अपडेट होने पर सभी मोबाइलों में नया ऐप अपने-आप लोड होगा
const CACHE_NAME = 'godara-dairy-v5';

// ऐप की मुख्य स्थानीय फाइलें जिन्हें ऑफलाइन चलाने के लिए कैश किया जाता है
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png'
];

/**
 * Install इवेंट: प्रत्येक फाइल को अलग-अलग सुरक्षित कैश करता है
 * ताकि यदि कोई फाइल (जैसे icon.png) न भी मिले तो भी पूरा ऐप सफलतापूर्वक इंस्टॉल हो जाए
 */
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
            // किसी एक फाइल के उपलब्ध न होने पर बाकी कैशिंग जारी रखें
          }
        })
      );
    })
  );
  // नए Service Worker को तुरंत सक्रिय स्थिति में भेजें
  self.skipWaiting();
});

/**
 * Activate इवेंट: पुराने कैश वर्ज़न (v1, v2, v3, v4) को स्वतः हटाता है
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

/**
 * क्लाइंट से संदेश मिलने पर तुरंत नया वर्ज़न सक्रिय करने का विकल्प
 */
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/**
 * Fetch इवेंट: Network-First रणनीति
 * - Google Sheet सिंक API, Fonts और Tailwind CDN को बिना रोके सीधे इंटरनेट पर भेजता है
 * - अपनी फाइलों को इंटरनेट होने पर ताज़ा लाता है और ऑफलाइन होने पर कैश से देता है
 */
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

  // बाहरी सर्वर (Google Apps Script, Google Fonts, Tailwind CDN आदि) को सीधे नेटवर्क पर जाने दें
  if (reqUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          // ?sync=... जैसे query params से डुप्लीकेट कैश बनने से रोकने के लिए साफ़ कुंजी रखें
          const cacheKey = req.mode === 'navigate' ? './index.html' : reqUrl.pathname;
          caches.open(CACHE_NAME)
            .then((cache) => cache.put(cacheKey, clone))
            .catch(() => {});
        }
        return res;
      })
      .catch(() => {
        // ऑफलाइन होने पर कैश से सुरक्षित उत्तर लौटाएँ
        if (req.mode === 'navigate') {
          return caches.match('./index.html', { ignoreSearch: true })
            .then((cached) => cached || caches.match('./', { ignoreSearch: true }));
        }
        return caches.match(req, { ignoreSearch: true })
          .then((cached) => cached || caches.match(reqUrl.pathname));
      })
  );
});