/* Service worker (versión 202612160742)
   - Abre sin internet: guarda la app y los archivos de datos.
   - Con conexión busca primero lo nuevo (index.html y los .json). Si no responde en 4 segundos o no hay red, usa lo guardado.
   - Al publicar una versión nueva la app avisa "Hay una versión nueva" y se actualiza al tocar Actualizar. */
var VERSION = '202612160742';
var CACHE = 'selector-diagramas-' + VERSION;
var ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'config.json', 'avisos.json', 'vacaciones.json', 'locomotoras.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'sector/hp.svg', 'sector/ip.svg', 'sector/gp.svg'];
/* Planos de locomotoras (cada archivo con su ?v=huella). Se guardan uno por uno: si un plano no baja, la app se instala igual.
   Si la huella no cambió, se reutiliza la copia de la versión anterior y no se vuelve a descargar. */
var PLANOS = ["locomotoras/gt22cw/lubricacion.svg?v=d139e74a", "locomotoras/gt22cw/lubricacion.json?v=d139e74a", "locomotoras/gt22cw/refrigeracion.svg?v=5a9d3987", "locomotoras/gt22cw/refrigeracion.json?v=5a9d3987", "locomotoras/gt22cw/combustible.svg?v=339ac7f9", "locomotoras/gt22cw/combustible.json?v=339ac7f9"];
function guardarPlano(c, url) {
  return caches.match(url).then(function (m) {
    if (m) return c.put(url, m.clone());
    return c.add(url);
  }).catch(function () { });
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ASSETS).then(function () { return Promise.all(PLANOS.map(function (u) { return guardarPlano(c, u); })); });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE && k !== 'compartido'; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
function fresh(req) {
  var p = new URL(req.url).pathname;
  return req.mode === 'navigate' || /\.json$/.test(p) || /\/(index\.html)?$/.test(p);
}
function networkFirst(req) {
  return new Promise(function (resolve) {
    var done = false;
    function out(r) { if (!done && r) { done = true; resolve(r); } }
    function cached() { return caches.match(req, { ignoreSearch: true }).then(function (m) { return m || (req.mode === 'navigate' ? caches.match('index.html') : null); }); }
    var t = setTimeout(function () { cached().then(out); }, 4000);
    fetch(req, { cache: 'no-store' }).then(function (r) {
      clearTimeout(t);
      if (r && r.ok) { var c = r.clone(); caches.open(CACHE).then(function (ch) { ch.put(req, c); }); out(r); return; }
      cached().then(function (m) { out(m || r); });
    }).catch(function () { clearTimeout(t); cached().then(function (m) { out(m || Response.error()); }); });
  });
}
/* Los archivos de planos llevan la huella en la dirección (?v=): si cambian, la dirección cambia. Se sirven del caché sin pedir nada a la red. */
function cacheFirst(req) {
  return caches.match(req).then(function (m) {
    if (m) return m;
    return fetch(req).then(function (r) { if (r && r.ok) { var c = r.clone(); caches.open(CACHE).then(function (ch) { ch.put(req, c); }); } return r; });
  });
}
function staleWhileRevalidate(req) {
  return caches.match(req).then(function (m) {
    var net = fetch(req).then(function (r) { if (r && r.ok) { var c = r.clone(); caches.open(CACHE).then(function (ch) { ch.put(req, c); }); } return r; });
    return m || net;
  });
}
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method === 'POST' && /\/compartir$/.test(u.pathname)) {
    /* fotos compartidas desde Android: se guardan aparte y la app las toma al abrir (queda en el día de hoy) */
    e.respondWith((async function () {
      try {
        var fd = await e.request.formData(), fs = fd.getAll('fotos'), c = await caches.open('compartido'), n = 0;
        for (var i = 0; i < fs.length; i++) {
          var f = fs[i];
          if (f && f.size) { await c.put(new URL('cmp/' + Date.now() + '-' + (n++), self.registration.scope).href, new Response(f, { headers: { 'Content-Type': f.type || 'image/jpeg' } })); }
        }
      } catch (err) { }
      return Response.redirect(new URL('./?compartido=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/locomotoras\/.+/.test(u.pathname)) { e.respondWith(cacheFirst(e.request)); return; }
  e.respondWith(fresh(e.request) ? networkFirst(e.request) : staleWhileRevalidate(e.request));
});
