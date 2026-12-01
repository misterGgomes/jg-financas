/* Senha, trava automática, cópia de segurança. */
(function () {
  "use strict";
  var A = window.App, B = window.BancoLocal, $ = A.$, esc = A.esc;
  var PARADO = 5 * 60 * 1000, FUNDO = 3 * 60 * 1000;

  if (window.top !== window.self) { document.body.textContent = "Abra o JG Finanças direto pelo endereço dele."; return; }

  var senhaCampo = function (id, rotulo, auto) {
    return '<label class="fld">' + esc(rotulo) + '<input type="password" id="' + id + '" autocomplete="' + auto + '" autocapitalize="off" spellcheck="false" required></label>';
  };

  /* janela com campos; o erro aparece nela mesma */
  function dialogo(titulo, corpo, botao, fazer) {
    var f = $("frm"), d = $("dlg");
    f.innerHTML = "<h2>" + esc(titulo) + "</h2>" + corpo + '<p class="bad" id="t_erro" hidden></p><div class="actions"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn" id="t_can">Cancelar</button><button type="submit" class="btn pri" id="t_ok">' + esc(botao) + "</button></span></div>";
    $("t_can").onclick = function () { d.close(); };
    f.onsubmit = function (e) {
      e.preventDefault();
      var ok = $("t_ok"); ok.disabled = true;
      Promise.resolve().then(fazer).catch(function (err) {
        var el = $("t_erro"); if (!el) return;
        el.textContent = err && err.msg ? err.msg : "Não deu certo."; el.hidden = false; ok.disabled = false;
      });
    };
    if (!d.open) d.showModal();
  }
  var fechar = function () { $("dlg").close(); };

  /* ---------- entrada ---------- */
  function tela(html) {
    document.body.classList.add("trancado");
    $("titulo").textContent = "Entrar";
    $("sync").textContent = "";
    $("view").innerHTML = html;
  }
  function entrar() {
    $("sync").textContent = "Neste aparelho"; $("sync").classList.add("ok");
    armar();
    A.iniciar();
  }
  function enviarSenha(botao, aguarde, promessa) {
    var b = $(botao), antes = b.textContent, el = $("t_erro");
    b.disabled = true; b.textContent = aguarde; el.hidden = true;
    promessa().then(entrar, function (e) {
      b.disabled = false; b.textContent = antes;
      el.textContent = e && e.msg ? e.msg : "Não deu certo."; el.hidden = false;
    });
  }
  function telaCriar() {
    tela('<form class="panel tranca" id="t_form"><h2>Crie a sua senha</h2>' +
      '<p class="muted small">Ela protege os seus dados neste aparelho. Use pelo menos 8 caracteres; uma frase curta é mais forte e fácil de lembrar.</p>' +
      '<div class="note w">A senha não fica guardada em lugar nenhum. Se esquecer, não há como recuperar os dados.</div>' +
      senhaCampo("t_s1", "Senha nova", "new-password") + senhaCampo("t_s2", "Repita a senha", "new-password") +
      '<p class="bad" id="t_erro" hidden></p><button type="submit" class="btn pri" id="t_ok">Criar senha</button></form>');
    $("t_form").onsubmit = function (e) {
      e.preventDefault();
      enviarSenha("t_ok", "Criando…", function () {
        if ($("t_s1").value !== $("t_s2").value) return Promise.reject({ msg: "As duas senhas estão diferentes." });
        return B.criar($("t_s1").value).then(function () {
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
        });
      });
    };
  }
  function telaAbrir() {
    tela('<form class="panel tranca" id="t_form"><h2>Digite a sua senha</h2>' + senhaCampo("t_s1", "Senha", "current-password") +
      '<p class="bad" id="t_erro" hidden></p><button type="submit" class="btn pri" id="t_ok">Entrar</button>' +
      '<button type="button" class="elo" id="t_esq">Esqueci a senha</button></form>');
    $("t_form").onsubmit = function (e) {
      e.preventDefault();
      enviarSenha("t_ok", "Abrindo…", function () { return B.abrir($("t_s1").value); });
    };
    $("t_esq").onclick = apagarTudo;
    $("t_s1").focus();
  }

  /* ---------- trava automática ---------- */
  function armar() {
    var ultimo = Date.now(), saiu = 0;
    ["pointerdown", "keydown", "input", "scroll"].forEach(function (ev) {
      document.addEventListener(ev, function () { ultimo = Date.now(); }, { capture: true, passive: true });
    });
    setInterval(function () {
      if (A.ocupado) { ultimo = Date.now(); return; }
      if (Date.now() - ultimo > PARADO) location.reload();
    }, 10000);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) saiu = Date.now();
      else if (saiu && Date.now() - saiu > FUNDO) location.reload();
      else ultimo = Date.now();
    });
    /* voltar pelo histórico do navegador também pede a senha */
    window.addEventListener("pageshow", function (e) { if (e.persisted) location.reload(); });
  }

  /* ---------- ajustes ---------- */
  function salvarCopia() {
    B.exportar().then(function (copia) {
      var nome = "jg-financas-copia-" + A.hojeISO() + ".json";
      var url = URL.createObjectURL(new Blob([JSON.stringify(copia)], { type: "application/json" }));
      var a = document.createElement("a");
      a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      try { localStorage.setItem("jgfin:ultimaCopia", A.hojeISO()); } catch (e) {}
      A.toast("Cópia salva em Downloads"); A.render();
    }, function () { A.toast("Não consegui salvar a cópia."); });
  }
  function abrirCopia() { $("arqCopia").click(); }
  $("arqCopia").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    if (!f || !A.S.aberto) return;
    if (f.size > 5 * 1024 * 1024) { A.toast("Esse arquivo não parece ser uma cópia do app."); return; }
    f.text().then(function (t) {
      var obj = JSON.parse(t);
      dialogo("Abrir arquivo de dados", '<p class="muted small">Digite a senha ou o código desse arquivo.</p>' + senhaCampo("t_arq", "Senha do arquivo", "off"), "Abrir", function () {
        return B.lerCopia(obj, $("t_arq").value.trim()).then(function (c) {
          var quando = String(c.salvoEm || "").slice(0, 10);
          dialogo("Trocar os dados?", "<p>O arquivo tem " + c.total + " itens" + (quando ? ", salvo em " + esc(A.dataBR(quando)) : "") + ".</p>" +
            (B.total() ? '<div class="note w">Os ' + B.total() + " itens que estão neste aparelho serão substituídos.</div>" : ""), "Usar este arquivo", function () {
            return B.substituir(c.docs).then(function () { fechar(); A.toast("Dados carregados"); location.hash = "inicio"; });
          });
        });
      });
    }).catch(function () { A.toast("Esse arquivo não é uma cópia do JG Finanças."); });
  });
  function trocarSenha() {
    dialogo("Trocar senha", senhaCampo("t_a", "Senha atual", "current-password") + senhaCampo("t_s1", "Senha nova", "new-password") + senhaCampo("t_s2", "Repita a senha nova", "new-password") +
      '<p class="muted small">Cópias salvas antes continuam abrindo com a senha antiga.</p>', "Trocar", function () {
      if ($("t_s1").value !== $("t_s2").value) throw { msg: "As duas senhas novas estão diferentes." };
      return B.trocarSenha($("t_a").value, $("t_s1").value).then(function () { fechar(); A.toast("Senha trocada"); });
    });
  }
  function apagarTudo() {
    dialogo("Apagar tudo deste aparelho", '<div class="note w">Isso apaga os dados e a senha daqui. Sem uma cópia de segurança, não há volta.</div>' +
      '<label class="fld">Escreva APAGAR para confirmar<input type="text" id="t_conf" autocomplete="off" autocapitalize="characters"></label>', "Apagar", function () {
      if ($("t_conf").value.trim().toUpperCase() !== "APAGAR") throw { msg: "Escreva APAGAR para confirmar." };
      B.apagarTudo();
      try { localStorage.removeItem("jgfin:ultimaCopia"); localStorage.removeItem("jg_quem"); } catch (e) {}
      location.reload();
    });
  }
  window.Ajustes = { salvarCopia: salvarCopia, abrirCopia: abrirCopia, trocarSenha: trocarSenha, apagarTudo: apagarTudo };

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(function () {});
  if (!window.crypto || !window.crypto.subtle) tela('<div class="panel"><p>Este navegador não consegue proteger os dados. Abra pelo endereço que começa com https.</p></div>');
  else if (B.existe()) telaAbrir();
  else telaCriar();
})();
