// Soccer Slime offline support.
// The game page is fetched fresh when online (so updates arrive) and served from the cache when offline.
// Scripts and icons are served from the cache and refreshed in the background.
// Online services (accounts, cloud saves, online play) are never cached.
var CACHE = 'soccer-slime-v5'; // v4: fonts are no longer cached here (old saved copies broke them)
var CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'app-icon.png',
  'fonts/fonts.css',
  'fonts/LilitaOne.woff2',
  'fonts/Fredoka.woff2',
  'fonts/Nunito.woff2',
  'https://cdnjs.cloudflare.com/ajax/libs/react/18.3.1/umd/react.production.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.3.1/umd/react-dom.production.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'
];
var CACHE_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net']; // Google Fonts go straight to the browser, never through here

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // one failed file must not stop the rest from being saved
    return Promise.all(CORE.map(function (u) {
      var cross = u.indexOf('http') === 0;
      // cross-site files come back "opaque", which cache.add refuses, so fetch and put them directly
      return fetch(new Request(u, cross ? { mode: 'no-cors' } : {})).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) return c.put(u, res);
      }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var same = url.origin === self.location.origin;
  if (!same && CACHE_HOSTS.indexOf(url.hostname) < 0) return; // Firebase, relay, Gemini etc. go straight to the network

  // the game page: network first, saved copy when offline
  if (req.mode === 'navigate' || (same && (url.pathname === '/' || url.pathname.endsWith('/index.html')))) {
    // each page is saved under its own address, so the soccer game and Slime Pinball don't overwrite each other
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (r) {
        return r || (url.pathname.indexOf('/pinball') === 0 ? caches.match('/pinball/') : caches.match('index.html').then(function (r2) { return r2 || caches.match('./'); }));
      });
    }));
    return;
  }

  // everything else: cache first, refresh in the background
  e.respondWith(caches.match(req).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && (res.ok || res.type === 'opaque')) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
