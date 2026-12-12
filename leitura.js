/* Leitura de extrato, comprovante, cupom e boleto. Só funções puras: texto entra, dados saem. */
(function (raiz) {
  "use strict";
  function limpa(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function norm(s) { return semAcento(s).toUpperCase(); }
  function centavos(a, b) { return Math.abs(a - b) < 0.005; }
  function numBR(s) { return Math.round(parseFloat(String(s).replace(/\./g, "").replace(",", ".")) * 100) / 100; }
  function mesAnt(m) { var a = +m.slice(0, 4), n = +m.slice(5) - 1; if (!n) { a--; n = 12; } return a + "-" + String(n).padStart(2, "0"); }

  /* ---------- extrato ---------- */
  /* saldo da conta no fim de cada mês: vale a data mais nova e, no mesmo dia, a linha que vem depois */
  function anotaSaldo(saldos, d, v) { var m = d.slice(0, 7); if (!saldos[m] || d >= saldos[m].d) saldos[m] = { d: d, v: v }; }
  function saldoOFX(t) {
    var out = {}, b = /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|$)/i.exec(t);
    if (!b) return out;
    var v = /<BALAMT>\s*(-?[\d.,]+)/i.exec(b[1]), d = /<DTASOF>\s*(\d{4})(\d{2})(\d{2})/i.exec(b[1]);
    v = v ? parseFloat(v[1].replace(",", ".")) : NaN;
    if (d && isFinite(v)) anotaSaldo(out, d[1] + "-" + d[2] + "-" + d[3], v);
    return out;
  }
  function parseOFX(t) {
    var out = [], re = /<STMTTRN>([\s\S]*?)(?=<STMTTRN>|<\/BANKTRANLIST>|$)/gi, m;
    var tag = function (b, n) { var r = new RegExp("<" + n + ">([^<\\r\\n]*)", "i").exec(b); return r ? r[1].trim() : ""; };
    while ((m = re.exec(t))) {
      var b = m[1], v = parseFloat(tag(b, "TRNAMT").replace(",", ".")), d = tag(b, "DTPOSTED");
      if (!isFinite(v) || !v || d.length < 8) continue;
      var desc = limpa(tag(b, "MEMO") || tag(b, "NAME"));
      out.push({ d: d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8), t: desc, v: Math.abs(v), e: v > 0 ? 1 : 0, k: tag(b, "FITID") || desc });
    }
    return out;
  }
  function parseCSV(t) {
    var out = [], cur = null, din = /^-?[\d.]*\d,\d{2}$/, saldos = {};
    var val = function (s) { return Math.abs(numBR(s)); };
    t.split(/\r?\n/).forEach(function (line) {
      var sep = line.indexOf(";") >= 0 ? ";" : "\t";
      var c = line.split(sep).map(function (x) { return x.replace(/^"|"$/g, "").trim(); });
      var d = /^(\d{2})\/(\d{2})\/(\d{2,4})$/.exec(c[0] || "");
      if (!d) { if (cur && !c[0] && c[1] && !din.test(c[1])) cur.t = limpa(cur.t + " " + c[1]); return; }
      cur = null;
      if (/saldo anterior|^total/i.test(c[1] || "")) return;
      var v = 0, e = 0;
      if (c.length >= 6) { if (din.test(c[4])) { v = val(c[4]); } else if (din.test(c[3])) { v = val(c[3]); e = c[3].charAt(0) === "-" ? 0 : 1; } }
      else { for (var i = 2; i < c.length; i++) if (din.test(c[i])) { v = val(c[i]); e = c[i].charAt(0) === "-" ? 0 : 1; break; } }
      if (!v) return;
      cur = { d: (d[3].length === 2 ? "20" + d[3] : d[3]) + "-" + d[2] + "-" + d[1], t: limpa(c[1]), v: v, e: e, k: c.length >= 6 ? c[2] : "" };
      out.push(cur);
      if (c.length >= 6 && din.test(c[5])) anotaSaldo(saldos, cur.d, numBR(c[5]));
    });
    out.forEach(function (x) { x.k = x.k || x.t; });
    out.saldos = saldos;
    return out;
  }

  /* Extrato do Bradesco em PDF, já em linhas de texto. A direção sai do saldo, que também confere a leitura. */
  function extratoBradesco(linhas) {
    var fim = /^(.*?)\s*\b(\d{6,8})\s+(-?[\d.]*\d,\d{2})\s+(-?[\d.]*\d,\d{2})$/;
    var out = [], partes = [], dia = "", saldo = null, falhas = 0, ultimo = null, titular = "", saldos = {};
    for (var i = 0; i < linhas.length; i++) {
      var bruta = linhas[i], perto = !!(bruta && bruta.perto), ln = limpa(bruta && bruta.t !== undefined ? bruta.t : bruta);
      var quem = /^Nome:\s*(.+)$/i.exec(ln);
      if (quem) titular = limpa(quem[1]);
      if (!ln || /^(Bradesco Celular|Data:|Nome:|Extrato de|Data Hist|Folha)/i.test(ln)) continue;
      if (/^Total\b/i.test(ln)) break;
      var ant = /SALDO ANTERIOR.*?(-?[\d.]*\d,\d{2})$/i.exec(ln);
      if (ant) { saldo = numBR(ant[1]); partes = []; continue; }
      var m = /^(\d{2})\/(\d{2})\/(\d{4})\s*(.*)$/.exec(ln);
      if (m) { dia = m[3] + "-" + m[2] + "-" + m[1]; ln = m[4]; }
      var f = fim.exec(ln);
      if (!f) {
        /* no PDF o favorecido vem logo abaixo do valor: pertence ao lançamento de cima */
        if (perto && ultimo && !m) { ultimo.t = limpa(ultimo.t + " " + ln); continue; }
        ultimo = null; if (ln) partes.push(ln); continue;
      }
      partes.push(f[1]);
      var desc = limpa(partes.join(" ")), v = Math.abs(numBR(f[3])), s = numBR(f[4]), e;
      if (saldo !== null && centavos(saldo + v, s)) e = 1;
      else if (saldo !== null && centavos(saldo - v, s)) e = 0;
      else {
        if (saldo !== null) falhas++;
        e = /RECEBID|DEVOLUCAO|TRANSF SALDO|DEP DINHEIRO|EMPRESTIMO|RENTAB|ESTORNO/.test(norm(desc)) ? 1 : 0;
      }
      saldo = s; partes = [];
      if (dia) anotaSaldo(saldos, dia, s);
      ultimo = null;
      if (dia && v) out.push(ultimo = { d: dia, t: desc, v: v, e: e, k: f[2] });
    }
    return { itens: out, falhas: falhas, titular: titular, saldos: saldos };
  }

  var REGRAS = [
    ["Ignorar", /RENTAB|EMPRESTIMO PESSOAL|DEVOLUCAO|ESTORNO|APLICACAO|RESGATE|C\/SAL/],
    ["Contas", /NEOENERGIA|ELEKTRO|ENERGISA|CPFL|SABESP|ELETROPAULO/],
    ["Compras", /PAGTO ELETRON COBRANCA.*BANCO BRADESCO|BOTICARIO/],
    ["Dívida", /PARCELA CREDITO|LIQUID\. CONTRATO|PAGTO ELETRON COBRANCA|ENCARGO|JUROS|IOF|PAGUEVELOZ|SERASA/],
    ["Delivery", /IFOOD|PIZZ|SUSHI|RESTAUR|LANCH|BURG|RAPPI/],
    ["Transporte", /UBER|99 ?APP|99 ?TECNOLOGIA|99POP|POSTO|COMBUST|ESTACION|SPTRANS/],
    ["Compras", /MAGALU|SHOPEE|MERCADO ?PAGO|MERCADO ?LIVRE|AMAZON|SHEIN|AMERICANAS/],
    ["Mercado", /MERCAD|ASSAI|SENDAS|ATACAD|SUPERM|MEAT|ACOUG|CARNES|HORTI|PADARIA/],
    ["Saúde", /FARMA|DROGA|MEDIC|RAIA|CLINIC|LABORAT|PSICO|FONOA/],
    ["Pets", /PET/],
    ["Contas", /SABESP|ENEL|ELETROPAULO|VIVO|TELEFONICA|CLARO|TELECO|CONTA DE|INTERNET|NETFLIX|SEGURO/]
  ];
  function classifica(l, titular) {
    var rem = {}, des = {}, vistos = {}, eu = norm(limpa(titular)).slice(0, 14);
    var nm = function (d, p) { var r = new RegExp(p + ":\\s*([A-Za-z\\u00C0-\\u00FF ]{6,})", "i").exec(d); return r ? limpa(r[1]).toUpperCase().slice(0, 14) : ""; };
    /* quem aparece mandando e recebendo é você mesmo; devolução de loja não conta */
    l.forEach(function (x) { var a = nm(x.t, "REM"), b = nm(x.t, "DES"); if (a && !/DEVOLUCAO/.test(norm(x.t))) rem[a] = 1; if (b) des[b] = 1; });
    l.forEach(function (x) {
      var U = norm(x.t), n = nm(x.t, "REM") || nm(x.t, "DES"), c = "";
      if (n && (eu.length >= 8 ? norm(n) === eu : rem[n] && des[n])) c = "Ignorar";
      else for (var i = 0; i < REGRAS.length; i++) if (REGRAS[i][1].test(U)) { c = REGRAS[i][0]; break; }
      x.c = c === "Ignorar" ? c : (x.e ? "Entrada" : (c || "Outros"));
      var base = x.d + "|" + x.v.toFixed(2) + "|" + x.k; vistos[base] = (vistos[base] || 0) + 1; x.k = base + "#" + vistos[base];
    });
    return l;
  }

  function titulo(s) { return limpa(s).toLowerCase().replace(/(^|\s)(\S)/g, function (a, b, c) { return b + c.toUpperCase(); }); }
  function nomeBonito(desc) {
    var s = limpa(desc).replace(/\s+\d{2}\/\d{2}$/, ""), U = norm(s), m;
    if (/RENTAB/.test(U)) return "Rendimento";
    if (/C\/SAL/.test(U)) return "Transferencia da conta salario";
    if ((m = /\bDES:\s*(.+)$/i.exec(s))) return (/PIX ENVIADO/.test(U) ? "PIX para " : "") + titulo(m[1]);
    if ((m = /\bREM:\s*(.+)$/i.exec(s))) return (/DEVOLUCAO/.test(U) ? "Devolução " : "PIX de ") + titulo(m[1]);
    s = s.replace(/^(COMPRA ELO DEBITO VISTA|COMPRA DEBITO APP ELO|PAGTO ELETRON COBRANCA|CONTA DE TELEFONE|CONTA DE AGUA E ESGOTO)\s+/i, "");
    return titulo(s.replace(/\s+\d{6,}$/, ""));
  }

  function chaveNome(s) { return limpa(norm(s).replace(/[^A-Z]+/g, " ")); }
  /* categoria, nome bonito e as escolhas que você já fez em extratos anteriores */
  function preparar(itens, regras, titular) {
    classifica(itens, titular);
    itens.forEach(function (x) {
      var cru = chaveNome(x.t), bonito = nomeBonito(x.t), limpo = chaveNome(bonito), nome = "";
      (regras || []).forEach(function (r) {
        var tem = chaveNome(r.tem);
        if (tem.length < 4 || (cru.indexOf(tem) < 0 && limpo.indexOf(tem) < 0)) return;
        if (r.categoria && (!x.e || r.categoria === "Ignorar" || r.categoria === "Entrada")) x.c = r.categoria;
        if (r.nome) nome = r.nome;
      });
      x.t = nome || bonito;
    });
    return itens;
  }

  /* pedaços de texto do PDF, com posição, viram linhas na ordem de leitura */
  function linhasDoPdf(pedacos) {
    var l = pedacos.filter(function (p) { return limpa(p.s); }).sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var grupos = [], atual = null;
    l.forEach(function (p) {
      if (!atual || Math.abs(atual.y - p.y) > 2.5) grupos.push(atual = { y: p.y, itens: [], perto: !!atual && atual.y - p.y <= 7 });
      atual.itens.push(p);
    });
    return grupos.map(function (g) {
      return { t: limpa(g.itens.sort(function (a, b) { return a.x - b.x; }).map(function (p) { return p.s; }).join(" ")), perto: g.perto };
    });
  }

  /* junta o extrato novo ao que já existe, sem repetir lançamento */
  function juntar(atual, novos) {
    var livre = atual.map(function (x) { return x; }), saida = atual.slice(), add = [];
    var tira = function (f) { for (var i = 0; i < livre.length; i++) if (f(livre[i])) { livre.splice(i, 1); return true; } return false; };
    /* lançamento importado por uma versão antiga, que perdia o nome de quem recebeu: ganha o nome e a categoria de agora.
       O que você escolheu ou ligou à mão não muda. */
    var generico = /^(PAGTO ELETRON COBRANCA|COMPRA ELO DEBITO VISTA|COMPRA DEBITO APP ELO|CONTA DE TELEFONE|CONTA DE AGUA E ESGOTO)$/;
    var resto = novos.filter(function (n) {
      return !tira(function (a) {
        if (a.k !== n.k) return false;
        if (!a.m && !a.liga && generico.test(chaveNome(a.t)) && !generico.test(chaveNome(n.t))) {
          var p = saida.indexOf(a);
          if (p >= 0) saida[p] = Object.assign({}, a, { t: n.t, c: n.c });
        }
        return true;
      });
    });
    resto.forEach(function (n) {
      if (!tira(function (a) { return a.d === n.d && a.e === n.e && centavos(a.v, n.v); })) { saida.push(n); add.push(n); }
    });
    return { itens: saida, novos: add };
  }

  /* Categoria de cada saída na hora da conta do mês. Corrige o que foi importado com as regras antigas e
     reconhece a conta já prevista, para ela não ser descontada duas vezes. O que você escolheu à mão não muda. */
  /* ---------- dias úteis e datas de pagamento ---------- */
  var dois = function (n) { return (n < 10 ? "0" : "") + n; };
  function pascoa(a) {
    var g = a % 19, c = Math.floor(a / 100), h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * g + 15) % 30;
    var i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - g) / 11));
    var l = i - (a + Math.floor(a / 4) + i + 2 - c + Math.floor(c / 4)) % 7, m = 3 + Math.floor((l + 40) / 44);
    return new Date(Date.UTC(a, m - 1, l + 28 - 31 * Math.floor(m / 4)));
  }
  /* feriados nacionais, 9 de julho de São Paulo e os dias que a pessoa acrescentar (dd/mm ou dd/mm/aaaa) */
  function ehFeriado(d, extras) {
    var dm = dois(d.getUTCDate()) + "/" + dois(d.getUTCMonth() + 1), a = d.getUTCFullYear();
    if (/^(01\/01|21\/04|01\/05|09\/07|07\/09|12\/10|02\/11|15\/11|20\/11|25\/12)$/.test(dm)) return true;
    var santa = pascoa(a); santa.setUTCDate(santa.getUTCDate() - 2);
    if (santa.getTime() === d.getTime()) return true;
    return String(extras || "").split(/[,; ]+/).some(function (t) {
      var m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(t);
      return !!m && dois(+m[1]) + "/" + dois(+m[2]) === dm && (!m[3] || +m[3] === a);
    });
  }
  function diasDoMes(mes) {
    var a = +mes.slice(0, 4), m = +mes.slice(5), out = [], n = new Date(Date.UTC(a, m, 0)).getUTCDate();
    for (var i = 1; i <= n; i++) out.push(new Date(Date.UTC(a, m - 1, i)));
    return out;
  }
  /* dias de trabalho do mês: sem sábado, domingo e feriado */
  function diasUteis(mes, extras) {
    return diasDoMes(mes).filter(function (d) { var s = d.getUTCDay(); return s !== 0 && s !== 6 && !ehFeriado(d, extras); }).length;
  }
  /* pagamento no 5º dia útil: o sábado conta no prazo, mas o banco paga na sexta */
  function quintoDiaUtil(mes, extras) {
    var uteis = diasDoMes(mes).filter(function (d) { return d.getUTCDay() !== 0 && !ehFeriado(d, extras); });
    var d = new Date(uteis[4].getTime());
    while (d.getUTCDay() === 6 || d.getUTCDay() === 0 || ehFeriado(d, extras)) d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  }

  /* nome que você dá à conta e nome que o banco escreve */
  var APELIDOS = [
    [/\bLUZ\b|ENERGIA/, /NEOENERGIA|ELEKTRO|ENEL|ELETROPAULO|CPFL|EDP|ENERGISA/],
    [/\bAGUA\b/, /SABESP/],
    [/INTERNET/, /ACESSANET|TELECO|CLARO/],
    [/\bVIVO\b/, /\bVIVO\b|TELEFONICA/]
  ];
  function conferir(itens, contas, regras) {
    var out = itens.map(function (x) { return { c: x.c, conta: "" }; }), usada = [];
    var livre = function (i) { var x = itens[i]; return !x.e && !x.m && x.c !== "Ignorar" && !out[i].conta; };
    itens.forEach(function (x, i) {
      if (!livre(i)) return;
      var U = chaveNome(x.t), escolhida = (regras || []).some(function (r) { var t = chaveNome(r.tem); return t.length >= 4 && U.indexOf(t) >= 0; });
      if (escolhida) return;
      if (x.c === "Outros" && /NEOENERGIA|ELEKTRO|ENERGISA|CPFL/.test(U)) out[i].c = "Contas";
      else if (x.c === "Dívida" && /^BANCO BRADESCO/.test(U)) out[i].c = "Compras";
      else if (x.c === "Outros" && /BOTICARIO/.test(U)) out[i].c = "Compras";
      else if (x.c === "Outros" && /^SENDAS DISTRIB/.test(U)) out[i].c = "Mercado"; /* razão social do Assaí */
      else if (x.c === "Outros" && /^99 ?TECNOLOGIA/.test(norm(x.t))) out[i].c = "Transporte";
    });
    /* ligação que você fez à mão na tela vale antes de qualquer palpite */
    itens.forEach(function (x, i) {
      if (x.e || !x.liga) return;
      for (var j = 0; j < contas.length; j++) if (!usada[j] && contas[j].id === x.liga) {
        usada[j] = true; out[i] = { c: contas[j].categoria || "Outros", conta: contas[j].nome || "", id: contas[j].id }; return;
      }
    });
    var casa = function (serve) {
      itens.forEach(function (x, i) {
        if (!livre(i)) return;
        for (var j = 0; j < contas.length; j++) {
          if (usada[j] || !(+contas[j].valor > 0) || !serve(x, contas[j], out[i].c)) continue;
          usada[j] = true; out[i] = { c: contas[j].categoria || "Outros", conta: contas[j].nome || "", id: contas[j].id }; return;
        }
      });
    };
    var cita = function (x, c) { return citado(c.nome, norm(x.t)); };
    /* fatura do cartão: o boleto vem em nome do banco e o valor pago pode ser bem diferente da estimativa */
    /* extrato importado por versão antiga guardou só "Pagto Eletron Cobranca", sem o nome do banco */
    casa(function (x, c) { return /^BANCO BRADESCO|^PAGTO ELETRON COBRANCA$/.test(chaveNome(x.t)) && /CARTAO|FATURA/.test(norm(c.nome)) && x.v >= c.valor * 0.5 && x.v <= c.valor * 2; });
    casa(function (x, c) { return centavos(x.v, +c.valor) && cita(x, c); });
    /* aceita 1 centavo de diferença: parcela paga por Pix costuma ser arredondada */
    casa(function (x, c, cat) { return Math.abs(x.v - c.valor) < 0.015 && (cat === c.categoria || cat === "Outros"); });
    casa(function (x, c) { return Math.abs(x.v - c.valor) <= c.valor * 0.25 && cita(x, c); });
    casa(function (x, c) {
      var n = norm(c.nome), t = norm(x.t);
      return x.v >= c.valor * 0.5 && x.v <= c.valor * 2 && APELIDOS.some(function (a) { return a[0].test(n) && a[1].test(t); });
    });
    /* duas contas pagas num Pix só, como aluguel e seguro para a mesma pessoa */
    itens.forEach(function (x, i) {
      if (!livre(i) || x.v < 200 || !/^(Outros|Dívida|Moradia|Contas)$/.test(out[i].c)) return;
      for (var a = 0; a < contas.length; a++) for (var b = a + 1; b < contas.length; b++) {
        var p = contas[a], q = contas[b];
        if (usada[a] || usada[b] || !(+p.valor > 0) || !(+q.valor > 0) || Math.abs(x.v - p.valor - q.valor) >= 0.015) continue;
        usada[a] = usada[b] = true;
        out[i] = { c: p.categoria || "Outros", conta: p.nome + " e " + q.nome, partes: [{ c: p.categoria || "Outros", v: +p.valor, id: p.id }, { c: q.categoria || "Outros", v: +q.valor, id: q.id }] };
        return;
      }
    });
    /* compra grande planejada, paga por Pix sem nome de loja: liga só se houver uma única saída e uma única conta parecidas */
    var parecida = function (i, j) { var x = itens[i], c = contas[j]; return livre(i) && !usada[j] && out[i].c === "Outros" && x.v >= 1000 && +c.valor >= 1000 && Math.abs(x.v - c.valor) <= c.valor * 0.15; };
    itens.forEach(function (x, i) {
      var cs = contas.map(function (c, j) { return j; }).filter(function (j) { return parecida(i, j); });
      if (cs.length !== 1) return;
      var j = cs[0], rivais = itens.filter(function (y, k) { return parecida(k, j); });
      if (rivais.length !== 1) return;
      usada[j] = true; out[i] = { c: contas[j].categoria || "Outros", conta: contas[j].nome || "", id: contas[j].id };
    });
    return out;
  }

  /* contas em aberto que o extrato mostra como pagas (uma saída = uma conta, ou duas somadas) */
  function sugerirBaixas(lancs, itens) {
    var contas = lancs.filter(function (x) { return x.tipo === "gasto" && !x.teto && !x.real && !x.cartao && +x.valor > 0; });
    var saidas = itens.filter(function (x) { return !x.e && x.c !== "Ignorar"; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    var usado = [], out = [], feita = {};
    var serve = function (c, s) { var m = s.d.slice(0, 7); return c.mes === m || c.mes === mesAnt(m); };
    contas.filter(function (c) { return c.pago; }).forEach(function (c) {
      var s = saidas.filter(function (s) { return usado.indexOf(s) < 0 && serve(c, s) && centavos(s.v, +c.valor); })[0];
      if (s) usado.push(s);
    });
    var abertas = contas.filter(function (c) { return !c.pago; }).sort(function (a, b) { return a.mes < b.mes ? -1 : 1; });
    abertas.forEach(function (c) {
      var s = saidas.filter(function (s) { return usado.indexOf(s) < 0 && serve(c, s) && centavos(s.v, +c.valor); })[0];
      if (s) { usado.push(s); feita[c.id] = 1; out.push({ conta: c, item: s }); }
    });
    saidas.forEach(function (s) {
      if (usado.indexOf(s) >= 0) return;
      var l = abertas.filter(function (c) { return !feita[c.id] && serve(c, s); });
      for (var i = 0; i < l.length; i++) for (var j = i + 1; j < l.length; j++) {
        if (l[i].mes === l[j].mes && centavos(+l[i].valor + +l[j].valor, s.v)) {
          feita[l[i].id] = feita[l[j].id] = 1; usado.push(s);
          out.push({ conta: l[i], item: s }, { conta: l[j], item: s }); return;
        }
      }
    });
    return out;
  }

  /* ---------- foto e PDF avulsos ---------- */
  var RE_VALOR = /(?<![\d,.])(\d{1,3}(?:\.\d{3})+|\d+)\s?,\s?(\d{2})(?![\d])/g;
  function valoresDe(s) {
    var out = [], m; RE_VALOR.lastIndex = 0;
    while ((m = RE_VALOR.exec(s))) out.push(numBR(m[1] + "," + m[2]));
    return out;
  }
  function linhasDe(t) { return String(t || "").split(/\r?\n/).map(limpa).filter(Boolean); }
  function dataISO(s) {
    var m = /\b([0-3]?\d)\/([01]?\d)\/(20\d{2}|\d{2})\b/.exec(s);
    if (!m || +m[1] < 1 || +m[1] > 31 || +m[2] < 1 || +m[2] > 12) return "";
    return (m[3].length === 2 ? "20" + m[3] : m[3]) + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0");
  }
  /* procura na linha do rótulo e nas duas seguintes */
  function depoisDe(ls, rotulo, extrair, evitar) {
    for (var i = 0; i < ls.length; i++) {
      var U = norm(ls[i]);
      if (!rotulo.test(U) || (evitar && evitar.test(U))) continue;
      for (var j = i; j < Math.min(ls.length, i + 3); j++) { var r = extrair(ls[j], j === i); if (r) return r; }
    }
    return "";
  }
  var ultimoValor = function (l) { var v = valoresDe(l); return v.length ? v[v.length - 1] : 0; };
  var maior = function (t) { return valoresDe(t).reduce(function (a, b) { return Math.max(a, b); }, 0); };

  function detectar(texto) {
    var U = norm(texto), ls = linhasDe(texto);
    var movs = ls.filter(function (l) { return /\d{6,8}\s+-?[\d.]*\d,\d{2}\s+-?[\d.]*\d,\d{2}$/.test(l); }).length;
    if (movs >= 3 || (/EXTRATO/.test(U) && /SALDO/.test(U))) return "extrato";
    if (/COMPROVANTE|PIX ENVIADO|PAGAMENTO (REALIZADO|EFETUADO|CONCLUIDO)|TRANSFERENCIA REALIZADA|DADOS DE QUEM RECEBEU/.test(U) && !/CUPOM FISCAL|NFC-?E|DANFE/.test(U)) return "comprovante";
    if (/CUPOM|NFC-?E|DANFE|EXTRATO NO|SAT\b|CONSUMIDOR|QTD.*TOTAL|TOTAL DE ITENS/.test(U)) return "mercado";
    if (/VENCIMENTO|BOLETO|FATURA|TOTAL A PAGAR|LINHA DIGITAVEL/.test(U)) return "conta";
    return "mercado";
  }

  function comprovante(texto) {
    var ls = linhasDe(texto), U = norm(texto);
    var valor = depoisDe(ls, /\bVALOR\b/, ultimoValor) || maior(texto);
    var data = depoisDe(ls, /DATA DO (DEBITO|PAGAMENTO)|DATA E HORA|REALIZADO EM|PAGO EM/, dataISO) || dataISO(texto);
    var nome = "", i = ls.findIndex(function (l) { return /DADOS DE QUEM RECEBEU|DADOS DO RECEBEDOR|^PARA$|DESTINO/.test(norm(l)); });
    var cauda = i >= 0 ? ls.slice(i + 1) : ls;
    nome = depoisDe(cauda, /^(NOME|FAVORECIDO|BENEFICIARIO|RECEBEDOR|PARA)\b/, function (l, mesma) {
      var s = mesma ? limpa(l.replace(/^\S+\s*:?/, "")) : l;
      return /[A-Za-zÀ-ÿ]{3}/.test(s) && !/^(NOME|CPF|CNPJ|INSTITUI)/.test(norm(s)) ? s : "";
    });
    var ctl = /\bE\d{8}[0-9A-Za-z]{15,}/.exec(texto);
    return { valor: valor || 0, data: data, nome: nome, serasa: /SERASA|PAGUEVELOZ/.test(U), id: ctl ? ctl[0] : "" };
  }

  function nomeDaLoja(ls) {
    return ls.filter(function (l) {
      return (l.match(/[A-Za-zÀ-ÿ]/g) || []).length >= 4 && !/CNPJ|CUPOM|DOCUMENTO|DANFE|COMPROVANTE|EXTRATO|^RUA|^AV\b|FISCAL|BOLETO|RECIBO/.test(norm(l));
    })[0] || "";
  }
  function cupom(texto) {
    var ls = linhasDe(texto), evitar = /TRIBUT|IMPOSTO|TROCO|DESCONTO|ITENS|SUB ?TOTAL|APROX/;
    var valor = depoisDe(ls, /VALOR A PAGAR|TOTAL A PAGAR/, ultimoValor, evitar) ||
      depoisDe(ls, /VALOR TOTAL|TOTAL\s*R?\$|^TOTAL\b/, ultimoValor, evitar) || maior(texto);
    return { valor: valor || 0, data: dataISO(texto), nome: nomeDaLoja(ls).slice(0, 40) };
  }
  function conta(texto) {
    var ls = linhasDe(texto);
    var valor = depoisDe(ls, /TOTAL A PAGAR|VALOR A PAGAR|VALOR DO DOCUMENTO|VALOR COBRADO/, ultimoValor) ||
      depoisDe(ls, /\bVALOR\b|\bTOTAL\b/, ultimoValor) || maior(texto);
    var data = depoisDe(ls, /VENCIMENTO|VENCE EM|PAGAR ATE/, dataISO) || dataISO(texto);
    return { valor: valor || 0, data: data, nome: nomeDaLoja(ls).slice(0, 40) };
  }

  var GENERICAS = /^(CONTA|CONTAS|PAGAMENTO|BANCO|BRADESCO|DADOS|SERASA|PARA|COM|ACORDO|CARTAO|FATURA|EMPRESTIMO|PESSOAL|RAPIDO|ESTIMATIVA)$/;
  function palavras(s) { return norm(s).split(/[^A-Z0-9]+/).filter(function (p) { return p.length >= 4 && !GENERICAS.test(p); }); }
  function citado(nome, U) { return palavras(nome).some(function (p) { return U.indexOf(p) >= 0; }); }

  /* qual conta ou dívida esse comprovante paga; só pré-seleciona quando há um vencedor claro */
  function candidatos(comp, texto, lancs, divs) {
    var U = norm(texto), mes = (comp.data || "").slice(0, 7), v = +comp.valor;
    var ordena = function (l) { return l.sort(function (a, b) { return b.pontos - a.pontos; }); };
    var contas = ordena(lancs.filter(function (x) { return x.tipo === "gasto" && !x.teto && !x.real && !x.pago && (!mes || x.mes >= mesAnt(mes)); }).map(function (x) {
      var p = 0;
      if (centavos(+x.valor, v)) p += 100; else if (v && Math.abs(x.valor - v) <= v * 0.02) p += 50;
      if (citado(x.nome, U)) p += 50;
      if (x.mes === mes) p += 10;
      return { x: x, pontos: p };
    }));
    var dividas = ordena(divs.filter(function (x) { return !x.quitada; }).map(function (x) {
      var p = 0;
      if (centavos(+x.total, v)) p += 100; else if (centavos(+x.parcela, v)) p += 90;
      if (citado(x.credor, U)) p += 60;
      if (x.serasa && comp.serasa) p += 20;
      return { x: x, pontos: p };
    }));
    var vence = function (l, min) { return l[0] && l[0].pontos >= min && (!l[1] || l[1].pontos < l[0].pontos) ? l[0].x.id : ""; };
    return { contas: contas, dividas: dividas, conta: vence(contas, 100), divida: vence(dividas, 100) };
  }

  var api = {
    limpa: limpa, norm: norm, parseOFX: parseOFX, saldoOFX: saldoOFX, parseCSV: parseCSV, extratoBradesco: extratoBradesco, classifica: classifica,
    nomeBonito: nomeBonito, juntar: juntar, sugerirBaixas: sugerirBaixas, detectar: detectar, comprovante: comprovante,
    cupom: cupom, conta: conta, candidatos: candidatos, dataISO: dataISO, valoresDe: valoresDe,
    diasUteis: diasUteis, quintoDiaUtil: quintoDiaUtil, conferir: conferir, chaveNome: chaveNome, preparar: preparar, linhasDoPdf: linhasDoPdf
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else raiz.Leitura = api;
})(this);
