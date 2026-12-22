// Caixa (fechamento do dia) e relatório do período.
(function () {
  var P = window.Painel, el = P.el, reais = P.reais;
  function $(s) { return document.querySelector(s); }
  var FUSO = 3 * 3600e3, DIA = 864e5;
  var DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  var ORIGEM = { site: "Site / WhatsApp", mesa: "Salão (garçom)", manual: "Balcão / telefone" };

  function hojeSP() { return new Date(Date.now() - FUSO).toISOString().slice(0, 10); }
  function inicioDia(iso) { var p = iso.split("-").map(Number); return Date.UTC(p[0], p[1] - 1, p[2]) + FUSO; }
  function local(ms) { return new Date(ms - FUSO); } // getUTC* = hora de São Paulo
  function dataTxt(ms) { return local(ms).toISOString().slice(0, 10).split("-").reverse().join("/"); }
  function kmTxt(v) { return String(v).replace(".", ",") + " km"; }

  $("#dia").value = hojeSP(); $("#dia").max = hojeSP();
  function periodo() {
    var t = (document.querySelector("input[name=periodo]:checked") || {}).value || "dia";
    $("#dia").hidden = t !== "dia";
    if (t === "dia") { var d = inicioDia($("#dia").value || hojeSP()); return { de: d, ate: d + DIA, nome: "Caixa de " + dataTxt(d), umDia: true }; }
    var fim = inicioDia(hojeSP()) + DIA;
    if (t === "mes") { var h = hojeSP().split("-").map(Number), ini = Date.UTC(h[0], h[1] - 1, 1) + FUSO; return { de: ini, ate: fim, nome: "Este mês (desde " + dataTxt(ini) + ")" }; }
    var n = Number(t); return { de: fim - n * DIA, ate: fim, nome: "Últimos " + n + " dias" };
  }
  document.querySelectorAll("input[name=periodo]").forEach(function (r) { r.addEventListener("change", abrir); });
  $("#dia").addEventListener("change", abrir);

  var ultimo = null;
  function abrir() {
    var per = periodo(), box = $("#numeros");
    box.textContent = ""; box.appendChild(el("p", "dica", "Carregando…"));
    P.api("/api/relatorio?de=" + per.de + "&ate=" + per.ate, { cache: "no-store" })
      .then(function (j) { ultimo = { per: per, pedidos: j.pedidos }; desenhar(per, j.pedidos); })
      .catch(function (e) { box.textContent = ""; box.appendChild(el("p", "dica", "Não carregou: " + e.message)); });
  }

  function cartao(titulo, valor, sub) {
    var c = el("div", "kpi"); c.appendChild(el("small", "", titulo)); c.appendChild(el("b", "", valor));
    if (sub) c.appendChild(el("span", "", sub));
    return c;
  }
  function tabela(titulo, linhas, max) {
    var s = el("section", "bloco"); s.appendChild(el("h3", "", titulo));
    if (!linhas.length) { s.appendChild(el("p", "dica", "Sem dados no período.")); return s; }
    var topo = max || Math.max.apply(null, linhas.map(function (l) { return l.barra || 0; })) || 1;
    linhas.forEach(function (l) {
      var d = el("div", "barra-linha");
      d.appendChild(el("span", "rot", l.rot));
      var b = el("span", "barra"); var f = el("i"); f.style.width = Math.max(2, (l.barra || 0) / topo * 100) + "%"; b.appendChild(f); d.appendChild(b);
      d.appendChild(el("span", "val", l.val));
      s.appendChild(d);
    });
    return s;
  }
  function somaPor(lista, chave, valor) {
    var m = {};
    lista.forEach(function (p) { var k = chave(p); if (k == null) return; if (!m[k]) m[k] = { n: 0, v: 0 }; m[k].n++; m[k].v += valor ? valor(p) : 0; });
    return m;
  }

  function desenhar(per, todos) {
    var box = $("#numeros"); box.textContent = "";
    var vendas = todos.filter(function (p) { return p.status === "finalizado"; });
    var abertos = todos.filter(function (p) { return ["novo", "preparo", "pronto"].indexOf(p.status) > -1; });
    var cancel = todos.filter(function (p) { return p.status === "cancelado"; });
    var fat = 0, taxas = 0, nItens = 0;
    vendas.forEach(function (p) { fat += p.total; taxas += p.taxa || 0; p.itens.forEach(function (i) { nItens += i.q; }); });
    var clientes = {}; vendas.forEach(function (p) { if (p.fone && p.fone.length >= 10) clientes[p.fone] = 1; });

    box.appendChild(el("p", "dica", per.nome + ". Conta só pedidos finalizados." + (abertos.length ? " Atenção: " + abertos.length + " pedido(s) ainda em andamento no quadro." : "") + (cancel.length ? " " + cancel.length + " cancelado(s) fora da conta." : "")));
    var k = el("div", "kpis");
    k.appendChild(cartao("Faturamento", reais(fat), taxas ? "inclui " + reais(taxas) + " de entregas" : ""));
    k.appendChild(cartao("Pedidos", String(vendas.length), nItens + " itens"));
    k.appendChild(cartao("Valor médio por pedido", vendas.length ? reais(fat / vendas.length) : "—"));
    k.appendChild(cartao("Clientes diferentes", String(Object.keys(clientes).length), "pelo telefone"));
    box.appendChild(k);

    // Caixa: por forma de pagamento e acerto do motoboy.
    var grade = el("div", "blocos");
    var pag = somaPor(vendas, function (p) { return p.pagamento || (p.origem === "mesa" ? "Conta da mesa (salão)" : "Não informado"); }, function (p) { return p.total; });
    grade.appendChild(tabela("Por forma de pagamento", Object.keys(pag).sort(function (a, b) { return pag[b].v - pag[a].v; }).map(function (k) {
      return { rot: k, barra: pag[k].v, val: reais(pag[k].v) + " · " + pag[k].n };
    })));
    var ent = vendas.filter(function (p) { return p.modo === "Entrega"; });
    var s = el("section", "bloco"); s.appendChild(el("h3", "", "Acerto do motoboy"));
    if (!ent.length) s.appendChild(el("p", "dica", "Nenhuma entrega no período."));
    else {
      var dinheiro = 0, semTaxa = 0, kmTot = 0;
      ent.forEach(function (p) { if (p.pagamento === "Dinheiro") dinheiro += p.total; if (p.taxa == null) semTaxa++; kmTot += p.km || 0; });
      [["Entregas", ent.length + (kmTot ? " · " + kmTxt(Math.round(kmTot * 10) / 10) : "")], ["Ganhos do motoboy (taxas)", reais(taxas)], ["Dinheiro que ele recebeu dos clientes", reais(dinheiro)]].forEach(function (x) {
        var l = el("div", "par"); l.appendChild(el("span", "", x[0])); l.appendChild(el("b", "", x[1])); s.appendChild(l);
      });
      var dif = dinheiro - taxas, f = el("div", "par destaque");
      f.appendChild(el("span", "", dif >= 0 ? "Motoboy entrega no caixa" : "Caixa paga ao motoboy"));
      f.appendChild(el("b", "", reais(Math.abs(dif))));
      s.appendChild(f);
      if (semTaxa) s.appendChild(el("p", "dica", semTaxa + " entrega(s) sem taxa registrada: acerte à parte."));
    }
    grade.appendChild(s);
    var org = somaPor(vendas, function (p) { return ORIGEM[p.origem] || p.origem; }, function (p) { return p.total; });
    grade.appendChild(tabela("De onde vieram", Object.keys(org).map(function (k) { return { rot: k, barra: org[k].v, val: reais(org[k].v) + " · " + org[k].n }; })));
    box.appendChild(grade);

    // Relatório.
    var itens = {};
    vendas.forEach(function (p) { p.itens.forEach(function (i) {
      var k = i.nome + (i.opcao ? " (" + i.opcao + ")" : "");
      if (!itens[k]) itens[k] = { q: 0, v: 0 }; itens[k].q += i.q; itens[k].v += i.preco == null ? 0 : i.q * i.preco;
    }); });
    var g2 = el("div", "blocos");
    g2.appendChild(tabela("Mais vendidos", Object.keys(itens).sort(function (a, b) { return itens[b].q - itens[a].q; }).slice(0, 12).map(function (k) {
      return { rot: k, barra: itens[k].q, val: itens[k].q + " · " + reais(itens[k].v) };
    })));
    var horas = somaPor(vendas, function (p) { return local(p.criado).getUTCHours(); }, function (p) { return p.total; });
    var hs = Object.keys(horas).map(Number).sort(function (a, b) { return a - b; });
    g2.appendChild(tabela("Horários de pico (pedidos por hora)", hs.map(function (h) { return { rot: String(h).padStart(2, "0") + "h", barra: horas[h].n, val: horas[h].n + " · " + reais(horas[h].v) }; })));
    if (!per.umDia) {
      var dias = somaPor(vendas, function (p) { return local(p.criado).getUTCDay(); }, function (p) { return p.total; });
      g2.appendChild(tabela("Dias da semana", [2, 3, 4, 5, 6, 0, 1].filter(function (d) { return dias[d]; }).map(function (d) { return { rot: DIAS[d], barra: dias[d].v, val: reais(dias[d].v) + " · " + dias[d].n }; })));
    }
    var bairros = somaPor(ent, function (p) { return p.bairro || "Sem bairro no mapa"; }, function (p) { return p.total; });
    g2.appendChild(tabela("Bairros que mais pedem (entregas)", Object.keys(bairros).sort(function (a, b) { return bairros[b].n - bairros[a].n; }).slice(0, 10).map(function (k) {
      return { rot: k, barra: bairros[k].n, val: bairros[k].n + " · " + reais(bairros[k].v) };
    })));
    box.appendChild(g2);
  }

  // Impressão do fechamento (mesma impressora da comanda).
  $("#imprimir-caixa").addEventListener("click", function () {
    if (!ultimo) return;
    var imp = $("#impressao"), cfg = {};
    try { cfg = JSON.parse(localStorage.getItem("tm-imp")) || {}; } catch (e) {}
    imp.textContent = ""; imp.dataset.papel = cfg.papel || "80";
    var d = el("section", "comanda");
    function par(a, b, cls) { var x = el("div", "c-par" + (cls ? " " + cls : "")); x.appendChild(el("span", "", a)); x.appendChild(el("span", "", b)); d.appendChild(x); }
    d.appendChild(el("div", "c-loja", LOJA.nome));
    d.appendChild(el("div", "c-grande", "Fechamento"));
    d.appendChild(el("div", "c-peq", ultimo.per.nome));
    d.appendChild(el("div", "c-sep"));
    var v = ultimo.pedidos.filter(function (p) { return p.status === "finalizado"; }), fat = 0, taxas = 0, din = 0;
    var pag = {};
    v.forEach(function (p) { fat += p.total; taxas += p.taxa || 0; var k = p.pagamento || (p.origem === "mesa" ? "Mesa" : "Outro"); pag[k] = (pag[k] || 0) + p.total; if (p.modo === "Entrega" && p.pagamento === "Dinheiro") din += p.total; });
    par("Pedidos", String(v.length));
    Object.keys(pag).forEach(function (k) { par(k, reais(pag[k])); });
    d.appendChild(el("div", "c-sep"));
    par("TOTAL", reais(fat), "c-total");
    d.appendChild(el("div", "c-sep"));
    par("Taxas do motoboy", reais(taxas));
    par("Dinheiro com o motoboy", reais(din));
    par(din - taxas >= 0 ? "Motoboy entrega" : "Caixa paga ao motoboy", reais(Math.abs(din - taxas)), "c-cod");
    d.appendChild(el("div", "c-peq", "Impresso em " + new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })));
    imp.appendChild(d);
    setTimeout(function () { window.print(); }, 60);
  });

  window.Numeros = { abrir: abrir };
})();
