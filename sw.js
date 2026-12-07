/* Faz o app abrir sem internet. Guarda só os arquivos do próprio app, nunca dados seus. */
"use strict";
var APP = "jg-app-v3", LEITORES = "jg-leitores-v1";
var ARQUIVOS = ["./", "app.css", "cofre.js", "db.js", "leitura.js", "app.js", "envio.js", "trava.js",
  "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(APP).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("jg-") === 0 && k !== APP && k !== LEITORES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function guardar(nome, req, res) {
  if (res.ok) { var c = res.clone(); caches.open(nome).then(function (x) { return x.put(req, c); }); }
  return res;
}
self.addEventListener("fetch", function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/vendor/") >= 0) {
    /* os leitores são grandes e não mudam: baixa uma vez só */
    e.respondWith(caches.match(req).then(function (r) { return r || fetch(req).then(function (res) { return guardar(LEITORES, req, res); }); }));
    return;
  }
  /* o app: primeiro a versão nova; sem internet, a guardada */
  e.respondWith(fetch(req, { cache: "no-cache" }).then(function (res) { return guardar(APP, req, res); }).catch(function () {
    return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || (req.mode === "navigate" ? caches.match("./") : Response.error()); });
  }));
});
