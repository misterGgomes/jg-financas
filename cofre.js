/* Criptografia dos dados: a senha vira uma chave (PBKDF2) e o conteúdo é fechado com AES-GCM. */
(function (raiz) {
  "use strict";
  var ITER = 600000, ROTULO = "jg-financas:v1";
  var cripto = raiz.crypto || (typeof require === "function" ? require("crypto").webcrypto : null);
  var texto = function (s) { return new TextEncoder().encode(s); };

  function paraB64(b) {
    var u = new Uint8Array(b), s = "";
    for (var i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  }
  function deB64(s) {
    var b = atob(s), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u;
  }
  var novoSal = function () { return paraB64(cripto.getRandomValues(new Uint8Array(16))); };

  function derivar(senha, sal, it) {
    return cripto.subtle.importKey("raw", texto(String(senha).normalize("NFC")), "PBKDF2", false, ["deriveKey"]).then(function (base) {
      return cripto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: deB64(sal), iterations: it },
        base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  /* cada gravação usa um vetor novo */
  function fechar(obj, chave, sal, it) {
    var iv = cripto.getRandomValues(new Uint8Array(12));
    return cripto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: texto(ROTULO) }, chave, texto(JSON.stringify(obj)))
      .then(function (c) { return { v: 1, it: it, sal: sal, iv: paraB64(iv), dados: paraB64(c) }; });
  }
  function valido(c) {
    return !!c && c.v === 1 && Number.isInteger(c.it) && c.it >= 100000 && c.it <= 3000000 &&
      typeof c.sal === "string" && typeof c.iv === "string" && typeof c.dados === "string";
  }
  function abrir(c, chave) {
    return cripto.subtle.decrypt({ name: "AES-GCM", iv: deB64(c.iv), additionalData: texto(ROTULO) }, chave, deB64(c.dados))
      .then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }

  var api = { ITER: ITER, novoSal: novoSal, derivar: derivar, fechar: fechar, abrir: abrir, valido: valido };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.Cofre = api;
})(this);
