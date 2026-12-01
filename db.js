/* Banco local criptografado: guarda tudo no aparelho, com a mesma forma de uso que o app já tinha.
   No armazenamento só existe o conteúdo cifrado; o conteúdo aberto fica apenas na memória. */
(function () {
  "use strict";
  var CHAVE = "jgfin:cofre", Cofre = window.Cofre;
  var docs = null, chave = null, sal = "", it = 0, subs = [], fila = Promise.resolve();

  var copia = function (o) { return JSON.parse(JSON.stringify(o)); };
  var novoId = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
  var tem = function (o, p) { return Object.prototype.hasOwnProperty.call(o, p); };
  var erro = function (msg) { return Promise.reject({ msg: msg }); };

  function guardado() {
    try { return JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { return null; }
  }
  function avisa() { subs.slice().forEach(function (f) { f(); }); }
  /* uma gravação de cada vez, para nenhuma passar por cima da outra */
  function naFila(f) { var r = fila.then(f); fila = r.catch(function () {}); return r; }

  function gravar(novo, k, s, n) {
    return Cofre.fechar(novo, k, s, n).then(function (c) {
      try { localStorage.setItem(CHAVE, JSON.stringify(c)); }
      catch (e) { throw { msg: "Não consegui salvar. O armazenamento do aparelho pode estar cheio." }; }
      docs = novo; chave = k; sal = s; it = n;
    });
  }
  function senhaFraca(s) {
    if (String(s || "").length < 8) return "A senha precisa de pelo menos 8 caracteres.";
    if (/^(.)\1+$/.test(s) || "01234567890123456789".indexOf(s) >= 0 || "98765432109876543210".indexOf(s) >= 0) return "Essa senha é fácil demais.";
    return "";
  }

  function criar(senha) {
    if (guardado()) return erro("Já existe uma senha neste aparelho.");
    var f = senhaFraca(senha);
    if (f) return erro(f);
    var s = Cofre.novoSal();
    return naFila(function () { return Cofre.derivar(senha, s, Cofre.ITER).then(function (k) { return gravar({}, k, s, Cofre.ITER); }); });
  }
  function abrir(senha) {
    var c = guardado();
    if (!Cofre.valido(c)) return erro("Os dados guardados neste aparelho estão danificados.");
    return Cofre.derivar(senha, c.sal, c.it).then(function (k) {
      return Cofre.abrir(c, k).then(function (d) { docs = d; chave = k; sal = c.sal; it = c.it; });
    }).catch(function () { throw { msg: "Senha errada." }; });
  }
  function trocarSenha(atual, nova) {
    var c = guardado(), f = senhaFraca(nova);
    if (f) return erro(f);
    return Cofre.derivar(atual, c.sal, c.it).then(function (k) { return Cofre.abrir(c, k); })
      .catch(function () { throw { msg: "A senha atual não confere." }; })
      .then(function () {
        var s = Cofre.novoSal();
        return naFila(function () { return Cofre.derivar(nova, s, Cofre.ITER).then(function (k) { return gravar(docs, k, s, Cofre.ITER); }); });
      });
  }

  /* aplica todas as operações ou nenhuma */
  function lote(ops) {
    return naFila(function () {
      if (!chave) throw { msg: "O app está trancado." };
      var novo = Object.assign({}, docs);
      ops.forEach(function (o) {
        if (o.op === "delete") delete novo[o.path];
        else if (o.op === "update") {
          if (!tem(novo, o.path)) throw { msg: "Esse item não existe mais." };
          novo[o.path] = Object.assign({}, novo[o.path], copia(o.data));
        } else novo[o.path] = copia(o.data);
      });
      return gravar(novo, chave, sal, it).then(avisa);
    });
  }

  function assina(montar, cb) {
    var f = function () { cb(montar()); };
    subs.push(f);
    setTimeout(f, 0);
    return function () { subs = subs.filter(function (x) { return x !== f; }); };
  }
  function doc(path) {
    var id = path.split("/").pop();
    return {
      id: id,
      set: function (d) { return lote([{ op: "set", path: path, data: d }]); },
      update: function (d) { return lote([{ op: "update", path: path, data: d }]); },
      delete: function () { return lote([{ op: "delete", path: path }]); },
      onSnapshot: function (cb) {
        return assina(function () {
          var d = tem(docs, path) ? copia(docs[path]) : undefined;
          return { id: id, exists: d !== undefined, data: function () { return d; } };
        }, cb);
      }
    };
  }
  function collection(c) {
    return {
      doc: function (id) { return doc(c + "/" + (id || novoId())); },
      add: function (d) { var r = doc(c + "/" + novoId()); return r.set(d).then(function () { return r; }); },
      onSnapshot: function (cb) {
        return assina(function () {
          var l = Object.keys(docs).filter(function (k) { return k.indexOf(c + "/") === 0; }).map(function (k) {
            var d = copia(docs[k]);
            return { id: k.slice(c.length + 1), data: function () { return d; } };
          });
          return { docs: l, metadata: { fromCache: false } };
        }, cb);
      }
    };
  }

  /* a cópia de segurança sai cifrada: só abre com a senha usada hoje */
  function exportar() {
    return fila.then(function () { return { app: "jg-financas", versao: 2, salvoEm: new Date().toISOString(), cofre: guardado() }; });
  }
  function conferirDocs(d) {
    if (!d || typeof d !== "object" || Array.isArray(d)) return 0;
    var ks = Object.keys(d);
    var bons = ks.every(function (k) {
      return /^[a-z]+\/[A-Za-z0-9_.-]+$/.test(k) && d[k] && typeof d[k] === "object" && !Array.isArray(d[k]);
    });
    return bons ? ks.length : 0;
  }
  function lerCopia(obj, senha) {
    if (!obj || obj.app !== "jg-financas" || !Cofre.valido(obj.cofre)) return erro("Esse arquivo não é uma cópia do JG Finanças.");
    return Cofre.derivar(senha, obj.cofre.sal, obj.cofre.it).then(function (k) { return Cofre.abrir(obj.cofre, k); })
      .catch(function () { throw { msg: "A senha desse arquivo não confere." }; })
      .then(function (d) {
        var n = conferirDocs(d);
        if (!n) throw { msg: "O arquivo não tem dados que o app reconheça." };
        return { total: n, docs: d, salvoEm: obj.salvoEm };
      });
  }
  /* troca todos os dados pelos do arquivo, mantendo a senha atual */
  function substituir(novos) {
    return naFila(function () {
      if (!chave) throw { msg: "O app está trancado." };
      return gravar(copia(novos), chave, sal, it).then(avisa);
    });
  }

  /* outra aba gravou: recarrega o conteúdo, ou tranca se a senha mudou */
  window.addEventListener("storage", function (e) {
    if (e.key !== CHAVE || !chave) return;
    var c = guardado();
    if (!c || c.sal !== sal) return location.reload();
    Cofre.abrir(c, chave).then(function (d) { docs = d; avisa(); }, function () { location.reload(); });
  });

  window.BancoLocal = {
    existe: function () { return localStorage.getItem(CHAVE) !== null; },
    criar: criar, abrir: abrir, trocarSenha: trocarSenha,
    doc: doc, collection: collection, lote: lote, novoId: novoId,
    exportar: exportar, lerCopia: lerCopia, substituir: substituir,
    apagarTudo: function () { localStorage.removeItem(CHAVE); },
    total: function () { return docs ? Object.keys(docs).length : 0; }
  };
})();
