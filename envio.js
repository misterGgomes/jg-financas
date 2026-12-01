/* Botão Enviar: lê o arquivo no próprio aparelho, mostra o que entendeu e só lança com o seu ok. */
(function () {
  "use strict";
  var A = window.App, L = window.Leitura, B = window.BancoLocal, S = A.S, $ = A.$, esc = A.esc, brl = A.brl;
  var MAXIMO = 15 * 1024 * 1024, vez = 0, leitor = null, pdfjs = null;
  var abs = function (p) { return new URL(p, location.href).href; };
  var cent = function (v) { return Math.round(v * 100) / 100; };

  /* ---------- leitura ---------- */
  function andamento(t) { var el = $("e_andamento"); if (el) el.textContent = t; }

  function carregarScript(src) {
    return new Promise(function (ok, nao) {
      var s = document.createElement("script");
      s.src = src; s.onload = ok;
      s.onerror = function () { s.remove(); nao({ msg: "Não consegui carregar o leitor. Confira a internet na primeira vez." }); };
      document.head.appendChild(s);
    });
  }
  function prepararImagem(fonte, largura, altura) {
    var maior = Math.max(largura, altura), f = maior > 2400 ? 2400 / maior : (maior < 1200 ? 2 : 1);
    var c = document.createElement("canvas");
    c.width = Math.round(largura * f); c.height = Math.round(altura * f);
    var g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(fonte, 0, 0, c.width, c.height);
    return c;
  }
  async function reconhecer(telas) {
    if (!window.Tesseract) await carregarScript("vendor/tesseract.min.js");
    andamento("Preparando o leitor…");
    var falhou;
    var erro = new Promise(function (_, nao) { falhou = nao; });
    var criando = window.Tesseract.createWorker("por", 1, {
      workerPath: abs("vendor/worker.min.js"), corePath: abs("vendor"), langPath: abs("vendor"),
      logger: function (m) { if (m.status === "recognizing text") andamento("Lendo… " + Math.round(m.progress * 100) + "%"); },
      errorHandler: function (e) { falhou(e); }
    });
    leitor = await Promise.race([criando, erro]);
    try {
      var texto = [];
      for (var i = 0; i < telas.length; i++) texto.push((await Promise.race([leitor.recognize(telas[i]), erro])).data.text);
      return texto.join("\n");
    } finally { var w = leitor; leitor = null; if (w) w.terminate(); }
  }
  async function lerImagem(file) {
    var url = URL.createObjectURL(file), img = new Image();
    try {
      await new Promise(function (ok, nao) { img.onload = ok; img.onerror = function () { nao({ msg: "Não consegui abrir essa imagem." }); }; img.src = url; });
      return { texto: await reconhecer([prepararImagem(img, img.naturalWidth, img.naturalHeight)]) };
    } finally { URL.revokeObjectURL(url); }
  }
  async function carregarPdf() {
    if (pdfjs) return pdfjs;
    pdfjs = await import(abs("vendor/pdf.min.mjs"));
    /* o leitor de PDF nasce de um blob para herdar a mesma trava de rede da página */
    var blob = new Blob(['import "' + abs("vendor/pdf.worker.min.mjs") + '";'], { type: "text/javascript" });
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(URL.createObjectURL(blob), { type: "module" });
    return pdfjs;
  }
  async function lerPdf(dados) {
    var P = await carregarPdf();
    var tarefa = P.getDocument({ data: dados, isEvalSupported: false, verbosity: 0 }), doc;
    try { doc = await tarefa.promise; }
    catch (e) { throw { msg: e && e.name === "PasswordException" ? "Esse PDF tem senha. Salve uma cópia sem senha e envie de novo." : "Não consegui abrir esse PDF." }; }
    try {
      var linhas = [], paginas = Math.min(doc.numPages, 40);
      for (var n = 1; n <= paginas; n++) {
        andamento("Lendo página " + n + " de " + paginas + "…");
        var c = await (await doc.getPage(n)).getTextContent();
        linhas = linhas.concat(L.linhasDoPdf(c.items.map(function (i) { return { s: i.str, x: i.transform[4], y: i.transform[5] }; })));
      }
      var texto = linhas.map(function (x) { return x.t; }).join("\n");
      if (texto.length > 40) return { texto: texto, linhas: linhas };
      /* PDF que é só imagem */
      var telas = [];
      for (var p = 1; p <= Math.min(doc.numPages, 3); p++) {
        var pg = await doc.getPage(p), vp = pg.getViewport({ scale: 2 }), cv = document.createElement("canvas");
        cv.width = vp.width; cv.height = vp.height;
        await pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise;
        telas.push(cv);
      }
      return { texto: await reconhecer(telas) };
    } finally { tarefa.destroy(); }
  }
  function decodificar(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { return new TextDecoder("windows-1252").decode(buf); }
  }
  async function ler(file) {
    var buf = new Uint8Array(await file.arrayBuffer()), nome = (file.name || "").toLowerCase();
    var assinatura = String.fromCharCode.apply(null, buf.subarray(0, 5));
    if (assinatura === "%PDF-") return lerPdf(buf);
    if (/\.(ofx|csv|txt)$/.test(nome)) {
      var t = decodificar(buf), ofx = /<STMTTRN>/i.test(t), itens = ofx ? L.parseOFX(t) : L.parseCSV(t);
      if (!itens.length) throw { msg: "Não encontrei lançamentos nesse arquivo. Use o extrato em PDF do Bradesco, OFX ou CSV." };
      return { texto: "", extrato: { itens: itens, falhas: 0, titular: "", saldos: ofx ? L.saldoOFX(t) : itens.saldos } };
    }
    return lerImagem(file);
  }

  /* ---------- fluxo ---------- */
  function janela(html) {
    var f = $("frm"), d = $("dlg");
    f.innerHTML = html; f.onsubmit = function (e) { e.preventDefault(); };
    if (!d.open) d.showModal();
    var c = $("e_can"); if (c) c.onclick = function () { d.close(); };
  }
  function cancelar() {
    vez++; A.ocupado = false;
    if (leitor) { var w = leitor; leitor = null; w.terminate(); }
  }
  $("dlg").addEventListener("close", function () { if (A.ocupado) cancelar(); });

  async function processar(file) {
    if (file.size > MAXIMO) { A.toast("Arquivo grande demais (máximo 15 MB)."); return; }
    var minha = ++vez; A.ocupado = true;
    janela('<h2>Lendo o arquivo</h2><p class="muted" id="e_andamento">Aguarde…</p><p class="muted small">A leitura acontece neste aparelho. Nada é enviado para a internet.</p><div class="actions"><span></span><button type="button" class="btn" id="e_can">Cancelar</button></div>');
    try {
      var r = await ler(file);
      if (minha !== vez) return;
      A.ocupado = false;
      if (!r.extrato && L.detectar(r.texto) === "extrato") {
        var e = L.extratoBradesco(r.linhas || r.texto.split("\n"));
        if (e.itens.length) r.extrato = e;
      }
      if (!r.extrato && !r.texto.trim()) throw { msg: "Não consegui ler nada. Tente uma foto mais nítida, de frente e com boa luz." };
      revisar(r, r.extrato ? "extrato" : L.detectar(r.texto));
    } catch (e) {
      if (minha !== vez) return;
      A.ocupado = false; console.error(e);
      janela('<h2>Não deu certo</h2><p>' + esc(e && e.msg ? e.msg : "Não consegui ler esse arquivo.") + '</p><div class="actions"><span></span><button type="button" class="btn pri" id="e_can">Fechar</button></div>');
    }
  }

  /* ---------- conferência ---------- */
  var TIPOS = { comprovante: "Comprovante de pagamento", mercado: "Cupom de compra", conta: "Conta ou boleto a pagar", extrato: "Extrato do banco" };
  function campo(id, rotulo, valor, tipo, extra) {
    return '<label class="fld">' + esc(rotulo) + '<input type="' + (tipo || "text") + '" id="' + id + '" value="' + esc(valor || "") + '"' + (extra || "") + '></label>';
  }
  var dinheiro = function (id, rotulo, v) { return campo(id, rotulo, A.fmtIn(v), "text", ' inputmode="decimal" placeholder="0,00"'); };
  function lista(id, rotulo, opcoes, atual) {
    return '<label class="fld">' + esc(rotulo) + '<select id="' + id + '">' + opcoes.map(function (o) {
      var v = Array.isArray(o) ? o : [o, o];
      return '<option value="' + esc(v[0]) + '"' + (v[0] === atual ? " selected" : "") + ">" + esc(v[1]) + "</option>";
    }).join("") + "</select></label>";
  }
  var marca = function (id, rotulo, sim) { return '<label class="fld c"><input type="checkbox" id="' + id + '"' + (sim ? " checked" : "") + ">" + esc(rotulo) + "</label>"; };
  var val = function (id) { var el = $(id); return el ? el.value.trim() : ""; };
  var marcado = function (id) { var el = $(id); return !!el && el.checked; };
  var mesDe = function (d) { return d.slice(0, 7); };
  var mesCurto = function (m) { return m.slice(5, 7) + "/" + m.slice(0, 4); };

  function repetido(tipo, v, d, ctl) {
    return S.env.filter(function (x) { return (ctl && x.ctl === ctl) || (x.tipo === tipo && Math.abs(x.valor - v) < 0.005 && x.data === d); })[0];
  }
  function aviso(tipo, v, d, ctl) {
    var r = v > 0 && repetido(tipo, v, d, ctl);
    return r ? '<div class="note w">Você já lançou um envio igual (' + esc(brl(r.valor)) + ", " + esc(A.dataBR(r.data)) + ") no dia " + esc(A.dataBR(r.quando)) + ". Confirme só se for outro pagamento.</div>" : "";
  }
  function registro(tipo, v, d, nome, ctl) {
    return { op: "set", path: "envios/" + B.novoId(), data: { tipo: tipo, valor: v, data: d, nome: nome, ctl: ctl || "", quando: A.hojeISO() } };
  }
  var novoLanc = function (d) { return { op: "set", path: "lancamentos/" + B.novoId(), data: Object.assign({ tipo: "gasto", fixo: false, teto: false, criado: Date.now() }, d) }; };
  function lerBase(comData) {
    var v = A.num(val("e_valor")), d = val("e_data");
    if (!(v > 0)) throw { msg: "Informe o valor." };
    if (comData && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw { msg: "Informe a data." };
    return { v: cent(v), d: d };
  }

  var FORMS = {
    comprovante: function (r) {
      var c = L.comprovante(r.texto), cand = L.candidatos(c, r.texto, S.lanc, S.div), data = c.data || A.hojeISO();
      var contas = [["", "Nenhuma"]].concat(cand.contas.map(function (o) { return [o.x.id, o.x.nome + " · " + brl(o.x.valor) + " · " + mesCurto(o.x.mes)]; }));
      var dividas = [["", "Nenhuma"]].concat(cand.dividas.map(function (o) { return [o.x.id, o.x.credor + (+o.x.total ? " · deve " + brl(o.x.total) : "")]; }));
      return {
        html: aviso("comprovante", c.valor, data, c.id) + dinheiro("e_valor", "Valor pago", c.valor) + campo("e_data", "Data do pagamento", data, "date") +
          campo("e_nome", "Quem recebeu", c.nome) + lista("e_conta", "Dar baixa na conta", contas, cand.conta) +
          lista("e_div", "Abater na dívida", dividas, cand.divida) + '<div id="e_quitarbox">' + marca("e_quitar", "Quitou a dívida inteira", false) + "</div>" +
          '<div id="e_novobox">' + lista("e_cat", "Categoria do gasto", A.CATS, "Outros") + lista("e_quem", "Quem pagou", A.pessoas(), A.quemPadrao()) + "</div>" +
          '<div class="note" id="e_resumo"></div>',
        ligar: function () {
          function atualizar(mudouDivida) {
            var d = A.achar(S.div, val("e_div")), conta = A.achar(S.lanc, val("e_conta")), v = A.num(val("e_valor"));
            $("e_quitarbox").hidden = !d;
            if (d && mudouDivida) $("e_quitar").checked = !+d.parcela && v >= 0.85 * (+d.total);
            $("e_novobox").hidden = !!(conta || d);
            var t = [];
            if (conta) t.push("marcar " + conta.nome + " (" + mesCurto(conta.mes) + ") como paga");
            if (d) t.push(marcado("e_quitar") ? "dar " + d.credor + " como quitada" : "deixar " + d.credor + " devendo " + brl(Math.max(0, (+d.total || 0) - v)));
            if (!conta && !d) t.push("lançar como gasto do mês, sem dar baixa em nada");
            $("e_resumo").textContent = "Ao confirmar: " + t.join(" e ") + ".";
          }
          $("e_div").onchange = function () { atualizar(true); };
          $("e_valor").onchange = function () { atualizar(true); };
          $("e_conta").onchange = $("e_quitar").onchange = function () { atualizar(false); };
          atualizar(true);
        },
        salvar: function () {
          var b = lerBase(true), nome = val("e_nome"), conta = A.achar(S.lanc, val("e_conta")), d = A.achar(S.div, val("e_div")), ops = [];
          if (conta) ops.push({ op: "update", path: "lancamentos/" + conta.id, data: { pago: true, valor: b.v, pagoEm: b.d } });
          if (d) {
            var resta = marcado("e_quitar") ? 0 : cent(Math.max(0, (+d.total || 0) - b.v));
            var semSaldo = !(+d.total) && !marcado("e_quitar");
            ops.push({ op: "update", path: "dividas/" + d.id, data: {
              total: resta, quitada: !semSaldo && resta <= 0.005,
              obs: (d.obs ? d.obs + ". " : "") + "Pago em " + A.dataBR(b.d) + ": " + brl(b.v) } });
            if (!conta) ops.push(novoLanc({ mes: mesDe(b.d), nome: d.credor, valor: b.v, categoria: "Dívida", venc: +b.d.slice(8), pago: true, pagoEm: b.d }));
          }
          if (!conta && !d) {
            A.guardaQuem(val("e_quem"));
            ops.push(novoLanc({ mes: mesDe(b.d), nome: nome || val("e_cat"), valor: b.v, categoria: val("e_cat"), quem: val("e_quem"), real: true, pago: true, dia: +b.d.slice(8), data: b.d }));
          }
          ops.push(registro("comprovante", b.v, b.d, nome, L.comprovante(r.texto).id));
          return { ops: ops, mes: conta ? conta.mes : mesDe(b.d), ok: conta || d ? "Baixa feita" : "Gasto lançado" };
        }
      };
    },

    mercado: function (r) {
      var c = L.cupom(r.texto), data = c.data || A.hojeISO();
      return {
        html: aviso("mercado", c.valor, data) + dinheiro("e_valor", "Total da compra", c.valor) + campo("e_data", "Data", data, "date") + campo("e_nome", "Loja", c.nome) +
          lista("e_cat", "Categoria", A.CATS, "Mercado") + lista("e_quem", "Quem comprou", A.pessoas(), A.quemPadrao()) +
          '<p class="muted small">Cupom amassado ou apagado engana a leitura. Confira o total.</p>',
        salvar: function () {
          var b = lerBase(true), cat = val("e_cat"), nome = val("e_nome") || cat;
          A.guardaQuem(val("e_quem"));
          return { ops: [novoLanc({ mes: mesDe(b.d), nome: nome, valor: b.v, categoria: cat, quem: val("e_quem"), real: true, pago: true, dia: +b.d.slice(8), data: b.d }),
            registro("mercado", b.v, b.d, nome)], mes: mesDe(b.d), ok: "Compra lançada em " + cat };
        }
      };
    },

    conta: function (r) {
      var c = L.conta(r.texto);
      function existentes(mes, atual) {
        var l = S.lanc.filter(function (x) { return x.mes === mes && x.tipo === "gasto" && !x.teto && !x.real && !x.pago; });
        var U = L.chaveNome(r.texto);
        var achada = l.filter(function (x) { return L.chaveNome(x.nome).split(" ").some(function (p) { return p.length >= 4 && p !== "CONTA" && U.indexOf(p) >= 0; }); });
        return { opcoes: [["", "Criar uma conta nova"]].concat(l.map(function (x) { return [x.id, "Atualizar " + x.nome + " · " + brl(x.valor)]; })), atual: atual !== undefined ? atual : (achada.length === 1 ? achada[0].id : "") };
      }
      var ex = existentes(mesDe(c.data || A.hojeISO()));
      return {
        html: dinheiro("e_valor", "Valor", c.valor) + campo("e_data", "Vencimento", c.data, "date") + lista("e_conta", "No mês do vencimento", ex.opcoes, ex.atual) +
          '<div id="e_novobox">' + campo("e_nome", "Nome da conta", c.nome) + lista("e_cat", "Categoria", A.CATS, "Contas") + marca("e_fixo", "Repete todo mês", false) + "</div>",
        ligar: function () {
          var ver = function () { $("e_novobox").hidden = !!val("e_conta"); };
          $("e_conta").onchange = ver;
          $("e_data").onchange = function () {
            var n = existentes(mesDe(val("e_data") || A.hojeISO()));
            $("e_conta").innerHTML = n.opcoes.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + "</option>"; }).join("");
            $("e_conta").value = n.atual; ver();
          };
          ver();
        },
        salvar: function () {
          var b = lerBase(true), conta = A.achar(S.lanc, val("e_conta"));
          if (conta) return { ops: [{ op: "update", path: "lancamentos/" + conta.id, data: { valor: b.v, venc: +b.d.slice(8) } }], mes: conta.mes, ok: "Conta atualizada" };
          var nome = val("e_nome");
          if (!nome) throw { msg: "Dê um nome para a conta." };
          return { ops: [novoLanc({ mes: mesDe(b.d), nome: nome, valor: b.v, categoria: val("e_cat"), venc: +b.d.slice(8), fixo: marcado("e_fixo"), pago: false, quem: "" })], mes: mesDe(b.d), ok: "Conta a pagar criada" };
        }
      };
    },

    extrato: function (r) {
      var e = r.extrato, regras = S.regras;
      var itens = L.preparar(e.itens.map(function (x) { return Object.assign({}, x); }), regras, e.titular);
      var porMes = {};
      itens.forEach(function (x) { (porMes[x.d.slice(0, 7)] = porMes[x.d.slice(0, 7)] || []).push(x); });
      var meses = Object.keys(porMes).sort();
      var inicio = S.lanc.map(function (x) { return x.mes; }).sort()[0] || "";
      var juntos = {};
      meses.forEach(function (m) { juntos[m] = L.juntar(S.ext[m] || [], porMes[m]); });
      var baixas = L.sugerirBaixas(S.lanc, [].concat.apply([], meses.map(function (m) { return juntos[m].itens; })));
      var datas = itens.map(function (x) { return x.d; }).sort();
      /* um extrato antigo importado depois não apaga o saldo mais novo do mesmo mês */
      var saldos = {};
      meses.forEach(function (m) {
        var novo = (e.saldos || {})[m], velho = S.exSaldo[m];
        saldos[m] = novo && !(velho && velho.d > novo.d) ? novo : velho;
      });
      return {
        html: '<p>' + itens.length + " lançamentos, de " + esc(A.dataBR(datas[0])) + " a " + esc(A.dataBR(datas[datas.length - 1])) + ".</p>" +
          (e.falhas ? '<div class="note w">' + e.falhas + " linha(s) não fecharam com o saldo. Confira o extrato depois de importar.</div>" : "") +
          "<h3>Meses para importar</h3>" + meses.map(function (m, i) {
            return marca("e_mes" + i, mesCurto(m) + ": " + juntos[m].novos.length + " novos de " + porMes[m].length, !inicio || m >= inicio) +
              (saldos[m] ? '<p class="muted small">Saldo na conta em ' + esc(A.dataBR(saldos[m].d)) + ": " + esc(brl(saldos[m].v)) + "</p>" : "");
          }).join("") +
          (baixas.length ? "<h3>Contas que aparecem pagas no extrato</h3>" + baixas.map(function (b, i) {
            return marca("e_bx" + i, b.conta.nome + " (" + mesCurto(b.conta.mes) + ") " + brl(b.conta.valor) + " · saiu " + brl(b.item.v) + " em " + A.dataBR(b.item.d) + " para " + b.item.t, true);
          }).join("") : '<p class="muted small">Nenhuma conta em aberto bateu com o extrato.</p>'),
        salvar: function () {
          var ops = [], escolhidos = meses.filter(function (m, i) { return marcado("e_mes" + i); });
          if (!escolhidos.length) throw { msg: "Marque pelo menos um mês." };
          var mudouSaldo = false;
          escolhidos.forEach(function (m) {
            var dados = { itens: juntos[m].itens }, s = saldos[m], velho = S.exSaldo[m];
            if (s) { dados.saldo = s; if (!velho || velho.d !== s.d || velho.v !== s.v) mudouSaldo = true; }
            ops.push({ op: "set", path: "extrato/" + m, data: dados });
          });
          baixas.forEach(function (b, i) {
            if (marcado("e_bx" + i) && escolhidos.indexOf(b.item.d.slice(0, 7)) >= 0) ops.push({ op: "update", path: "lancamentos/" + b.conta.id, data: { pago: true, pagoEm: b.item.d } });
          });
          var novos = escolhidos.reduce(function (t, m) { return t + juntos[m].novos.length; }, 0);
          return { ops: ops, mes: escolhidos[escolhidos.length - 1], ok: novos ? novos + " lançamentos importados" : (mudouSaldo ? "Saldo atualizado pelo extrato" : "Esse extrato já estava importado") };
        }
      };
    }
  };

  function revisar(r, tipo) {
    var tipos = (r.texto ? ["comprovante", "mercado", "conta"] : []).concat(r.extrato ? ["extrato"] : []);
    var form = FORMS[tipo](r);
    janela("<h2>Confira antes de lançar</h2>" + (tipos.length > 1 ? lista("e_tipo", "O que é isto", tipos.map(function (t) { return [t, TIPOS[t]]; }), tipo) : "<p><strong>" + TIPOS[tipo] + "</strong></p>") +
      form.html + (r.texto ? '<details><summary>Ver o texto lido</summary><pre class="lido">' + esc(r.texto.slice(0, 4000)) + "</pre></details>" : "") +
      '<p class="bad" id="e_erro" hidden></p><div class="actions"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn" id="e_can">Cancelar</button><button type="submit" class="btn pri" id="e_ok">Confirmar</button></span></div>');
    if ($("e_tipo")) $("e_tipo").onchange = function () { revisar(r, this.value); };
    if (form.ligar) form.ligar();
    $("frm").onsubmit = function (ev) {
      ev.preventDefault();
      var falha = function (e) { var el = $("e_erro"); if (!el) return; el.textContent = e && e.msg ? e.msg : "Não consegui salvar."; el.hidden = false; $("e_ok").disabled = false; };
      try {
        var s = form.salvar();
        $("e_ok").disabled = true;
        B.lote(s.ops).then(function () {
          $("dlg").close(); S.mes = s.mes; A.toast(s.ok);
          if (location.hash !== "#mes") location.hash = "mes"; else A.render();
        }, falha);
      } catch (e) { falha(e); }
    };
  }

  $("arq").addEventListener("change", function () { var f = this.files && this.files[0]; this.value = ""; if (f && S.aberto) processar(f); });
  window.Envio = { escolher: function () { $("arq").click(); }, processar: processar };
})();
