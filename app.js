(function(){
"use strict";
var CATS=["Moradia","Contas","Mercado","Saúde","Dívida","Transporte","Delivery","Pets","Lazer","Compras","Outros"];
var DEF={metaCasa:0,prazo:"",entradaPct:20,custosPct:5,jurosAno:11,renda1:0,renda2:0,fgts:0,simRenda:0,nome1:"",nome2:""};
var now=new Date();
var S={cfg:null,sal:null,lanc:[],div:[],rec:[],apo:[],met:[],ext:{},exSaldo:{},fech:{},hist:{},saldos:{},regras:[],env:[],extOpen:false,aba:"contas",ready:{},mes:now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0"),tab:"inicio",aberto:false};
var db=null;
var $=function(id){return document.getElementById(id)};

function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function brl(n){return (Number(n)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
function brl0(n){return (Number(n)||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL",maximumFractionDigits:0})}
function num(s){if(typeof s==="number")return s;s=String(s||"").trim().replace(/[R$\s]/g,"");if(s.indexOf(",")>=0)s=s.replace(/\./g,"").replace(",",".");var n=parseFloat(s);return isFinite(n)?n:0}
function fmtIn(n){return n?Number(n).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:false}):""}
function addMes(k,d){var p=k.split("-"),y=+p[0],m=+p[1]-1+d;y+=Math.floor(m/12);m=((m%12)+12)%12;return y+"-"+String(m+1).padStart(2,"0")}
function nomeMes(k){var p=k.split("-");return new Date(Date.UTC(+p[0],+p[1]-1,15)).toLocaleDateString("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"})}
function mesesAte(k){var p=k.split("-");return Math.max(1,(+p[0]-now.getFullYear())*12+(+p[1]-1-now.getMonth()))}
function cfg(){var c={},k;for(k in DEF)c[k]=DEF[k];if(S.cfg)for(k in S.cfg)c[k]=S.cfg[k];
  for(k in DEF)if(typeof DEF[k]==="number")c[k]=Number(c[k])||0;
  if(!/^\d{4}-\d{2}$/.test(c.prazo))c.prazo=addMes(hojeKey(),24);
  return c}
function iso(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function hojeISO(){return iso(new Date())}
function dataBR(d){return String(d||"").split("-").reverse().join("/")}
function pessoas(atual){var c=cfg(),l=[""];[c.nome1,c.nome2,atual].forEach(function(n){if(n&&l.indexOf(n)<0)l.push(n)});return l}
function toast(t){var el=$("toast");el.textContent=t;el.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(function(){el.hidden=true},3200)}

/* ---------- contas ---------- */
function hojeKey(){return now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")}
function quemPadrao(){try{return localStorage.getItem("jg_quem")||""}catch(e){return ""}}
function guardaQuem(q){try{if(q)localStorage.setItem("jg_quem",q)}catch(e){}}
function vencInfo(x){
  if(x.pago||x.teto||x.real||x.tipo==="entrada")return null;
  var hk=hojeKey();
  if(x.mes<hk)return {t:"Atrasada",c:"no"};
  if(x.mes>hk||!+x.venc)return null;
  var d=+x.venc-now.getDate();
  if(d<0)return {t:"Atrasada há "+(-d)+(d===-1?" dia":" dias"),c:"no"};
  if(d===0)return {t:"Vence hoje",c:"pend"};
  if(d<=5)return {t:"Vence em "+d+(d===1?" dia":" dias"),c:"pend"};
  return null;
}
/* salário depois das férias: os dias de descanso já foram pagos antes, então saem deste (conta proporcional, mês de 30 dias) */
function comFerias(x){
  var d=Math.min(30,Math.max(0,+x.ferias||0));if(!d)return x;
  return Object.assign({},x,{valor:Math.round((+x.valor||0)*(30-d)/30*100)/100,cheio:+x.valor||0,ferias:d});
}
/* salário calculado: vale a partir do mês escolhido em Ajustes */
/* a diária do salário de k cai na conta no último dia útil do mês anterior */
function diaDiaria(k){var p=addMes(k,-1).split("-"),d=new Date(+p[0],+p[1],0);while(d.getDay()===0||d.getDay()===6)d.setDate(d.getDate()-1);return p[0]+"-"+p[1]+"-"+String(d.getDate()).padStart(2,"0")}
function salarioVale(k){var s=S.sal;return !!s&&!!s.desde&&k>=s.desde&&(+s.fixo>0||+s.diaria>0)}
function entradasSalario(k){
  var s=S.sal,ant=addMes(k,-1),muda=s.mudou||{},out=[];
  var n=window.Leitura.diasUteis(k,s.extras),d5=window.Leitura.quintoDiaUtil(k,s.extras);
  var dia30=diaDiaria(k);
  var poe=function(tipo,nome,valor,quando){
    if(!(valor>0))return;
    var m=muda[k+":"+tipo],x={id:"sal:"+k+":"+tipo,mes:k,tipo:"entrada",nome:nome,valor:m>=0&&m!=null?+m:valor,quando:quando,calc:true,fixo:false};
    if(m!=null&&Math.abs(m-valor)>=0.005)x.quando+=" · calculado "+brl(valor);
    out.push(x);
  };
  poe("diaria","Diária de "+soMes(k),Math.round((+s.diaria||0)*n*100)/100,n+" dias úteis × "+brl(s.diaria)+" · cai em "+diaMes(dia30));
  poe("fixo",s.nome||"Salário",+s.fixo||0,"5º dia útil, "+diaMes(d5));
  poe("fora","Salário por fora",+s.fora||0,"em dinheiro, "+diaMes(d5)+" ou no dia seguinte");
  return out;
}
/* salário do mês k que vem depois de férias lançadas e continua igual ao do mês das férias, sem os dias */
function faltaFerias(k){
  if(salarioVale(k))return null;
  var ant=addMes(k,-1),tem=function(m,re){return S.lanc.filter(function(x){return x.mes===m&&x.tipo==="entrada"&&re.test(String(x.nome||""))})};
  if(!tem(ant,/f[ée]rias/i).length)return null;
  var agora=tem(k,/^\s*sal[áa]rio(?!-)/i),antes=tem(ant,/^\s*sal[áa]rio(?!-)/i);
  if(agora.some(function(x){return +x.ferias>0}))return null;
  return agora.filter(function(x){
    var a=antes.filter(function(y){return chaveFixa(y)===chaveFixa(x)})[0];
    return !a||+a.valor===+x.valor;
  })[0]||null;
}
function doMes(k){
  var l=S.lanc.filter(function(x){return x.mes===k});
  var sum=function(a){return a.reduce(function(t,x){return t+(+x.valor||0)},0)};
  var ent=l.filter(function(x){return x.tipo==="entrada"}).map(comFerias),gas=l.filter(function(x){return x.tipo!=="entrada"});
  /* só em mês que já tem lançamentos, para a previsão não seguir sozinha sem as contas */
  if(l.length&&salarioVale(k)){
    var troca=String(S.sal.nome||"").trim().toLowerCase();
    ent=entradasSalario(k).concat(ent.filter(function(x){return String(x.nome||"").trim().toLowerCase()!==troca}));
  }
  /* compra no cartão não sai da conta neste mês: vai para a fatura do mês seguinte */
  var noBanco=gas.filter(function(x){return x.teto||!x.cartao});
  var plano=noBanco.filter(function(x){return !x.real}),avulsos=noBanco.filter(function(x){return x.real});
  var contas=plano.filter(function(x){return !x.teto}),tetos=plano.filter(function(x){return x.teto});
  var plan={},real={},ext=S.ext[k]||[],temExt=ext.length>0;
  /* conta que aparece no extrato fica paga e passa a valer o que saiu de verdade; o previsto continua guardado */
  var conf=window.Leitura.conferir(ext,contas,S.regras),noBco={};
  conf.forEach(function(c,i){
    if(c.partes)c.partes.forEach(function(p){noBco[p.id]={v:p.v,d:ext[i].d}});
    else if(c.id)noBco[c.id]={v:ext[i].v,d:ext[i].d};
  });
  var ajusta=function(x){var p=!x.teto&&noBco[x.id];return p?Object.assign({},x,{valor:p.v,previsto:+x.valor||0,pago:true,noExtrato:p.d}):x};
  plano=plano.map(ajusta);contas=plano.filter(function(x){return !x.teto});
  var soma=function(o,c,v){c=c||"Outros";o[c]=(o[c]||0)+(+v||0)};
  plano.forEach(function(x){soma(plan,x.categoria,x.valor)});
  /* essas compras iam sair em dinheiro, então somam por cima da fatura prevista; fatura marcada como paga já as contém */
  var doCartao=sum(S.lanc.filter(function(x){return x.mes===addMes(k,-1)&&x.tipo!=="entrada"&&x.cartao&&!x.teto}));
  var prevista=contas.some(function(x){return x.pago&&/cart[ãa]o|fatura/i.test(String(x.nome||""))});
  var fatura=prevista?0:Math.round(doCartao*100)/100;
  if(fatura)soma(plan,"Compras",fatura);
  if(temExt){
    ext.forEach(function(x,i){
      if(x.e||conf[i].c==="Ignorar")return;
      if(conf[i].partes)conf[i].partes.forEach(function(p){soma(real,p.c,p.v)});else soma(real,conf[i].c,x.v);
    });
    /* o que foi lançado depois da última data do extrato ainda não está nele */
    var ult=ext.reduce(function(a,x){return x.d>a?x.d:a},"");
    avulsos.forEach(function(x){if(x.data&&x.data>ult)soma(real,x.categoria,x.valor)});
    /* conta marcada como paga não soma aqui: ela já está no previsto, e somar de novo cobrava duas vezes */
  }
  else{avulsos.forEach(function(x){soma(real,x.categoria,x.valor)});contas.forEach(function(x){if(x.pago)soma(real,x.categoria,x.valor)})}
  var cats=Object.keys(plan);Object.keys(real).forEach(function(c){if(cats.indexOf(c)<0)cats.push(c)});
  /* conta que veio mais cara que o previsto pesa na hora, mesmo com a categoria ainda dentro do total */
  /* conta ainda a pagar não dá cobertura a outro gasto da mesma categoria: ela ainda vai sair */
  var estouro=0,fora=[],est=[],aberto={};
  contas.forEach(function(x){if(!x.pago)soma(aberto,x.categoria,x.valor)});
  cats.forEach(function(c){var d=(real[c]||0)-((plan[c]||0)-(aberto[c]||0));if(d>0.005){estouro+=d;est.push(c);fora.push({c:c,nome:c,v:d})}});
  fora.sort(function(a,b){return b.v-a.v});
  var ajustes=contas.filter(function(x){return x.noExtrato&&Math.abs(x.valor-x.previsto)>=0.005}).map(function(x){return {nome:x.nome,v:x.valor-x.previsto}});
  var tEnt=sum(ent),tGas=sum(plano)+fatura,pagas=contas.filter(function(x){return x.pago});
  return {ent:ent,gas:plano,contas:contas,tetos:tetos,avulsos:gas.filter(function(x){return x.real}),noCartao:gas.filter(function(x){return x.cartao&&!x.teto&&!x.real}),
    doCartao:doCartao,fatura:fatura,conf:conf,fora:fora,ajustes:ajustes,plan:plan,real:real,aberto:aberto,cats:cats,temExt:temExt,estouro:estouro,est:est,
    tEnt:tEnt,tGas:tGas,sobra:tEnt-tGas-estouro,pago:sum(pagas),tContas:sum(contas),aPagar:contas.filter(function(x){return !x.pago})}
}
function soMes(k){return nomeMes(k).split(" de ")[0]}
function ultimoDia(k){var p=k.split("-");return k+"-"+String(new Date(+p[0],+p[1],0).getDate()).padStart(2,"0")}
function diaMes(d){return d.slice(8)+"/"+d.slice(5,7)}
function fechado(m){var e=S.exSaldo[m];return !!e&&(m<hojeKey()||e.d>=ultimoDia(m))}
/* saldo na conta: parte do fim do último extrato de um mês encerrado (ou do valor informado à mão,
   que ganha no mesmo mês) e leva a sobra de cada mês até o mês k */
function saldoDe(k){
  var a={};
  Object.keys(S.exSaldo).forEach(function(m){if(fechado(m))a[addMes(m,1)]={v:S.exSaldo[m].v,d:S.exSaldo[m].d}});
  Object.keys(S.saldos).forEach(function(m){a[m]={v:S.saldos[m],mao:true}});
  var base=Object.keys(a).filter(function(x){return x<=k}).sort().pop();
  if(!base)return null;
  var ini=a[base].v,mes=base,mao=base===k&&!!a[base].mao,doExtrato=base===k&&!a[base].mao?a[base].d:"";
  /* a diária do salário cai na conta no fim do mês anterior: nessa data ela já está no saldo de onde a conta parte */
  var diaria=function(q){if(!salarioVale(q))return 0;var x=entradasSalario(q).filter(function(e){return e.id==="sal:"+q+":diaria"})[0];return x?+x.valor||0:0};
  var naBase=a[base].mao||!a[base].d||a[base].d>=diaDiaria(base);
  for(;;){
    var m=doMes(mes);
    if(!m.ent.length&&!m.gas.length&&!m.fatura)return {informado:mao,extrato:doExtrato,ini:ini,vazio:mes};
    var temD=m.ent.some(function(e){return e.id==="sal:"+mes+":diaria"});
    var ja=temD&&(mes!==base||naBase)?diaria(mes):0, vem=diaria(addMes(mes,1));
    var dest=(S.fech[mes]||[]).reduce(function(t,x){return t+(+x.v||0)},0), fim=ini+m.sobra-ja+vem-dest;
    if(mes===k)return {informado:mao,extrato:doExtrato,ini:ini,ent:m.tEnt-ja+vem,gas:m.tGas+m.estouro,dest:dest,fim:fim,diariaJa:ja,diariaVem:vem};
    ini=fim;mes=addMes(mes,1);
  }
}
function fimDiv(x){
  if(x.quitada)return "";
  if(x.fim)return x.fim;
  if(+x.parcela>0&&+x.total>0)return addMes(hojeKey(),Math.ceil(x.total/x.parcela)-1);
  return "";
}
function planoDiv(){
  var l=S.div.filter(function(x){return !x.quitada}).map(function(x){return {x:x,f:fimDiv(x)}});
  var mx=function(a){return a.length&&a.every(function(o){return o.f})?a.map(function(o){return o.f}).sort().pop():""};
  var ser=l.filter(function(o){return o.x.serasa});
  return {lista:l,temSerasa:ser.length>0,limpo:mx(ser),livre:mx(l)}
}
function casa(){
  var c=cfg();
  var alvo=c.metaCasa*(c.entradaPct+c.custosPct)/100;
  var guardado=S.apo.reduce(function(t,x){return t+(+x.valor||0)},0);
  var fgts=+c.fgts||0, disp=guardado+fgts;
  var previsto=S.rec.filter(function(x){return !x.recebido}).reduce(function(t,x){return t+(+x.estimado||0)},0);
  var meses=mesesAte(c.prazo);
  var falta=Math.max(0,alvo-disp), faltaP=Math.max(0,alvo-disp-previsto);
  var fin=c.metaCasa*(1-c.entradaPct/100), n=420, i=Math.pow(1+c.jurosAno/100,1/12)-1;
  var price=fin*i/(1-Math.pow(1+i,-n)), sac=fin/n+fin*i;
  var renda=(+c.renda1||0)+(+c.renda2||0);
  var cabe=0.3*renda*(1-Math.pow(1+i,-n))/i;
  return {c:c,alvo:alvo,guardado:guardado,fgts:fgts,disp:disp,previsto:previsto,meses:meses,falta:falta,faltaP:faltaP,porMes:falta/meses,porMesP:faltaP/meses,
    fin:fin,price:price,sac:sac,renda:renda,rendaNec:price/0.3,cabe:cabe,pct:alvo?Math.min(1,disp/alvo):0}
}
function imovelMax(renda,entrada){
  var c=cfg(), i=Math.pow(1+c.jurosAno/100,1/12)-1, n=420;
  var cabe=renda>0?0.3*renda*(1-Math.pow(1+i,-n))/i:0;
  var porRenda=cabe/(1-c.entradaPct/100);
  var porEntrada=entrada>0?entrada/((c.entradaPct+c.custosPct)/100):0;
  return {v:Math.min(porRenda,porEntrada),cabe:cabe,parcela:0.3*renda,trava:porEntrada<porRenda?"entrada":"renda"};
}
function cenarios(){
  var k=casa(), extra=+k.c.simRenda||0, rows=[];
  rows.push({l:"Hoje",r:k.renda,e:k.disp});
  if(k.previsto)rows.push({l:"Com o que vai receber",r:k.renda,e:k.disp+k.previsto});
  if(extra)rows.push({l:"Com "+brl0(extra)+" a mais de renda",r:k.renda+extra,e:k.disp});
  if(extra&&k.previsto)rows.push({l:"Tudo junto",r:k.renda+extra,e:k.disp+k.previsto});
  rows.forEach(function(o){o.m=imovelMax(o.r,o.e)});
  return rows;
}
function dividas(){
  var at=S.div.filter(function(x){return !x.quitada});
  return {ativas:at,quitadas:S.div.length-at.length,
    saldo:at.reduce(function(t,x){return t+(+x.total||0)},0),
    semSaldo:at.filter(function(x){return !(+x.total)}).length,
    parcelas:at.reduce(function(t,x){return t+(+x.parcela||0)},0)}
}

/* ---------- telas ---------- */
function serie(){
  var k=casa(), mm=doMes(hojeKey()), sobra=Math.max(0,mm.sobra), hk=hojeKey(), pts=[], j, N=24;
  Object.keys(S.hist).sort().forEach(function(key){
    if(key<hk){var o=S.hist[key];pts.push({m:key,d:+o.d||0,g:+o.g||0,real:true})}
  });
  for(j=0;j<=N;j++){
    var mes=addMes(hk,j), dv=0, pago=0;
    S.div.forEach(function(x){
      if(x.quitada)return;
      var tot=+x.total||0; if(!tot)return;
      if(+x.parcela>0){dv+=Math.max(0,tot-(+x.parcela)*j);return}
      var f=fimDiv(x);
      if(!f||mes<f)dv+=tot; else pago+=tot;
    });
    pts.push({m:mes,d:dv,g:Math.max(0,k.disp+sobra*j-pago)});
  }
  return pts;
}
function evoSvg(pts){
  var W=320,H=132,PL=4,PR=4,PT=8,PB=18;
  var mx=1;pts.forEach(function(o){mx=Math.max(mx,o.d,o.g)});
  var x=function(i){return PL+(W-PL-PR)*(pts.length>1?i/(pts.length-1):0)};
  var y=function(v){return PT+(H-PT-PB)*(1-v/mx)};
  var line=function(key){return pts.map(function(o,i){return x(i).toFixed(1)+","+y(o[key]).toFixed(1)}).join(" ")};
  var zero=-1;pts.forEach(function(o,i){if(zero<0&&o.d<=0.5)zero=i});
  return '<svg class="evo" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Dívida caindo e dinheiro guardado subindo nos próximos 2 anos">'+
    '<line x1="'+PL+'" y1="'+(H-PB)+'" x2="'+(W-PR)+'" y2="'+(H-PB)+'" stroke="var(--line)" stroke-width="1"/>'+
    (zero>0?'<line x1="'+x(zero).toFixed(1)+'" y1="'+PT+'" x2="'+x(zero).toFixed(1)+'" y2="'+(H-PB)+'" stroke="var(--good)" stroke-width="1" stroke-dasharray="3 3"/>':'')+
    '<polyline fill="none" stroke="var(--bad)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="'+line("d")+'"/>'+
    '<polyline fill="none" stroke="var(--good)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="'+line("g")+'"/>'+
    '<text x="'+PL+'" y="'+(H-5)+'" font-size="10" fill="var(--muted)">'+esc(mesCurto(pts[0].m))+'</text>'+
    '<text x="'+(W-PR)+'" y="'+(H-5)+'" text-anchor="end" font-size="10" fill="var(--muted)">'+esc(mesCurto(pts[pts.length-1].m))+'</text>'+
    (zero>0?'<text x="'+x(zero).toFixed(1)+'" y="'+(H-5)+'" text-anchor="middle" font-size="10" fill="var(--good)">livre</text>':'')+
    '</svg>';
}
function casaSvg(p){
  var c=2*Math.PI*46,pc=Math.round(p*100);
  return '<svg viewBox="0 0 112 112" role="img" aria-label="Entrada da casa: '+pc+'% juntada">'+
    '<circle cx="56" cy="56" r="46" fill="none" stroke="var(--sheet-tile)" stroke-width="9"/>'+
    '<circle class="arc" cx="56" cy="56" r="46" fill="none" stroke="var(--ring)" stroke-width="9" stroke-linecap="round" stroke-dasharray="'+c.toFixed(1)+'" stroke-dashoffset="'+(c*(1-p)).toFixed(1)+'" transform="rotate(-90 56 56)"'+(p?'':' opacity="0"')+'/>'+
    '<text x="56" y="64" text-anchor="middle" font-size="23" font-weight="700" fill="var(--sheet-ink)" font-family="-apple-system,BlinkMacSystemFont,Inter,Segoe UI,system-ui,sans-serif">'+pc+'%</text></svg>';
}
function cartaoSaldo(col){
  var k=S.mes, ant=addMes(k,-1), prox=addMes(k,1), nome=soMes(k), ex=S.exSaldo[k], s=saldoDe(k), real=fechado(k);
  var h='<section class="panel" data-col="'+col+'"><div class="row"><h2>Saldo no banco</h2>'+
    (s&&!real?'<button class="btn sm w" data-act="saldo">'+(s.informado?'Editar':'Corrigir')+'</button>':'')+'</div>';
  var valor=function(l,v){return '<div class="stat"><span class="lbl">'+esc(l)+'</span><span class="num val">'+brl(v)+'</span></div>'};
  [k,prox].forEach(function(m){
    var sal=faltaFerias(m);
    if(sal)h+='<div class="note w">Há férias em '+esc(soMes(addMes(m,-1)))+'. Informe quantos dias para o salário de '+esc(soMes(m))+' sair com o desconto. <button class="btn sm w" data-act="ed-lanc" data-id="'+esc(sal.id)+'">Informar dias</button></div>';
  });
  var grande=function(l,v){return '<div><span class="muted small">'+esc(l)+'</span><br><span class="num big2 '+(v<0?'bad':'good')+'">'+brl(v)+'</span></div>'};
  var nota=function(l,v){return '<div class="note">'+esc(l)+': <strong class="num '+(v<0?'bad':'')+'">'+brl(v)+'</strong></div>'};
  /* contas do mês do extrato que continuam sem baixa ainda vão sair desse dinheiro */
  var aberto=function(m){
    var v=doMes(m).aPagar.reduce(function(t,x){return t+(+x.valor||0)},0);
    return v>0?'<div class="note w">Há '+brl(v)+' em contas de '+esc(soMes(m))+' sem baixa. A previsão não desconta esse valor.</div>':'';
  };
  var curto=function(m,d){return +ultimoDia(m).slice(8)-+d.slice(8)>4?'<div class="note w">O extrato de '+esc(soMes(m))+' vai só até '+diaMes(d)+'. Importe o do mês inteiro para o número ficar certo.</div>':''};
  /* mês encerrado: vale o que o banco mostrou */
  if(real){
    var p=saldoDe(prox);
    h+=grande('Na conta em '+diaMes(ex.d)+', pelo extrato',ex.v)+curto(k,ex.d);
    if(p&&!p.vazio)h+=nota('Previsto no fim de '+nomeMes(prox),p.fim)+aberto(k);
    else h+='<p class="muted small">Lance as entradas e contas de '+esc(soMes(prox))+' para ver a previsão.</p>';
    return h+'</section>';
  }
  var parcial=ex?'Na conta em '+diaMes(ex.d)+', pelo extrato':'';
  if(!s)return h+(ex?grande(parcial,ex.v):'')+
    '<p class="empty">Importe o extrato de '+esc(soMes(ant))+' e o saldo vem sozinho. Se ele já foi importado antes, importe de novo: nada se repete.</p>'+
    '<div class="grid2 w"><button class="btn pri" data-act="enviar">Importar extrato</button><button class="btn" data-act="saldo">Informar à mão</button></div></section>';
  var rot=s.informado?'Sobrou de '+soMes(ant):s.extrato?'Na conta em '+diaMes(s.extrato)+' (extrato)':'Deve sobrar de '+soMes(ant);
  var avisos=s.extrato?curto(ant,s.extrato)+aberto(ant):'';
  if(s.informado&&fechado(ant))avisos='<p class="muted small">Valor informado à mão. No extrato de '+esc(soMes(ant))+' o saldo é '+brl(S.exSaldo[ant].v)+'. Para voltar a usar o do extrato, toque em Editar e em Apagar.</p>';
  var hoje=ex?valor('Na conta em '+diaMes(ex.d)+' (extrato)',ex.v):'';
  if(s.vazio){
    if(s.vazio!==k)return h+(ex?grande(parcial,ex.v):'')+'<p class="empty">Lance as contas de '+esc(nomeMes(s.vazio))+' para a previsão chegar até '+esc(nome)+'.</p></section>';
    return h+'<div class="grid2">'+valor(rot,s.ini)+hoje+'</div>'+avisos+'<p class="empty">Lance as entradas e contas de '+esc(nome)+' para ver a previsão.</p></section>';
  }
  h+=grande('Previsto no fim de '+nome,s.fim)+
    '<div class="grid2">'+valor(rot,s.ini)+hoje+valor('Entradas de '+nome,s.ent)+valor('Gastos de '+nome,s.gas)+(s.dest?valor('Destinado',s.dest):'')+'</div>'+avisos;
  var q=saldoDe(prox);
  if(q&&!q.vazio)h+=nota('Seguindo assim, no fim de '+nomeMes(prox),q.fim);
  return h+'<p class="muted small">Soma o que sobrou com as entradas e tira os gastos lançados no mês, pagos ou não'+(s.dest?', e o que foi destinado no fechamento':'')+'.'+
    (s.diariaJa||s.diariaVem?' A diária do salário cai no último dia útil do mês anterior'+(s.diariaJa?': a de '+esc(nome)+' ('+brl(s.diariaJa)+') já está no saldo inicial':'')+(s.diariaVem?(s.diariaJa?' e':':')+' a de '+esc(soMes(prox))+' ('+brl(s.diariaVem)+') entra no fim deste mês':'')+'.':'')+'</p></section>';
}
function vInicio(){
  var k=casa(), d=dividas(), m=doMes(S.mes), pl=planoDiv(), h="";
  h+=cartaoSaldo("a");
  h+='<section class="panel sheet" data-col="a"><div class="hero">'+casaSvg(k.pct)+'<div style="display:flex;flex-direction:column;gap:6px;min-width:0">'+
     '<span class="eyebrow">Entrada da casa</span>'+
     '<span class="num big">'+brl0(k.disp)+'</span>'+
     '<span class="muted small">de '+brl0(k.alvo)+' ('+(k.c.entradaPct)+'% de entrada + '+k.c.custosPct+'% de escritura e ITBI)</span>'+
     '</div></div>'+
     '<div class="grid2"><div class="stat tile"><span class="lbl">Prazo</span><span class="num val">'+k.meses+' meses</span><span class="muted small">até '+esc(nomeMes(k.c.prazo))+'</span></div>'+
     '<div class="stat tile"><span class="lbl">Guardar por mês</span><span class="num val">'+brl0(k.porMes)+'</span><span class="muted small">'+(k.previsto?'ou '+brl0(k.porMesP)+' se entrarem os valores a receber':'sem contar valores a receber')+'</span></div></div></section>';

  var av=[];
  m.aPagar.forEach(function(x){var v=vencInfo(x);if(v)av.push('<div class="item"><span class="nm">'+esc(x.nome)+'<small>'+brl(x.valor)+'</small></span><span class="pill '+v.c+'">'+v.t+'</span></div>')});
  m.fora.forEach(function(o){var c=o.c;if(m.plan[c])av.push('<div class="item"><span class="nm">'+esc(c)+'<small>previsto '+brl0(m.plan[c])+', gasto de '+brl0(m.real[c])+(m.aberto[c]?', e ainda há '+brl0(m.aberto[c])+' em contas a pagar':'')+'</small></span><span class="pill no">Estourou '+brl0(o.v)+'</span></div>')});
  if(av.length)h+='<section class="panel" data-col="b"><h2>Atenção</h2><div class="list">'+av.join("")+'</div></section>';

  var r=achar(S.met,"reserva");
  if(r){
    var rp=+r.valor?Math.min(1,(+r.guardado||0)/r.valor):0;
    h+='<section class="panel" data-col="b"><div class="row"><h2>Reserva de emergência</h2>'+(rp>=1?'<span class="pill ok">Completa</span>':'<button class="icon w" data-act="ed-meta" data-id="reserva">Editar</button>')+'</div>'+
       '<div class="row" style="justify-content:flex-start;align-items:baseline"><span class="num big2">'+brl0(r.guardado)+'</span><span class="muted">de '+brl0(r.valor)+'</span></div>'+
       '<div class="bar g"><i style="width:'+Math.round(rp*100)+'%"></i></div>'+
       '<p class="muted small">É ela que evita o empréstimo rápido e os juros por atraso.</p></section>';
  }

  h+='<section class="panel" data-col="b"><div class="row"><h2>Não dever a ninguém</h2>'+
     (d.ativas.length?'<span class="pill pend">'+d.ativas.length+' em aberto</span>':(S.div.length?'<span class="pill ok">Tudo quitado</span>':''))+'</div>';
  if(!S.div.length) h+='<p class="empty">Nenhuma dívida cadastrada ainda. Cadastre na aba Dívidas.</p>';
  else{
    h+='<div class="grid2"><div class="stat"><span class="lbl">Saldo devedor</span><span class="num val bad">'+brl0(d.saldo)+'</span>'+(d.semSaldo?'<span class="muted small">'+d.semSaldo+' sem saldo informado</span>':'')+'</div>'+
       '<div class="stat"><span class="lbl">Parcelas por mês</span><span class="num val">'+brl0(d.parcelas)+'</span></div></div>'+
       '<div class="bar g"><i style="width:'+(S.div.length?Math.round(100*d.quitadas/S.div.length):0)+'%"></i></div>'+
       '<p class="muted small">'+d.quitadas+' de '+S.div.length+' dívidas quitadas'+(pl.limpo?'. Nome limpo no Serasa previsto para '+esc(nomeMes(pl.limpo)):'')+'.</p>';
  }
  h+='</section>';

  h+='<section class="panel" data-col="a"><div class="row"><h2 class="cap1">'+esc(nomeMes(S.mes))+'</h2><a class="icon" href="#mes">Abrir o mês</a></div>'+
     '<div class="grid2"><div class="stat"><span class="lbl">Entradas</span><span class="num val">'+brl0(m.tEnt)+'</span></div>'+
     '<div class="stat"><span class="lbl">Gastos</span><span class="num val">'+brl0(m.tGas+m.estouro)+'</span></div>'+
     '<div class="stat"><span class="lbl">Sobra prevista</span><span class="num val '+(m.sobra<0?'bad':'good')+'">'+brl0(m.sobra)+'</span></div></div>';
  if(m.aPagar.length){
    var fp=m.aPagar.slice().sort(function(a,b){return (+a.venc||99)-(+b.venc||99)});
    h+='<h3>Falta pagar</h3><div class="list">'+fp.slice(0,6).map(function(x){return '<div class="item"><span class="nm">'+esc(x.nome)+(+x.venc?'<small>vence dia '+(+x.venc)+'</small>':'')+'</span><span class="num vl">'+brl(x.valor)+'</span></div>'}).join("")+'</div>';
    if(fp.length>6) h+='<p class="muted small">e mais '+(fp.length-6)+' no mês</p>';
  } else if(m.contas.length) h+='<p class="good">Todas as contas do mês estão pagas.</p>';
  else h+='<p class="empty">Nenhum lançamento neste mês.</p>';
  h+='</section>';
  if(!vazio())h+=cartaoRelatorio("b");
  return h;
}
function chaveFixa(x){return x.teto?("teto:"+(x.categoria||"Outros")):(x.tipo==="entrada"?"e:":"g:")+String(x.nome||"").toLowerCase()}
function linhaLanc(x){
  var g=x.tipo!=="entrada",conta=g&&!x.teto&&!x.real,v=vencInfo(x),sub=g?[x.categoria||"Outros"]:[];
  if(conta&&+x.venc&&!v)sub.push("dia "+(+x.venc));
  if(!g&&+x.venc)sub.push("cai dia "+(+x.venc));
  if(x.quando)sub.push(x.quando);
  if(x.cheio)sub.push(x.ferias+" dias de férias descontados de "+brl(x.cheio));
  if(x.real&&x.dia)sub.push("dia "+x.dia);
  if(x.cartao&&!x.teto)sub.push("no cartão, fatura de "+soMes(addMes(x.mes,1)));
  if(x.noExtrato){sub.push("saiu em "+diaMes(x.noExtrato));if(Math.abs(x.valor-x.previsto)>=0.005)sub.push("previsto "+brl(x.previsto))}
  if(x.quem)sub.push(x.quem);
  return '<div class="item lanc'+(conta&&x.pago?' paga':'')+'">'+(conta?'<button class="chk w '+(x.pago?'on':'')+'" data-act="'+(x.noExtrato?'pagoext':'pago')+'" data-id="'+esc(x.id)+'" aria-label="'+(x.pago?'Marcar como não pago':'Marcar como pago')+': '+esc(x.nome)+'">'+(x.pago?'✓':'')+'</button>':'')+
    '<button class="linha" data-act="ed-lanc" data-id="'+esc(x.id)+'" aria-label="Editar '+esc(x.nome)+'"><span class="nm">'+esc(x.nome)+(sub.length?'<small>'+esc(sub.join(" · "))+'</small>':'')+'</span>'+
    '<span class="fim"><span class="num vl'+(g?'':' good')+'">'+brl(x.valor)+'</span>'+(v?'<span class="pill '+v.c+'">'+v.t+'</span>':'')+'</span></button></div>';
}
function vMes(){
  var m=doMes(S.mes), h="", fe=S.fech[S.mes]||[], temAlgo=m.ent.length||m.gas.length||m.avulsos.length||m.noCartao.length||m.fatura;
  var ant=S.lanc.filter(function(x){return x.fixo&&x.mes<S.mes}).map(function(x){return x.mes}).sort().pop();
  var tem={};S.lanc.forEach(function(x){if(x.mes===S.mes)tem[chaveFixa(x)]=1});
  var faltam=ant?S.lanc.filter(function(x){return x.mes===ant&&x.fixo&&!tem[chaveFixa(x)]}).length:0;
  var total=function(a){return a.reduce(function(t,x){return t+(+x.valor||0)},0)};
  h+='<div class="monthnav mesnav"><button class="btn sm" data-act="mes-" aria-label="Mês anterior">‹</button><h2>'+esc(nomeMes(S.mes))+'</h2><button class="btn sm" data-act="mes+" aria-label="Próximo mês">›</button></div>';

  /* resumo em forma de conta: entradas menos cada saída dá a sobra */
  var tTetos=m.tGas-m.tContas-m.fatura, s=fechado(S.mes)?null:saldoDe(S.mes);
  var linha=function(l,v,c,sub){return '<div class="conta-li'+(c?' '+c:'')+'"><span>'+esc(l)+(sub?'<small>'+esc(sub)+'</small>':'')+'</span><span class="num">'+v+'</span></div>'};
  h+='<section class="panel sheet resumo-mes"><div><span class="eyebrow">'+(m.sobra<0?'Falta em ':'Sobra de ')+esc(soMes(S.mes))+'</span><span class="num big sobra'+(m.sobra<0?' neg':'')+'">'+brl(m.sobra)+'</span>'+
    (s&&!s.vazio?'<span class="muted small">Na conta no fim do mês: <strong class="num">'+brl(s.fim)+'</strong></span>':'')+'</div>'+
    '<div class="conta">'+linha("Entradas",brl(m.tEnt),"mais")+linha("Contas do mês","− "+brl(m.tContas),"",m.ajustes.length?"ajustado pelo extrato: "+m.ajustes.map(function(o){return o.nome.replace(/ \(.*\)$/,"")+"\u00a0"+(o.v>0?"+":"−")+brl(Math.abs(o.v))}).join(" · "):"")+
    (tTetos>0.005?linha("Tetos de gasto","− "+brl(tTetos)):'')+
    (m.fatura?linha("Compras no cartão","− "+brl(m.fatura)):'')+
    (m.estouro>0.005?linha("Acima do previsto","− "+brl(m.estouro),"alerta",m.fora.map(function(o){return o.nome+"\u00a0"+brl(o.v)}).join(" · ")):'')+'</div>'+
    (m.tContas?'<div class="pagos"><div class="bar"><i style="width:'+Math.round(100*m.pago/m.tContas)+'%"></i></div><span class="muted small">'+brl(m.pago)+' pagos de '+brl(m.tContas)+' em contas</span></div>':'')+'</section>';
  if(fe.length)h+='<div class="note">Mês fechado: '+fe.map(function(x){return brl(x.v)+' para '+esc(x.d)}).join(', ')+'.</div>';
  h+='<div class="acoes w"><button class="btn pri" data-act="add-gasto">+ Conta</button><button class="btn" data-act="add-entrada">+ Entrada</button>'+(temAlgo?'<button class="btn" data-act="fechar">'+(fe.length?'Destinar mais':'Fechar mês')+'</button>':'')+
     (faltam?'<button class="btn larga" data-act="copiar" data-de="'+esc(ant)+'">Trazer '+faltam+' fixa'+(faltam>1?'s':'')+' de '+esc(mesCurto(ant))+'</button>':'')+'</div>';

  if(!temAlgo){
    h+='<section class="panel" data-col="a"><p class="empty">Nenhum lançamento em '+esc(nomeMes(S.mes))+'.</p></section>';
    return h+cartaoSaldo("b")+vExtrato(m,"");
  }
  /* no celular, uma parte de cada vez; no computador aparece tudo em duas colunas */
  var oc=function(a){return S.aba===a?'':' oculta'};
  h+='<div class="seg" role="tablist">'+[["contas","Contas"],["tetos","Categorias"],["banco","Banco"]].map(function(o){
    return '<button role="tab" aria-selected="'+(S.aba===o[0])+'" class="'+(S.aba===o[0]?'on':'')+'" data-act="aba" data-aba="'+o[0]+'">'+o[1]+'</button>'}).join("")+'</div>';

  var ord=m.contas.concat(m.noCartao).sort(function(a,b){return (+a.venc||99)-(+b.venc||99)||(a.criado||0)-(b.criado||0)});
  var abertas=ord.filter(function(x){return !x.pago}), pagas=ord.filter(function(x){return x.pago});
  var grupo=function(l,a){return a.length?'<div class="grupo"><h3>'+l+'</h3><span class="num muted">'+brl(total(a))+'</span></div><div class="list">'+a.map(linhaLanc).join("")+'</div>':''};
  h+='<section class="panel'+oc("contas")+'" data-col="a"><h2>Contas do mês</h2>'+(grupo("A pagar",abertas)+grupo("Pagas",pagas)||'<p class="empty">Nenhuma conta lançada.</p>')+
    (m.doCartao?'<div class="note">Compras no cartão em '+esc(soMes(addMes(S.mes,-1)))+': <strong class="num">'+brl(m.doCartao)+'</strong>. '+(m.fatura?'Somado aos gastos deste mês, além da fatura prevista. Ao marcar a fatura como paga, vale só o valor dela.':'A fatura deste mês já está paga e inclui essas compras.')+'</div>':'')+'</section>';
  h+='<section class="panel'+oc("contas")+'" data-col="a"><div class="row"><h2>Entradas</h2><span class="num good">'+brl(m.tEnt)+'</span></div><div class="list">'+(m.ent.map(linhaLanc).join("")||'<p class="empty">Nenhuma entrada lançada.</p>')+'</div></section>';
  if(m.avulsos.length){
    var av=m.avulsos.slice().sort(function(a,b){return (b.criado||0)-(a.criado||0)});
    h+='<section class="panel'+oc("contas")+'" data-col="a"><h2>Lançamentos rápidos</h2><div class="list">'+av.map(linhaLanc).join("")+'</div>'+
       (m.temExt?'<p class="muted small">Os de datas já cobertas pelo extrato ficam só como anotação.</p>':'')+'</section>';
  }

  var ks=m.cats.slice().sort(function(a,b){return (m.real[b]||0)-(m.real[a]||0)||(m.plan[b]||0)-(m.plan[a]||0)});
  h+='<section class="panel'+oc("tetos")+'" data-col="b"><div class="row"><h2>Por categoria</h2><button class="btn sm w" data-act="add-teto">+ Teto</button></div><div>'+
     ks.map(function(c){var r=m.real[c]||0,p=m.plan[c]||0,f=m.fora.filter(function(o){return o.c===c})[0],over=!!f;
       return '<div class="teto"><div class="row"><span class="cn">'+esc(c)+'</span><span class="num '+(over?'bad':'')+'">'+(over?'passou '+brl(f.v):'resta '+brl(p-r))+'</span></div>'+
         '<div class="bar'+(over?' r':'')+'"><i style="width:'+(p?Math.min(100,Math.round(100*r/p)):(r?100:0))+'%"></i></div>'+
         '<span class="muted small">gastou '+brl(r)+(p?' de '+brl(p):', sem nada previsto')+(m.aberto[c]?' · '+brl(m.aberto[c])+' em contas ainda a pagar':'')+'</span></div>'}).join("")+'</div>'+
     '<p class="muted small">'+(m.temExt?'Gasto real vindo do extrato, mais o que foi lançado depois da última data dele.':'Gasto real: contas pagas mais os lançamentos rápidos. Importe o extrato para ficar exato.')+'</p>'+
     (m.tetos.length?'<h3>Tetos definidos</h3><div class="list">'+m.tetos.map(linhaLanc).join("")+'</div>':'')+'</section>';
  return h+cartaoSaldo("b").replace('class="panel"','class="panel'+oc("banco")+'"')+vExtrato(m,oc("banco"));
}
function vExtrato(m,classe){
  var it=S.ext[S.mes]||[],h='<section class="panel'+classe+'" data-col="b"><div class="row"><h2>Extrato do banco</h2><button class="btn sm w" data-act="enviar">Importar extrato</button></div>';
  if(!it.length)return h+'<p class="empty">Baixe o extrato no aplicativo do banco (PDF do Bradesco, OFX ou CSV) e importe aqui. O app separa por categoria e compara o gasto real com os tetos.</p></section>';
  var tR=0,tE=0;
  it.forEach(function(x,i){if(m.conf[i].c==="Ignorar")return;if(x.e)tE+=x.v;else tR+=x.v});
  h+='<div class="grid2"><div class="stat"><span class="lbl">Saiu da conta</span><span class="num val">'+brl(tR)+'</span></div><div class="stat"><span class="lbl">Entrou na conta</span><span class="num val">'+brl(tE)+'</span></div></div>';
  var semBaixa=m.contas.filter(function(c){return !c.noExtrato});
  h+='<details id="extdet"'+(S.extOpen?' open':'')+'><summary>Ver os '+it.length+' lançamentos</summary><div class="list">'+
    it.map(function(x,i){return {x:x,i:i}}).sort(function(a,b){return a.x.d<b.x.d?1:a.x.d>b.x.d?-1:a.i-b.i}).map(function(o){
      var x=o.x,cf=m.conf[o.i],ops=x.e?["Entrada","Ignorar"]:CATS.concat(["Ignorar"]);
      return '<div class="item mov"><span class="nm">'+esc(x.t)+'<small>'+esc(x.d.slice(8)+'/'+x.d.slice(5,7)+(cf.conta?' · é a conta '+cf.conta:''))+'</small></span><span class="num vl '+(x.e?'good':'')+'">'+(x.e?'+ ':'')+brl(x.v)+'</span>'+
        '<select class="w" data-ext="'+o.i+'" aria-label="Categoria de '+esc(x.t)+'">'+ops.map(function(c){return '<option'+(c===cf.c?' selected':'')+'>'+esc(c)+'</option>'}).join("")+
        (!x.e&&!cf.conta&&semBaixa.length?'<optgroup label="É o pagamento de">'+semBaixa.map(function(c){return '<option value="conta:'+esc(c.id)+'">'+esc(c.nome)+'</option>'}).join("")+'</optgroup>':'')+'</select></div>'}).join("")+'</div></details>';
  h+='<p class="muted small">O que está em Ignorar não entra na conta: transferência entre as suas contas, empréstimo que caiu e devolução.</p></section>';
  return h;
}
function mesCurto(k){var p=k.split("-");return new Date(Date.UTC(+p[0],+p[1]-1,15)).toLocaleDateString("pt-BR",{month:"short",year:"numeric",timeZone:"UTC"})}
function vDividas(){
  var d=dividas(), pl=planoDiv(), h="";
  h+='<section class="panel" data-col="a"><div class="row"><h2>Dívidas</h2><button class="btn pri sm w" data-act="add-div">+ Dívida</button></div>'+
     '<div class="grid2"><div class="stat"><span class="lbl">Saldo devedor</span><span class="num val bad">'+brl(d.saldo)+'</span></div>'+
     '<div class="stat"><span class="lbl">Parcelas por mês</span><span class="num val">'+brl(d.parcelas)+'</span></div></div>'+
     (d.semSaldo?'<div class="note w">'+d.semSaldo+' dívida(s) ainda sem o saldo total. Preencha para o plano ficar certo.</div>':'')+'</section>';
  if(!S.div.length){h+='<section class="panel" data-col="b"><p class="empty">Nenhuma dívida cadastrada. Use o botão acima.</p></section>';return h}
  if(d.ativas.length){
    h+='<section class="panel" data-col="a"><h2>Plano de quitação</h2><div class="grid2">'+
       '<div class="stat"><span class="lbl">Nome limpo no Serasa</span><span class="num val cap1 '+(pl.temSerasa?'':'good')+'">'+(pl.temSerasa?(pl.limpo?esc(nomeMes(pl.limpo)):'sem data'):'já está')+'</span></div>'+
       '<div class="stat"><span class="lbl">Sem nenhuma dívida</span><span class="num val cap1">'+(pl.livre?esc(nomeMes(pl.livre)):'sem data')+'</span></div></div>'+
       '<p class="muted small">A data vem do mês previsto de cada dívida ou, nas parceladas, do saldo dividido pela parcela.</p></section>';
  }
  var ord=S.div.slice().sort(function(a,b){return (a.quitada?1:0)-(b.quitada?1:0)||(fimDiv(a)||"9999").localeCompare(fimDiv(b)||"9999")||(+a.total||9e9)-(+b.total||9e9)});
  h+='<section class="panel" data-col="b"><h3>Na ordem em que saem</h3><div class="list">'+ord.map(function(x){
    var f=fimDiv(x);
    return '<div class="item"><span class="nm">'+esc(x.credor)+'<small>'+(+x.parcela?brl(x.parcela)+' por mês':'à vista')+(x.serasa?' · no Serasa':'')+(x.obs?' · '+esc(x.obs):'')+'</small></span>'+
      (x.quitada?'<span class="pill ok">Quitada</span>':((f?'<span class="pill info">'+esc(mesCurto(f))+'</span>':'<span class="pill pend">Sem data</span>')+(+x.total?'<span class="num vl">'+brl0(x.total)+'</span>':'<span class="pill pend">Saldo?</span>')))+
      '<button class="icon w" data-act="ed-div" data-id="'+esc(x.id)+'">Editar</button></div>'}).join("")+'</div></section>';
  return h;
}
function vCasa(){
  var k=casa(), h="";
  h+='<section class="panel" data-col="a"><div class="row"><h2>Meta da casa</h2><button class="btn sm w" data-act="cfg">Ajustar meta</button></div>'+
     '<div class="grid2"><div class="stat"><span class="lbl">Valor da casa</span><span class="num val">'+brl0(k.c.metaCasa)+'</span></div>'+
     '<div class="stat"><span class="lbl">Entrada + custos</span><span class="num val">'+brl0(k.alvo)+'</span></div>'+
     '<div class="stat"><span class="lbl">Já guardado</span><span class="num val good">'+brl0(k.guardado)+'</span>'+(k.fgts?'<span class="muted small">+ '+brl0(k.fgts)+' de FGTS</span>':'<span class="muted small">sem FGTS informado</span>')+'</div>'+
     '<div class="stat"><span class="lbl">Falta</span><span class="num val">'+brl0(k.falta)+'</span></div></div>'+
     '<div class="bar"><i style="width:'+Math.round(k.pct*100)+'%"></i></div>'+
     '<p class="muted small">Para chegar em '+esc(nomeMes(k.c.prazo))+': '+brl0(k.porMes)+' por mês'+(k.previsto?', ou '+brl0(k.porMesP)+' por mês se entrarem os '+brl0(k.previsto)+' previstos abaixo':'')+'.</p></section>';

  h+='<section class="panel" data-col="a"><div class="row"><h2>Guardado para a casa</h2><button class="btn pri sm w" data-act="add-apo">+ Depósito</button></div><div class="list">'+
     (S.apo.slice().sort(function(a,b){return String(b.data).localeCompare(String(a.data))}).map(function(x){
       return '<div class="item"><span class="nm">'+esc(x.nota||"Depósito")+'<small>'+esc(String(x.data||"").split("-").reverse().join("/"))+'</small></span><span class="num vl">'+brl(x.valor)+'</span><button class="icon w" data-act="ed-apo" data-id="'+esc(x.id)+'">Editar</button></div>'}).join("")||
     '<p class="empty">Nada guardado ainda. Cada depósito na reserva da casa entra aqui e enche a casa do início.</p>')+'</div></section>';

  h+='<section class="panel" data-col="b"><div class="row"><h2>Valores a receber</h2><button class="btn sm w" data-act="add-rec">+ Valor</button></div><div class="list">'+
     (S.rec.map(function(x){
       return '<div class="item"><span class="nm">'+esc(x.nome)+'<small>'+esc(x.status||"")+(+x.valor?' · pedido de '+brl0(x.valor):'')+'</small></span>'+
       (x.recebido?'<span class="pill ok">Recebido</span>':'<span class="num vl">'+brl0(x.estimado)+'</span>')+
       '<button class="icon w" data-act="ed-rec" data-id="'+esc(x.id)+'">Editar</button></div>'}).join("")||'<p class="empty">Nenhum valor a receber cadastrado.</p>')+'</div>'+
     '<p class="muted small">O número à direita é a estimativa do que deve sobrar líquido. Não conta como guardado até cair na conta.</p></section>';

  h+='<section class="panel" data-col="b"><div class="row"><h2>Próximas metas</h2><button class="btn sm w" data-act="add-meta">+ Meta</button></div><div class="list">'+
     (S.met.slice().sort(function(a,b){return (a.criado||0)-(b.criado||0)}).map(function(x){
       var p=+x.valor?Math.min(1,(+x.guardado||0)/x.valor):0;
       return '<div class="item" style="flex-wrap:wrap"><span class="nm">'+esc(x.nome)+'<small>'+esc(x.obs||"")+'</small></span><span class="num vl">'+(+x.valor?brl0(x.guardado)+' de '+brl0(x.valor):'definir valor')+'</span><button class="icon w" data-act="ed-meta" data-id="'+esc(x.id)+'">Editar</button><div class="bar" style="flex-basis:100%"><i style="width:'+Math.round(p*100)+'%"></i></div></div>'}).join("")||
     '<p class="empty">Nenhuma outra meta cadastrada.</p>')+'</div></section>';

  var cen=cenarios();
  h+='<section class="panel" data-col="a"><div class="row"><h2>E se mudar?</h2><button class="btn sm w" data-act="cfg">Ajustar</button></div>'+
     '<div><div class="cen hd"><span>Cenário</span><span>Entrada</span><span>Casa até</span></div>'+
     cen.map(function(o){return '<div class="cen"><span>'+esc(o.l)+'<br><small class="muted">parcela de '+brl0(o.m.parcela)+'</small></span><span class="num">'+brl0(o.e)+'</span><span class="num '+(o.m.v>=k.c.metaCasa?'good':'')+'">'+brl0(o.m.v)+'</span></div>'}).join("")+'</div>'+
     '<p class="muted small">"Casa até" é o maior valor de imóvel que fecha no cenário, considerando a entrada disponível e a parcela de até 30% da renda. O que trava hoje é a '+esc(cen[0].m.trava==="entrada"?"entrada":"renda")+'.</p></section>';

  var pts=serie();
  h+='<section class="panel" data-col="b"><h2>Para onde vocês vão</h2>'+evoSvg(pts)+
     '<div class="leg"><span><i style="background:var(--bad)"></i>Dívida</span><span><i style="background:var(--good)"></i>Guardado</span></div>'+
     '<p class="muted small">Projeção de 2 anos pelas parcelas, pelas datas de quitação e pela sobra do mês atual. Cada mês fechado no app vira um ponto real.</p></section>';

  var ok=k.renda>=k.rendaNec;
  h+='<section class="panel" data-col="a"><h2>O financiamento fecha?</h2>'+
     '<div class="grid2"><div class="stat"><span class="lbl">Valor financiado</span><span class="num val">'+brl0(k.fin)+'</span></div>'+
     '<div class="stat"><span class="lbl">Parcela inicial</span><span class="num val">'+brl0(k.price)+' a '+brl0(k.sac)+'</span></div>'+
     '<div class="stat"><span class="lbl">Renda exigida</span><span class="num val">'+brl0(k.rendaNec)+'</span></div>'+
     '<div class="stat"><span class="lbl">Renda de vocês</span><span class="num val '+(ok?'good':'warn')+'">'+brl0(k.renda)+'</span></div></div>'+
     '<div class="note '+(ok?'':'w')+'">'+(ok?'Com a renda atual o banco aprova essa parcela.':'Com a renda atual o banco financia cerca de '+brl0(k.cabe)+'. Para a casa de '+brl0(k.c.metaCasa)+' é preciso renda maior, entrada maior ou as duas coisas.')+'</div>'+
     '<p class="muted small">Estimativa com juros de '+String(k.c.jurosAno).replace(".",",")+'% ao ano, 35 anos e parcela de até 30% da renda. O banco dá o número final.</p></section>';
  return h;
}
function vazio(){return !S.lanc.length&&!S.div.length&&!S.met.length}
function vAjustes(){
  var ult="";try{ult=localStorage.getItem("jgfin:ultimaCopia")||""}catch(e){}
  return '<section class="panel" data-col="a"><h2>Cópia de segurança</h2><p class="muted small">Os dados ficam só neste aparelho. Se limpar o navegador ou trocar de celular, só a cópia traz tudo de volta. O arquivo sai criptografado e abre com a senha usada no dia em que foi salvo.</p>'+
    '<p class="muted small">'+(ult?'Última cópia: '+esc(dataBR(ult))+'.':'Nenhuma cópia salva ainda.')+'</p>'+
    '<div class="botoes"><button class="btn pri" data-act="salvar-copia">Salvar cópia</button><button class="btn" data-act="abrir-copia">Abrir arquivo de dados</button></div></section>'+
    '<section class="panel" data-col="b"><h2>Meu salário</h2><p class="muted small">'+(S.sal&&S.sal.desde?'Calculado sozinho a partir de '+esc(nomeMes(S.sal.desde))+'.':'Informe uma vez e o app calcula as entradas de cada mês, contando os dias úteis.')+'</p><div class="botoes"><button class="btn" data-act="salario">'+(S.sal?'Ajustar':'Configurar')+'</button></div></section>'+
    '<section class="panel" data-col="b"><h2>Nomes e meta</h2><div class="botoes"><button class="btn" data-act="cfg">Ajustar nomes, rendas e meta</button></div></section>'+
    cartaoRelatorio("b")+
    '<section class="panel" data-col="b"><h2>Segurança</h2><p class="muted small">O app tranca sozinho depois de 5 minutos parado ou 3 minutos em segundo plano. Fotos e arquivos enviados são lidos aqui no aparelho e não são guardados.</p>'+
    '<div class="botoes"><button class="btn" data-act="trancar">Trancar agora</button><button class="btn" data-act="trocar-senha">Trocar senha</button><button class="btn danger" data-act="apagar-tudo">Apagar tudo deste aparelho</button></div></section>';
}
/* tela larga: reparte os cartões em duas colunas. No celular nada muda. */
var telaLarga=window.matchMedia("(min-width:1024px)");
function emColunas(v){
  if(!telaLarga.matches)return;
  var caixa=document.createElement("div"),a=document.createElement("div"),b=document.createElement("div");
  caixa.className="colunas";a.className=b.className="col";
  Array.prototype.slice.call(v.children).forEach(function(el){var c=el.getAttribute("data-col");if(c)(c==="b"?b:a).appendChild(el)});
  if(!a.children.length&&!b.children.length)return;
  caixa.appendChild(a);caixa.appendChild(b);v.appendChild(caixa);
}
telaLarga.addEventListener("change",function(){render()});
function render(){
  if(!S.aberto)return;
  $("titulo").textContent={inicio:"Resumo",mes:"Mês",dividas:"Dívidas",casa:"Metas",ajustes:"Ajustes"}[S.tab]||"Resumo";
  document.querySelectorAll("nav.tabs a").forEach(function(a){a.classList.toggle("on",a.dataset.tab===S.tab)});
  var v=$("view"),h;
  if(!S.ready.lanc){v.innerHTML='<div class="panel"><p class="muted">Carregando…</p></div>';return}
  h=({inicio:vInicio,mes:vMes,dividas:vDividas,casa:vCasa,ajustes:vAjustes}[S.tab]||vInicio)();
  if(S.tab==="inicio"&&vazio())h='<section class="panel"><h2>Comece por aqui</h2><p class="muted">Se você recebeu o arquivo com os seus dados, abra ele agora. Senão, use o botão + ou o botão Enviar.</p><div class="botoes"><button class="btn pri" data-act="abrir-copia">Abrir arquivo de dados</button></div></section>'+h;
  v.innerHTML=h;
  emColunas(v);
  v.classList.toggle("in",!!S.anim);S.anim=false;
}

/* ---------- apresentação em PDF ---------- */
/* Monta páginas A4 deitadas com o mês aberto no app. A tela mostra como ficam e o botão chama a
   impressão do aparelho, onde se escolhe "Salvar como PDF". Nada sai do aparelho. */
function apSlides(){
  var c=cfg(),k=S.mes,m=doMes(k),d=dividas(),pl=planoDiv(),cs=casa(),s=saldoDe(k),L=[],vazioMes=!m.ent.length&&!m.gas.length;
  var nomes=[c.nome1,c.nome2].filter(Boolean).join(" e ")||"Nossa casa";
  var cap=function(t){return t.charAt(0).toUpperCase()+t.slice(1)};
  var mesN=cap(nomeMes(k)),tGas=m.tGas+m.estouro,tTetos=m.tGas-m.tContas-m.fatura;
  var sum=function(a){return a.reduce(function(t,x){return t+(+x.valor||0)},0)};
  var porValor=function(a,b){return (+b.valor||0)-(+a.valor||0)};
  var card=function(l,v,cl,sub,k){return '<div class="ap-card '+(k||"")+'"><span>'+esc(l)+'</span><b class="'+(cl||"")+'">'+v+'</b>'+(sub?'<small>'+esc(sub)+'</small>':'')+'</div>'};
  var linha=function(a,b,cl,x){return '<div class="ap-li '+(x||"")+'"><span>'+a+'</span><b class="'+(cl||"")+'">'+b+'</b></div>'};
  var pq=function(t){return '<small>'+esc(t)+'</small>'};
  var barra=function(p,r){return '<div class="ap-barra"><i class="'+(r?"r":"")+'" style="width:'+Math.max(0,Math.min(100,Math.round(p*100)))+'%"></i></div>'};
  var nota=function(t){return '<div class="ap-nota">'+t+'</div>'};
  var r,i;

  /* resumo do mês */
  if(vazioMes)r='<p class="ap-grande">Nada lançado em '+esc(nomeMes(k))+' ainda.</p>';
  else{
    r='<div class="ap-cards">'+card("Entra",brl0(m.tEnt),"","","v")+card("Sai",brl0(tGas),"",m.estouro>0.005?"inclui "+brl0(m.estouro)+" acima dos tetos":"","r")+card("Sobra",brl0(m.sobra),m.sobra<0?"bad":"good","","hero")+'</div>';
    var bl='';if(m.tEnt>0)bl+='<div class="ap-bloco"><p>Dos '+brl0(m.tEnt)+' que entram, '+brl0(tGas)+' ('+Math.round(100*tGas/m.tEnt)+'%) já têm destino.</p>'+barra(tGas/m.tEnt,tGas>m.tEnt)+'</div>';
    if(m.tContas>0)bl+='<div class="ap-bloco"><p>'+brl0(m.pago)+' pagos de '+brl0(m.tContas)+' em contas.</p>'+barra(m.pago/m.tContas)+'</div>';if(bl)r+='<div class="ap-2">'+bl+'</div>';
    if(s&&!s.vazio)r+=nota('Previsto na conta no fim de '+esc(soMes(k))+': <b class="'+(s.fim<0?"bad":"")+'">'+brl0(s.fim)+'</b>');
  }
  L.push({k:"Resumo do mês",t:mesN,c:r});

  /* entradas e contas */
  if(m.ent.length||m.contas.length){
    var cts=m.contas.slice().sort(porValor),resto=cts.slice(5);
    r='<div class="ap-2"><div class="ap-pn"><h3>De onde vem</h3>'+
      (m.ent.slice().sort(porValor).slice(0,6).map(function(x){return linha(esc(x.nome)+(x.cheio?pq(x.ferias+" dias de férias descontados"):""),brl0(x.valor),"good")}).join("")||'<p class="mut">Nenhuma entrada lançada.</p>')+
      linha("<strong>Total</strong>",brl0(m.tEnt),"good","tot")+'</div>'+
      '<div class="ap-pn"><h3>Para onde vai</h3>'+
      cts.slice(0,5).map(function(x){return linha((x.pago?"✓ ":"")+esc(x.nome)+(+x.venc?pq("vence dia "+(+x.venc)):""),brl0(x.valor))}).join("")+
      (resto.length?linha("e mais "+resto.length+" contas",brl0(sum(resto))):"")+
      (tTetos>0.005?linha("Tetos de gasto",brl0(tTetos)):"")+
      (m.fatura?linha("Compras no cartão",brl0(m.fatura)):"")+
      linha("<strong>Total</strong>",brl0(m.tGas),"","tot")+'</div></div>';
    L.push({k:"Detalhe",t:"De onde vem e para onde vai",c:r});
  }

  /* tetos por categoria */
  var ks=m.cats.filter(function(x){return (m.plan[x]||0)>0||(m.real[x]||0)>0}).sort(function(a,b){return (m.real[b]||0)-(m.real[a]||0)||(m.plan[b]||0)-(m.plan[a]||0)}).slice(0,8);
  if(ks.length){
    r='<div class="ap-grade">'+ks.map(function(x){
      var p=m.plan[x]||0,rl=m.real[x]||0,over=m.est.indexOf(x)>=0;
      return '<div class="ap-teto">'+linha(esc(x),brl0(rl)+(p?' <em>de '+brl0(p)+'</em>':' <em>sem teto</em>'),over?"bad":"")+barra(p?rl/p:(rl?1:0),over)+'</div>';
    }).join("")+'</div><p class="mut">'+(m.temExt?"Gasto real vindo do extrato do banco. Em vermelho, o que passou do teto.":"Gasto real: contas pagas e lançamentos rápidos. Em vermelho, o que passou do teto.")+'</p>';
    L.push({k:"Gastos",t:"Tetos por categoria",c:r});
  }

  /* dívidas */
  if(S.div.length){
    if(!d.ativas.length)r='<p class="ap-grande good">Todas as dívidas estão quitadas.</p>';
    else{
      var at=pl.lista.slice().sort(function(a,b){return (a.f||"9999").localeCompare(b.f||"9999")||(+a.x.total||9e9)-(+b.x.total||9e9)});
      r='<div class="ap-cards ap-c4">'+card("Devemos",brl0(d.saldo),"bad","","r")+card("Parcelas por mês",brl0(d.parcelas),"","","n")+
        card("Nome limpo",pl.temSerasa?(pl.limpo?mesCurto(pl.limpo):"sem data"):"já está",pl.temSerasa?"":"good","","")+card("Sem dívidas",pl.livre?mesCurto(pl.livre):"sem data","","","v")+'</div>'+
        '<div class="ap-pn">'+at.slice(0,7).map(function(o){var x=o.x;
          return linha(esc(x.credor)+pq((+x.parcela?brl0(x.parcela)+" por mês":"à vista")+(x.serasa?" · no Serasa":"")),(o.f?esc(mesCurto(o.f)):"sem data")+" · "+(+x.total?brl0(x.total):"saldo?"))}).join("")+
        (at.length>7?linha("e mais "+(at.length-7)+" dívidas",""):"")+'</div>';
    }
    L.push({k:"Dívidas",t:"Não dever a ninguém",c:r});
  }

  /* casa */
  if(+cs.c.metaCasa>0){
    var ok=cs.renda>=cs.rendaNec;
    r='<div class="ap-2"><div class="ap-anel">'+casaSvg(cs.pct)+'<p>da entrada já está guardada</p></div><div class="ap-pn">'+
      linha("Casa que queremos",brl0(cs.c.metaCasa))+linha("Entrada + escritura",brl0(cs.alvo))+linha("Já guardado",brl0(cs.disp),"good")+
      (cs.previsto?linha("A receber (estimativa)",brl0(cs.previsto)):"")+linha("Falta",brl0(cs.falta))+
      linha("Para comprar até "+esc(nomeMes(cs.c.prazo)),brl0(cs.porMes)+" por mês")+'</div></div>'+
      nota(ok?"Com a renda de hoje o banco aprova a parcela.":"Com a renda de hoje o banco financia cerca de "+brl0(cs.cabe)+". Para a casa inteira falta renda ou entrada maior, ou as duas coisas.");
    L.push({k:"A casa",t:"Entrada da casa",c:r});
  }

  /* próximos meses */
  var rows=[];
  for(i=0;i<4;i++){
    var mk=addMes(k,i),mm=doMes(mk),sd;
    if(!mm.ent.length&&!mm.gas.length)continue;
    sd=saldoDe(mk);
    rows.push({m:mk,e:mm.tEnt,g:mm.tGas+mm.estouro,s:mm.sobra,f:(sd&&!sd.vazio)?sd.fim:null});
  }
  if(rows.length>1){
    var temF=rows.some(function(o){return o.f!=null}),cols='style="grid-template-columns:1.3fr repeat('+(temF?4:3)+',1fr)"';
    r='<div class="ap-tabela"><div class="ap-tab hd" '+cols+'><span>Mês</span><span>Entra</span><span>Sai</span><span>Sobra</span>'+(temF?'<span>Na conta no fim</span>':'')+'</div>'+
      rows.map(function(o,ix){return '<div class="ap-tab'+(ix?'':' at')+'" '+cols+'><span>'+esc(cap(nomeMes(o.m)))+'</span><span>'+brl0(o.e)+'</span><span>'+brl0(o.g)+'</span><span class="'+(o.s<0?"bad":"good")+'">'+brl0(o.s)+'</span>'+(temF?'<span><b>'+(o.f==null?"":brl0(o.f))+'</b></span>':'')+'</div>'}).join("")+'</div>'+
      '<p class="mut">Previsão com o que está lançado em cada mês. Muda conforme entram novas contas.</p>';
    L.push({k:"Daqui para frente",t:"Próximos meses",c:r});
  }

  /* o que conversar */
  var pts=[];
  m.fora.forEach(function(o){if(m.plan[o.c])pts.push(esc(o.c)+" passou do previsto em "+brl0(o.v)+".")});
  m.aPagar.forEach(function(x){var v=vencInfo(x);if(v)pts.push(esc(x.nome)+" ("+brl0(x.valor)+"): "+esc(v.t.toLowerCase())+".")});
  if(m.sobra<0)pts.push("O mês fecha no vermelho em "+brl0(-m.sobra)+".");
  if(faltaFerias(addMes(k,1))||faltaFerias(k))pts.push("Há férias lançadas: falta informar os dias para acertar o salário seguinte.");
  if(d.semSaldo)pts.push(d.semSaldo+" dívida(s) sem o saldo informado.");
  if(+cs.c.metaCasa>0&&cs.falta>0)pts.push("Para a casa: guardar "+brl0(cs.porMes)+" por mês até "+esc(nomeMes(cs.c.prazo))+".");
  L.push({k:"Para fechar",t:"O que decidir juntos",c:pts.length?'<ul class="ap-pts">'+pts.slice(0,6).map(function(t){return '<li>'+t+'</li>'}).join("")+'</ul>':'<p class="ap-grande good">Nada urgente neste mês.</p>'});

  var hoje=dataBR(hojeISO());
  return '<section class="sl capa"><div class="sl-in"><img src="icon-512.png" alt="" width="160" height="160"><h2>Nossas finanças</h2><p class="mes">'+esc(mesN)+'</p><p class="nomes">'+esc(nomes)+'</p>'+(vazioMes?'':'<div class="rsm"><div><span>Entra</span><b>'+brl0(m.tEnt)+'</b></div><div><span>Sai</span><b>'+brl0(tGas)+'</b></div><div><span>Sobra</span><b>'+brl0(m.sobra)+'</b></div></div>')+'<footer><span>JG Finanças</span><span>Gerado em '+esc(hoje)+'</span></footer></div></section>'+
    L.map(function(o,n){return '<section class="sl"><div class="sl-in"><header><div><span class="k">'+esc(o.k)+'</span><h2>'+esc(o.t)+'</h2></div><span class="num">'+(n+2<10?"0":"")+(n+2)+'</span></header><div class="corpo">'+o.c+'</div><footer><span>'+esc(nomes)+' · '+esc(mesN)+'</span><span>'+(n+2)+' / '+(L.length+1)+'</span></footer></div></section>'}).join("");
}
function cartaoRelatorio(col){
  var c=cfg();
  return '<section class="panel" data-col="'+col+'"><h2>Apresentação em PDF</h2><p class="muted small">Monta o resumo do mês em páginas para mostrar'+(c.nome2?' para '+esc(c.nome2):'')+' e salvar em PDF. O arquivo é feito neste aparelho.</p>'+
    '<div class="botoes"><button class="btn pri" data-act="apresentar">Gerar apresentação</button></div></section>';
}
function abrirApres(){
  fecharApres();
  var el=document.createElement("div");el.id="apres";
  el.innerHTML='<div class="ap-topo"><button class="btn" data-act="ap-fechar">Fechar</button><span>'+esc(nomeMes(S.mes))+'</span><button class="btn pri" data-act="ap-pdf">Salvar em PDF</button></div>'+
    '<div class="ap-lista">'+apSlides()+'</div>'+
    '<p class="ap-dica">Em "Salvar em PDF", escolha Salvar como PDF no lugar da impressora. A página já sai deitada, uma por tela.</p>';
  document.body.appendChild(el);document.body.classList.add("ap-aberta");el.scrollTop=0;
}
function fecharApres(){var el=$("apres");if(el)el.remove();document.body.classList.remove("ap-aberta")}
function imprimirApres(){
  var t=document.title,feito=false;
  var fim=function(){if(feito)return;feito=true;document.title=t;window.App.ocupado=false;window.removeEventListener("afterprint",fim)};
  document.title="JG Finanças - "+nomeMes(S.mes);
  window.App.ocupado=true;
  window.addEventListener("afterprint",fim);
  setTimeout(fim,180000);
  setTimeout(function(){window.print()},60);
}

/* ---------- formulário ---------- */
function abrir(titulo,campos,val,salvar,apagar){
  var f=$("frm"),h='<h2>'+esc(titulo)+'</h2>';
  campos.forEach(function(c){
    var v=val[c.k],id="f_"+c.k;
    if(c.t==="check") h+='<label class="fld c"><input type="checkbox" id="'+id+'"'+(v?' checked':'')+'>'+esc(c.l)+'</label>';
    else if(c.t==="select") h+='<label class="fld">'+esc(c.l)+'<select id="'+id+'">'+(typeof c.o==="function"?c.o(v):c.o).map(function(o){return '<option'+(o===v?' selected':'')+'>'+esc(o)+'</option>'}).join("")+'</select></label>';
    else if(c.t==="money") h+='<label class="fld">'+esc(c.l)+'<input type="text" inputmode="decimal" id="'+id+'" placeholder="0,00" value="'+esc(fmtIn(v))+'"></label>';
    else if(c.t==="n") h+='<label class="fld">'+esc(c.l)+'<input type="text" inputmode="decimal" id="'+id+'" value="'+esc(v==null?"":String(v).replace(".",","))+'"></label>';
    else h+='<label class="fld">'+esc(c.l)+'<input type="'+(c.t||"text")+'" id="'+id+'" value="'+esc(v==null?"":v)+'"></label>';
  });
  h+='<div class="actions"><span>'+(apagar?'<button type="button" class="btn danger" id="f_del">Apagar</button>':'')+'</span><span style="display:flex;gap:8px"><button type="button" class="btn" id="f_can">Cancelar</button><button type="submit" class="btn pri">Salvar</button></span></div>';
  f.innerHTML=h;
  $("f_can").onclick=function(){$("dlg").close()};
  if(apagar){var b=$("f_del"),armado=false;b.onclick=function(){if(!armado){armado=true;b.textContent="Confirmar: apagar";return}$("dlg").close();run(apagar())}}
  f.onsubmit=function(e){
    e.preventDefault();var o={};
    campos.forEach(function(c){var el=$("f_"+c.k);o[c.k]=c.t==="check"?el.checked:(c.t==="money"||c.t==="n")?num(el.value):el.value.trim()});
    if(!campos[0].livre&&campos[0].t!=="money"&&campos[0].t!=="n"&&!o[campos[0].k]){toast("Preencha o campo "+campos[0].l+".");return}
    $("dlg").close();run(salvar(o));
  };
  $("dlg").showModal();
}
function run(p,ok){Promise.resolve(p).then(function(){toast(ok||"Salvo")},function(e){toast(e&&e.msg?e.msg:"Não foi possível salvar. Tente de novo.")})}
function achar(a,id){return a.filter(function(x){return x.id===id})[0]}
function crud(col,titulo,campos,novo,id){
  var x=id?achar(S[{lancamentos:"lanc",dividas:"div",areceber:"rec",aportes:"apo",metas:"met"}[col]],id):null;
  abrir((x?"Editar ":"Novo: ")+titulo,campos,x||novo,function(o){
    if(o.cartao&&!o.teto)o.pago=true;
    if(x)return db.collection(col).doc(id).update(o);
    for(var k in novo)if(!(k in o))o[k]=novo[k];
    o.criado=Date.now();return db.collection(col).add(o);
  },x?function(){return db.collection(col).doc(id).delete()}:null);
}
var F={
  gasto:[{k:"nome",l:"Nome"},{k:"valor",l:"Valor",t:"money"},{k:"categoria",l:"Categoria",t:"select",o:CATS},{k:"venc",l:"Dia do vencimento (se for conta)",t:"n"},{k:"fixo",l:"Repete todo mês",t:"check"},{k:"pago",l:"Já está pago",t:"check"},{k:"cartao",l:"Paguei no cartão de crédito (sai na próxima fatura)",t:"check"},{k:"teto",l:"É um teto de gasto, não uma conta",t:"check"},{k:"quem",l:"Quem lançou",t:"select",o:pessoas}],
  rapido:[{k:"valor",l:"Valor",t:"money"},{k:"categoria",l:"Categoria",t:"select",o:CATS},{k:"nome",l:"Descrição (opcional)"},{k:"cartao",l:"Paguei no cartão de crédito",t:"check"},{k:"quem",l:"Quem gastou",t:"select",o:pessoas}],
  entrada:[{k:"nome",l:"Nome"},{k:"valor",l:"Valor (no salário, o do mês inteiro)",t:"money"},{k:"ferias",l:"Salário depois de férias: dias de descanso no mês anterior",t:"n"},{k:"venc",l:"Dia que cai na conta",t:"n"},{k:"fixo",l:"Repete todo mês",t:"check"}],
  div:[{k:"credor",l:"Para quem deve"},{k:"total",l:"Saldo total da dívida",t:"money"},{k:"parcela",l:"Parcela por mês",t:"money"},{k:"fim",l:"Mês previsto para quitar",t:"month"},{k:"serasa",l:"Está no Serasa",t:"check"},{k:"obs",l:"Observação"},{k:"quitada",l:"Já quitada",t:"check"}],
  rec:[{k:"nome",l:"De onde vem"},{k:"valor",l:"Valor pedido",t:"money"},{k:"estimado",l:"Estimativa líquida",t:"money"},{k:"status",l:"Situação"},{k:"recebido",l:"Já recebido",t:"check"}],
  apo:[{k:"nota",l:"Descrição"},{k:"valor",l:"Valor",t:"money"},{k:"data",l:"Data",t:"date"}],
  meta:[{k:"nome",l:"Meta"},{k:"valor",l:"Quanto custa",t:"money"},{k:"guardado",l:"Já guardado",t:"money"},{k:"obs",l:"Observação"}],
  cfg:[{k:"metaCasa",l:"Valor da casa",t:"money"},{k:"prazo",l:"Comprar até",t:"month"},{k:"entradaPct",l:"Entrada (%)",t:"n"},{k:"custosPct",l:"Escritura e ITBI (%)",t:"n"},{k:"jurosAno",l:"Juros do financiamento (% ao ano)",t:"n"},{k:"nome1",l:"Seu nome"},{k:"renda1",l:"Sua renda líquida",t:"money"},{k:"nome2",l:"Nome de quem divide as contas"},{k:"renda2",l:"Renda líquida dessa pessoa",t:"money"},{k:"fgts",l:"Saldo de FGTS (os dois juntos)",t:"money"},{k:"simRenda",l:"Renda a mais para simular",t:"money"}]
};
document.addEventListener("click",function(e){
  var b=e.target.closest("[data-act]");if(!b)return;
  var a=b.dataset.act,id=b.dataset.id;
  if(a==="mes-"||a==="mes+"){S.mes=addMes(S.mes,a==="mes+"?1:-1);render();return}
  if(a==="aba"){S.aba=b.dataset.aba;render();return}
  if(a==="ap-fechar"){fecharApres();return}
  if(a==="ap-pdf"){imprimirApres();return}
  if(!db)return;
  if(a==="apresentar"){abrirApres();return}
  if(a==="enviar"){window.Envio.escolher();return}
  if(a==="salvar-copia"){window.Ajustes.salvarCopia();return}
  if(a==="abrir-copia"){window.Ajustes.abrirCopia();return}
  if(a==="trancar"){location.reload();return}
  if(a==="trocar-senha"){window.Ajustes.trocarSenha();return}
  if(a==="apagar-tudo"){window.Ajustes.apagarTudo();return}
  if(a==="pagoext"){toast("O extrato mostra esse pagamento. Se estiver errado, mude a categoria dele na aba Banco.");return}
  if(a==="pago"){var x=achar(S.lanc,id);if(x)run(db.collection("lancamentos").doc(id).update({pago:!x.pago,pagoEm:x.pago?"":hojeISO(),cartao:false}));return}
  if(a==="saldo"){
    var mk=S.mes,tinha=S.saldos.hasOwnProperty(mk),sd=saldoDe(mk);
    abrir("Saldo no banco",[{k:"valor",l:"Quanto sobrou na conta no fim de "+soMes(addMes(mk,-1))+" (sem contar o que já está lançado em "+soMes(mk)+")",t:"money"}],{valor:tinha?S.saldos[mk]:(sd?sd.ini:0)},
      function(o){return db.doc("saldos/"+mk).set({inicial:o.valor,em:hojeISO()})},
      tinha?function(){return db.doc("saldos/"+mk).delete()}:null);return}
  if(a==="rapido"){
    abrir("Lançar gasto",F.rapido,{valor:0,categoria:"Mercado",nome:"",quem:quemPadrao()},function(o){
      if(!(o.valor>0))return Promise.reject({msg:"Informe o valor do gasto."});
      guardaQuem(o.quem);
      return db.collection("lancamentos").add({mes:hojeKey(),tipo:"gasto",nome:o.nome||o.categoria,valor:o.valor,categoria:o.categoria,quem:o.quem,real:true,cartao:!!o.cartao,pago:true,fixo:false,dia:now.getDate(),data:hojeISO(),criado:Date.now()});
    });return}
  if(a==="fechar"){
    var mm=doMes(S.mes),ops=[],ja=(S.fech[S.mes]||[]).reduce(function(t,x){return t+(+x.v||0)},0);
    if(achar(S.met,"reserva"))ops.push({l:"Reserva de emergência",meta:"reserva"});
    ops.push({l:"Entrada da casa",casa:1});
    S.met.forEach(function(x){if(x.id!=="reserva")ops.push({l:"Meta: "+x.nome,meta:x.id})});
    S.div.forEach(function(x){if(!x.quitada&&+x.total>0)ops.push({l:"Dívida: "+x.credor,div:x.id})});
    abrir("Fechar "+nomeMes(S.mes),[{k:"valor",l:"Quanto sobrou de verdade",t:"money"},{k:"dest",l:"Para onde vai",t:"select",o:ops.map(function(o){return o.l})}],{valor:Math.max(0,mm.sobra-ja),dest:ops[0].l},function(o){
      if(!(o.valor>0))return Promise.reject({msg:"Informe o valor que sobrou."});
      var op=ops.filter(function(q){return q.l===o.dest})[0],pr;
      if(op.casa)pr=db.collection("aportes").add({nota:"Sobra de "+nomeMes(S.mes),valor:o.valor,data:hojeISO(),criado:Date.now()});
      else if(op.meta){var mt=achar(S.met,op.meta);pr=db.collection("metas").doc(op.meta).update({guardado:(+mt.guardado||0)+o.valor})}
      else{var dv=achar(S.div,op.div),nt=Math.max(0,(+dv.total||0)-o.valor);pr=db.collection("dividas").doc(op.div).update({total:nt,quitada:nt<=0.005})}
      var snapD=Math.max(0,dividas().saldo-(op.div?o.valor:0)), snapG=casa().disp+(op.casa?o.valor:0);
      return pr.then(function(){return db.doc("fechamentos/"+S.mes).set({itens:(S.fech[S.mes]||[]).concat([{v:o.valor,d:o.dest}])})})
        .then(function(){return db.doc("historico/"+S.mes).set({d:snapD,g:snapG})});
    });return}
  if(a==="add-teto"){crud("lancamentos","teto",F.gasto,{mes:S.mes,tipo:"gasto",nome:"",valor:0,categoria:"Mercado",venc:0,fixo:true,pago:false,teto:true,quem:""});return}
  if(a==="add-gasto")crud("lancamentos","conta",F.gasto,{mes:S.mes,tipo:"gasto",nome:"",valor:0,categoria:"Outros",venc:0,fixo:false,pago:false,teto:false,quem:quemPadrao()});
  else if(a==="add-entrada")crud("lancamentos","entrada",F.entrada,{mes:S.mes,tipo:"entrada",nome:"",valor:0,venc:0,fixo:false});
  else if(a==="salario"){
    var atual=S.sal||{},nomes=S.lanc.filter(function(x){return x.tipo==="entrada"&&/^\s*sal[áa]rio(?!-)/i.test(String(x.nome||""))}).map(function(x){return x.nome}).filter(function(n,i,a){return a.indexOf(n)===i});
    abrir("Meu salário",[
      {k:"diaria",l:"Diária por dia útil (cai dia 30 e paga o mês seguinte)",t:"money"},
      {k:"fixo",l:"Fixo na conta, no 5º dia útil",t:"money"},
      {k:"fora",l:"Em dinheiro por fora, junto com o fixo",t:"money"},
      {k:"nome",l:"Nome da entrada de salário que este cálculo substitui"},
      {k:"extras",l:"Outros dias sem trabalho, como carnaval ou feriado da cidade (dd/mm, separados por vírgula)"},
      {k:"desde",l:"Calcular a partir de",t:"month"}],
      {diaria:atual.diaria||0,fixo:atual.fixo||0,fora:atual.fora||0,nome:atual.nome||nomes[0]||"Salário",extras:atual.extras||"",desde:atual.desde||addMes(hojeKey(),1)},
      function(o){o.mudou=atual.mudou||{};return db.doc("config/salario").set(o)},
      S.sal?function(){return db.doc("config/salario").delete()}:null);
  }
  else if(a==="ed-lanc"&&/^sal:/.test(id)){
    var p=id.split(":"),chave=p[1]+":"+p[2],item=entradasSalario(p[1]).filter(function(x){return x.id===id})[0];
    var grava=function(v){var novo=Object.assign({},S.sal,{mudou:Object.assign({},S.sal.mudou)});if(v==null)delete novo.mudou[chave];else novo.mudou[chave]=v;return db.doc("config/salario").set(novo)};
    if(item)abrir(item.nome+" em "+soMes(p[1]),[{k:"valor",l:"Valor que vem neste mês",t:"money"}],{valor:item.valor},function(o){return grava(o.valor)},(S.sal.mudou||{})[chave]!=null?function(){return grava(null)}:null);
  }
  else if(a==="ed-lanc"){var l=achar(S.lanc,id);if(l)crud("lancamentos",l.tipo==="entrada"?"entrada":"gasto",l.tipo==="entrada"?F.entrada:F.gasto,null,id)}
  else if(a==="add-div")crud("dividas","dívida",F.div,{credor:"",total:0,parcela:0,fim:"",serasa:false,obs:"",quitada:false});
  else if(a==="ed-div")crud("dividas","dívida",F.div,null,id);
  else if(a==="add-rec")crud("areceber","valor a receber",F.rec,{nome:"",valor:0,estimado:0,status:"",recebido:false});
  else if(a==="ed-rec")crud("areceber","valor a receber",F.rec,null,id);
  else if(a==="add-apo")crud("aportes","depósito",F.apo,{nota:"",valor:0,data:hojeISO()});
  else if(a==="ed-apo")crud("aportes","depósito",F.apo,null,id);
  else if(a==="add-meta")crud("metas","meta",F.meta,{nome:"",valor:0,guardado:0,obs:""});
  else if(a==="ed-meta")crud("metas","meta",F.meta,null,id);
  else if(a==="cfg")abrir("Nomes, rendas e meta",[Object.assign({livre:true},F.cfg[0])].concat(F.cfg.slice(1)),cfg(),function(o){return db.doc("config/geral").set(o)});
  else if(a==="copiar"){
    var de=b.dataset.de,ja={},t=Date.now();
    S.lanc.forEach(function(x){if(x.mes===S.mes)ja[chaveFixa(x)]=1});
    var fix=S.lanc.filter(function(x){return x.mes===de&&x.fixo&&!ja[chaveFixa(x)]});
    if(!fix.length){toast("As contas fixas já estão neste mês.");return}
    b.disabled=true;
    run(fix.reduce(function(p,x,i){return p.then(function(){return db.collection("lancamentos").add({mes:S.mes,tipo:x.tipo,nome:x.nome,valor:x.valor,categoria:x.categoria||"Outros",venc:+x.venc||0,teto:!!x.teto,fixo:true,pago:false,criado:t+i})})},Promise.resolve()));
  }
});
document.addEventListener("toggle",function(e){if(e.target&&e.target.id==="extdet")S.extOpen=e.target.open},true);
document.addEventListener("change",function(e){
  var s=e.target.closest&&e.target.closest("select[data-ext]");if(!s||!db)return;
  var it=(S.ext[S.mes]||[]).map(function(x){return Object.assign({},x)}),x=it[+s.dataset.ext];if(!x)return;
  var liga=s.value.indexOf("conta:")===0;
  if(liga){x.liga=s.value.slice(6);delete x.m}else{x.c=s.value;x.m=1;delete x.liga}
  var dados={itens:it};if(S.exSaldo[S.mes])dados.saldo=S.exSaldo[S.mes];
  var ops=[{op:"set",path:"extrato/"+S.mes,data:dados}],tem=window.Leitura.chaveNome(x.t);
  /* lembra a escolha para os próximos extratos */
  /* Pix e intermediários servem para compras diferentes: a escolha vale só para este lançamento */
  if(!liga&&tem.length>=4&&!/^PIX |IFOOD|MARKETPLACE|MERCADO ?PAGO|PAGUEVELOZ/.test(tem))ops.push({op:"set",path:"regras/"+tem.toLowerCase().replace(/[^a-z0-9]+/g,"-"),data:{tem:tem,categoria:x.c}});
  run(db.lote(ops));
});
function rota(){var t=(location.hash||"").slice(1);S.tab=["inicio","mes","dividas","casa","ajustes"].indexOf(t)>=0?t:"inicio";S.anim=true;render();window.scrollTo(0,0)}
window.addEventListener("hashchange",rota);

/* ---------- dados ---------- */
function iniciar(){
  db=window.BancoLocal;S.aberto=true;
  document.body.classList.remove("trancado");
  var falha=function(){toast("Não consegui ler os dados.")};
  var ouvir=function(col,key){db.collection(col).onSnapshot(function(s){
    S[key]=s.docs.map(function(x){var o=Object.assign({},x.data());o.id=x.id;return o});
    S.ready[key]=true;render()},falha)};
  db.doc("config/salario").onSnapshot(function(s){S.sal=s.exists?s.data():null;render()},falha);
  db.doc("config/geral").onSnapshot(function(s){S.cfg=s.exists?s.data():null;render()},falha);
  db.collection("extrato").onSnapshot(function(s){var o={},q={};s.docs.forEach(function(x){var d=x.data();o[x.id]=d.itens||[];if(d.saldo&&d.saldo.d&&isFinite(d.saldo.v))q[x.id]={d:String(d.saldo.d),v:+d.saldo.v}});S.ext=o;S.exSaldo=q;render()},falha);
  db.collection("historico").onSnapshot(function(s){var o={};s.docs.forEach(function(x){o[x.id]=x.data()});S.hist=o;render()},falha);
  db.collection("saldos").onSnapshot(function(s){var o={};s.docs.forEach(function(x){o[x.id]=+x.data().inicial||0});S.saldos=o;render()},falha);
  db.collection("fechamentos").onSnapshot(function(s){var o={};s.docs.forEach(function(x){o[x.id]=(x.data().itens||[])});S.fech=o;render()},falha);
  ouvir("lancamentos","lanc");ouvir("dividas","div");ouvir("areceber","rec");ouvir("aportes","apo");ouvir("metas","met");ouvir("regras","regras");ouvir("envios","env");
  rota();
}
window.App={S:S,$:$,esc:esc,brl:brl,num:num,fmtIn:fmtIn,toast:toast,abrir:abrir,run:run,achar:achar,render:render,
  CATS:CATS,pessoas:pessoas,quemPadrao:quemPadrao,guardaQuem:guardaQuem,hojeISO:hojeISO,dataBR:dataBR,nomeMes:nomeMes,iniciar:iniciar};
})();
