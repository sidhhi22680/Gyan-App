// Gyan App service worker
// App page: network-first (update turant), slow net par 4 sec baad cache se khulta hai.
// Baaki files (icons, manifest): cache se turant, peeche se update.
// Google Fonts: cache, taaki offline bhi font dikhe. Firebase / baaki sites: kabhi cache nahi.
var V = 'gyan-v2';
var APP = 'app-' + V, FONTS = 'fonts-' + V;
var CORE = ['./', 'index.html', 'manifest.json'];
var NET_WAIT = 4000;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(APP).then(function (c) {
    // Ek file na mile to bhi install na ruke
    return Promise.all(CORE.map(function (u) {
      return fetch(u, { cache: 'no-cache' }).then(function (r) { if (r.ok) return c.put(u, r) }).catch(function () {});
    }));
  }).then(function () { return self.skipWaiting() }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) {
    return Promise.all(k.filter(function (x) { return x !== APP && x !== FONTS }).map(function (x) { return caches.delete(x) }));
  }).then(function () {
    return self.registration.navigationPreload ? self.registration.navigationPreload.enable().catch(function () {}) : 0;
  }).then(function () { return self.clients.claim() }));
});

function okToCache(r) { return r && r.ok && r.status === 200 && r.type !== 'opaqueredirect' }
function put(name, key, r) {
  if (!okToCache(r)) return;
  var c = r.clone();
  caches.open(name).then(function (x) { return x.put(key, c) }).catch(function () {});
}

// Page: pehle net (4 sec tak), fir cache, fir cached index.html
function page(e) {
  var key = new URL(e.request.url); key.search = ''; key.hash = '';
  var net = Promise.resolve(e.preloadResponse).then(function (p) { return p || fetch(e.request) })
    .then(function (r) { put(APP, key.href, r); return r });
  var fromCache = function () {
    return caches.match(key.href).then(function (r) { return r || caches.match('index.html') }).then(function (r) { return r || caches.match('./') });
  };
  return new Promise(function (res) {
    var done = false;
    var t = setTimeout(function () {
      fromCache().then(function (r) { if (r && !done) { done = true; res(r) } });
    }, NET_WAIT);
    net.then(function (r) { clearTimeout(t); if (!done) { done = true; res(r) } })
      .catch(function () {
        clearTimeout(t);
        fromCache().then(function (r) {
          if (done) return; done = true;
          res(r || new Response('<meta charset="utf-8"><p style="font:18px sans-serif;padding:20px">इंटरनेट नहीं है। नेट चालू करके दोबारा खोलें।<br>No internet. Please reconnect and reopen.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
        });
      });
  });
}

// Chhoti files: cache se turant, peeche se naya
function stale(e, name) {
  return caches.match(e.request).then(function (hit) {
    var net = fetch(e.request).then(function (r) { put(name, e.request, r); return r });
    if (hit) { e.waitUntil(net.catch(function () {})); return hit }
    return net;
  });
}

self.addEventListener('fetch', function (e) {
  var q = e.request;
  if (q.method !== 'GET' || q.headers.has('range')) return;
  var u = new URL(q.url);
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { e.respondWith(stale(e, FONTS)); return }
  if (u.origin !== location.origin) return;                 // Firebase, APIs: browser khud sambhale
  if (q.cache === 'no-store' || u.search) {                  // online-check (?t=...) jaise request cache na hon
    if (q.mode === 'navigate') e.respondWith(page(e));
    return;
  }
  if (q.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname)) { e.respondWith(page(e)); return }
  if (/\/sw\.js$/.test(u.pathname)) return;
  e.respondWith(stale(e, APP));
});

// Page se "SKIP_WAITING" bheja jaye to naya version turant chalu
self.addEventListener('message', function (e) { if (e.data === 'SKIP_WAITING') self.skipWaiting() });
