// Quadro de pedidos (kanban): Novos → Na chapa → Pronto / saiu → Finalizados.
(function () {
  var P = window.Painel;
  function $(s) { return document.querySelector(s); }
  var el = P.el, reais = P.reais;

  var COLUNAS = [
    { id: "novo", nome: "Novos", sub: "Chegaram pelo site ou foram anotados" },
    { id: "preparo", nome: "Na chapa", sub: "Em preparo" },
    { id: "pronto", nome: "Pronto / saiu", sub: "Esperando retirada ou a caminho" },
    { id: "finalizado", nome: "Finalizados", sub: "Entregues hoje" }
  ];
  var SEGUINTE = { novo: ["preparo", "Começar preparo →"], preparo: ["pronto", "Pronto →"], pronto: ["finalizado", "Finalizar ✓"] };
  var ANTERIOR = { preparo: "novo", pronto: "preparo", finalizado: "pronto", cancelado: "novo" };

  var pedidos = [], conhecidos = null, timer = null, relogio = 0, carregando = false, rotaAtual = null;

  // Som de aviso para pedido novo do site.
  var somLigado = localStorage.getItem("tm-som") !== "nao", audio = null;
  function prepararAudio() {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio && audio.state === "suspended") audio.resume();
  }
  document.addEventListener("click", prepararAudio);
  function tocar() {
    if (!somLigado || !audio) return;
    [0, .18, .36].forEach(function (t, i) {
      var o = audio.createOscillator(), g = audio.createGain(), ini = audio.currentTime + t;
      o.frequency.value = [880, 1175, 1568][i]; o.type = "sine";
      g.gain.setValueAtTime(.0001, ini); g.gain.exponentialRampToValueAtTime(.35, ini + .02); g.gain.exponentialRampToValueAtTime(.0001, ini + .16);
      o.connect(g); g.connect(audio.destination); o.start(ini); o.stop(ini + .18);
    });
  }
  function desenharSom() { $("#som").textContent = somLigado ? "🔔 Som ligado" : "🔕 Som desligado"; }
  $("#som").addEventListener("click", function () { somLigado = !somLigado; localStorage.setItem("tm-som", somLigado ? "sim" : "nao"); desenharSom(); if (somLigado) tocar(); });
  desenharSom();

  function minutos(ms) { return Math.max(0, Math.round((Date.now() - ms) / 60000)); }
  function hora(ms) { return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }); }
  function tempo(p) {
    if (p.status === "finalizado" || p.status === "cancelado") return hora(p.atualizado);
    var m = minutos(p.criado);
    return (m < 1 ? "agora" : m < 60 ? "há " + m + " min" : "há " + Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0")) + " · " + hora(p.criado);
  }
  function kmTxt(v) { return String(v).replace(".", ",") + " km"; }
  function totalTexto(p) { return reais(p.total) + (p.consultar ? " + a consultar" : ""); }

  function carregar() {
    if (carregando) return;
    carregando = true;
    P.api("/api/pedidos", { cache: "no-store" })
      .then(function (j) {
        pedidos = j.pedidos; rotaAtual = j.rota || null;
        var antes = conhecidos;
        var novosDoSite = pedidos.filter(function (p) { return p.origem === "site" && p.status === "novo" && antes && !antes[p.id]; });
        conhecidos = {}; pedidos.forEach(function (p) { conhecidos[p.id] = p.status; });
        if (antes) imprimirSozinho(pedidos.filter(function (p) {
          return IMP.auto === "novo" ? p.status === "novo" && !antes[p.id] : IMP.auto === "preparo" && p.status === "preparo" && (!antes[p.id] || antes[p.id] === "novo");
        }));
        if (novosDoSite.length) {
          tocar();
          P.avisar(novosDoSite.length > 1 ? novosDoSite.length + " pedidos novos pelo site" : "Pedido novo pelo site: #" + novosDoSite[0].codigo);
        }
        $("#atualizado").textContent = "Atualizado às " + hora(Date.now());
        desenhar();
      })
      .catch(function () { $("#atualizado").textContent = "Sem conexão. Tentando de novo…"; })
      .finally(function () { carregando = false; });
  }

  function desenhar() {
    var quadro = $("#quadro"), rolagem = quadro.scrollLeft;
    quadro.textContent = "";
    COLUNAS.forEach(function (c) {
      var lista = pedidos.filter(function (p) { return p.status === c.id || (c.id === "finalizado" && p.status === "cancelado"); });
      if (c.id === "finalizado") lista.sort(function (a, b) { return b.atualizado - a.atualizado; });
      var col = el("section", "coluna"); col.dataset.status = c.id;
      var h = el("h3", "", c.nome), n = el("span", "n", String(lista.filter(function (p) { return p.status !== "cancelado"; }).length));
      h.appendChild(n); col.appendChild(h);
      col.appendChild(el("p", "sub", c.sub));
      if (c.id === "finalizado") {
        var soma = 0, conta = 0, entregas = 0;
        lista.forEach(function (p) { if (p.status === "finalizado") { soma += p.total; conta++; entregas += p.taxa || 0; } });
        if (conta) col.appendChild(el("p", "soma-dia", "Vendido hoje: " + reais(soma) + (entregas ? " (" + reais(entregas) + " de entregas)" : "")));
      }
      if (!lista.length) col.appendChild(el("p", "vazia", "Nenhum pedido."));
      lista.forEach(function (p) { col.appendChild(cartao(p)); });
      soltar(col);
      quadro.appendChild(col);
    });
    quadro.scrollLeft = rolagem;
    desenharRota();
    var novos = pedidos.filter(function (p) { return p.status === "novo"; }).length, b = $("#badge");
    b.hidden = !novos; b.textContent = novos;
    document.title = (novos ? "(" + novos + ") " : "") + "Painel · " + LOJA.nomeCurto;
  }

  // Rota sugerida das entregas que ainda não saíram: ordem do vizinho mais
  // próximo a partir da loja. Sugestão para decidir a saída; nada é
  // atribuído sozinho ao motoboy.
  function desenharRota() {
    var box = $("#rota-box");
    var entregas = pedidos.filter(function (p) { return p.modo === "Entrega" && ["novo", "preparo", "pronto"].indexOf(p.status) > -1 && !p.saiu; });
    if (!rotaAtual || entregas.length < 2) { box.hidden = true; box.textContent = ""; return; }
    var porId = {};
    pedidos.forEach(function (p) { porId[p.id] = p; });
    box.hidden = false; box.textContent = "";
    var d = el("div", "rota-sugerida");
    d.appendChild(el("h3", "", "🛵 Rota sugerida · " + entregas.length + " entregas" +
      (rotaAtual.bairros && rotaAtual.bairros.length ? " · " + rotaAtual.bairros.join(", ") : "")));
    d.appendChild(el("p", "", "Ordem sugerida saindo da loja, sempre para a entrega mais perto da anterior" +
      (rotaAtual.totalKm ? " · cerca de " + String(rotaAtual.totalKm).replace(".", ",") + " km e " + rotaAtual.totalMin + " min de caminho (estimativa, sem trânsito ao vivo)" : "") +
      ". Quem decide a saída é a loja."));
    var ol = el("ol");
    rotaAtual.paradas.forEach(function (parada) {
      var p = porId[parada.id]; if (!p) return;
      var etapa = p.status === "pronto" ? "pronto" : p.status === "preparo" ? "na chapa" : "na fila";
      ol.appendChild(el("li", "", "#" + p.codigo + " · " + (p.cliente || "Sem nome") + " · " + (p.bairro || p.endereco || "sem bairro") +
        " · " + etapa + (parada.kmTrecho != null ? " · trecho de " + String(parada.kmTrecho).replace(".", ",") + " km" : "") +
        (parada.comCoordenada ? "" : " · sem coordenada no mapa")));
    });
    d.appendChild(ol);
    if (rotaAtual.link) {
      var a = el("a", "btn escuro", "🗺️ Abrir rota no Google Maps");
      a.href = rotaAtual.link; a.target = "_blank"; a.rel = "noopener";
      d.appendChild(a);
    }
    box.appendChild(d);
  }

  function cartao(p) {
    var c = el("article", "cartao " + p.origem + (p.status === "cancelado" ? " cancelado" : ""));
    var m = minutos(p.criado);
    if ((p.status === "novo" || p.status === "preparo") && m >= 30) c.classList.add("atrasado");
    var faixa = el("div", "faixa");
    faixa.appendChild(el("span", "", p.status === "cancelado" ? "✕ Cancelado" : ORIGEM[p.origem] || ORIGEM.manual));
    if (p.mesa) faixa.appendChild(el("span", "num-mesa", nomeMesa(p.mesa)));
    c.appendChild(faixa);
    var topo = el("div", "topo");
    topo.appendChild(el("span", "cod", "#" + p.codigo)); topo.appendChild(el("span", "tempo", tempo(p)));
    c.appendChild(topo);
    if (p.cliente || !p.mesa) c.appendChild(el("div", "quem", p.cliente || "Sem nome"));
    if (p.vez > 1) c.appendChild(el("span", "volta", "⭐ Cliente de volta · " + p.vez + "º pedido"));
    else if (p.vez === 1 && p.origem !== "mesa") c.appendChild(el("span", "volta primeira", "Primeiro pedido"));
    if (!p.mesa || p.telefone) c.appendChild(contato(p.telefone));
    if (!p.mesa) c.appendChild(el("div", "modo", (p.modo || "—") + (p.modo === "Entrega" && p.endereco ? ": " + p.endereco : "")));
    c.appendChild(listaItens(p.itens));
    if (p.obs) c.appendChild(el("div", "extra", "Obs.: " + p.obs));
    if (p.pagamento) c.appendChild(el("div", "extra", "Pagamento: " + p.pagamento + (p.troco ? " (troco para " + p.troco + ")" : "")));
    if (p.modo === "Entrega" && (p.status === "pronto" || p.status === "finalizado")) {
      var saiu = p.saiu ? Number(p.saiu) : 0;
      c.appendChild(el("div", "rota" + (saiu ? " saiu" : ""), p.status === "finalizado" ? (saiu ? "🛵 Entregue · saiu às " + hora(saiu) : "") :
        saiu ? "🛵 Saiu para entrega às " + hora(saiu) : "⏳ Esperando o motoboy retirar"));
      if (!c.lastChild.textContent) c.removeChild(c.lastChild);
    }
    if (p.modo === "Entrega") {
      var tx = el("div", "taxa-linha");
      tx.appendChild(el("span", "", "🛵 Entrega" + (p.km != null ? " (" + kmTxt(p.km) + ")" : "")));
      tx.appendChild(el("span", "", p.taxa != null ? reais(p.taxa) : "a combinar"));
      c.appendChild(tx);
    }
    var tot = el("div", "tot");
    tot.appendChild(el("span", "", "Total"));
    tot.appendChild(el("span", "", totalTexto(p)));
    c.appendChild(tot);

    var acoes = el("div", "acoes");
    if (p.status !== "cancelado") {
      var imp = botao(impressos[p.id] ? "🖨️✓" : "🖨️", "imp" + (impressos[p.id] ? " feito" : ""), function () { imprimir([p]); },
        impressos[p.id] ? "Imprimir a comanda de novo" : "Imprimir comanda");
      imp.title = impressos[p.id] ? "Comanda já impressa. Imprimir de novo" : "Imprimir comanda";
      acoes.appendChild(imp);
    }
    if (ANTERIOR[p.status]) acoes.appendChild(botao(p.status === "cancelado" ? "Reabrir" : p.status === "finalizado" ? "← Reabrir" : "←", "", function () { mover(p, ANTERIOR[p.status]); }, "Voltar uma etapa"));
    if (p.status !== "finalizado" && p.status !== "cancelado") acoes.appendChild(botao("Editar", "", function () { abrir(p); }));
    if (p.chave && p.status !== "cancelado" && p.status !== "finalizado" && p.origem !== "mesa") acoes.appendChild(botao("🔗", "", function () { mandarLink(p); }, "Mandar ao cliente o link para acompanhar o pedido"));
    if (p.status === "finalizado" && AJ.avaliacao && p.telefone) acoes.appendChild(botao("⭐ Avaliação", "", function () { pedirAvaliacao(p); }, "Pedir avaliação no Google ao cliente"));
    if (p.status === "novo") acoes.appendChild(botao("Cancelar", "perigo", function () {
      if (confirm("Cancelar o pedido #" + p.codigo + (p.cliente ? " de " + p.cliente : "") + "?")) mover(p, "cancelado");
    }));
    if (SEGUINTE[p.status]) acoes.appendChild(botao(SEGUINTE[p.status][1], "forte", function () { mover(p, SEGUINTE[p.status][0]); }));
    c.appendChild(acoes);

    if (p.status !== "cancelado" && matchMedia("(pointer: fine)").matches) {
      c.draggable = true;
      c.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", String(p.id)); e.dataTransfer.effectAllowed = "move"; c.classList.add("arrastando"); });
      c.addEventListener("dragend", function () { c.classList.remove("arrastando"); });
    }
    return c;
  }
  var ORIGEM = { site: "🌐 Site", mesa: "🍽️ Salão", manual: "🏪 Balcão" };
  function nomeMesa(m) { return /^\d+$/.test(m) ? "Mesa " + m : m; }
  // Itens; quando vêm do garçom, separados por pessoa.
  function ordenar(itens) {
    if (!itens.some(function (i) { return i.pessoa; })) return { porPessoa: false, ordem: itens };
    var nomes = [], ordem = [];
    itens.forEach(function (i) { if (nomes.indexOf(i.pessoa) < 0) nomes.push(i.pessoa); });
    nomes.sort(function (a, b) { return (a === "Para a mesa") - (b === "Para a mesa"); });
    nomes.forEach(function (pe) { itens.forEach(function (i) { if (i.pessoa === pe) ordem.push(i); }); });
    return { porPessoa: true, ordem: ordem };
  }
  function listaItens(itens) {
    var ul = el("ul"), ultima = null, o = ordenar(itens), porPessoa = o.porPessoa;
    o.ordem.forEach(function (i) {
      if (porPessoa && i.pessoa !== ultima) { ultima = i.pessoa; ul.appendChild(el("li", "pessoa-cab", i.pessoa || "Sem pessoa")); }
      var li = el("li", "", i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : ""));
      if (i.obs) li.appendChild(el("small", "", i.obs));
      ul.appendChild(li);
    });
    return ul;
  }

  // Telefone: toque para ligar, ou abra a conversa no WhatsApp.
  function contato(tel) {
    var box = el("div", "contato"), d = String(tel || "").replace(/\D/g, "");
    if (!d) { box.appendChild(el("span", "sem-tel", "Sem telefone")); return box; }
    if (d.length === 10 || d.length === 11) d = "55" + d;
    var lig = el("a", "", "📞 " + tel); lig.href = "tel:+" + d;
    var zap = el("a", "zap", "WhatsApp"); zap.href = "https://wa.me/" + d; zap.target = "_blank"; zap.rel = "noopener";
    zap.setAttribute("aria-label", "Abrir conversa no WhatsApp com " + tel);
    box.appendChild(lig); box.appendChild(zap);
    return box;
  }
  // Ajustes da loja (Pix, avaliação, raio).
  var AJ = {};
  function carregarAjustes() { return fetch("/api/ajustes", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { AJ = j; return j; }).catch(function () { return AJ; }); }
  carregarAjustes();
  function zapDe(tel) { var d = String(tel || "").replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d; }
  function linkPedido(p) { return location.origin + "/pedido/#" + p.codigo + "." + p.chave; }
  function primeiroNome(p) { return String(p.cliente || "").split(" ")[0]; }
  function mandarLink(p) {
    var link = linkPedido(p);
    if (!p.telefone) { (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function () { P.avisar("Link copiado (pedido sem telefone)"); }, function () { prompt("Link do pedido:", link); }); return; }
    var t = "Olá" + (primeiroNome(p) ? ", " + primeiroNome(p) : "") + "! Recebemos seu pedido #" + p.codigo + " na " + LOJA.nome + ". Acompanhe por aqui: " + link;
    open("https://wa.me/" + zapDe(p.telefone) + "?text=" + encodeURIComponent(t), "_blank", "noopener");
  }
  function pedirAvaliacao(p) {
    var t = "Olá" + (primeiroNome(p) ? ", " + primeiroNome(p) : "") + "! Obrigado pelo pedido na " + LOJA.nome + ". Se gostou, deixa sua avaliação no Google? Ajuda muito a gente: " + AJ.avaliacao;
    open("https://wa.me/" + zapDe(p.telefone) + "?text=" + encodeURIComponent(t), "_blank", "noopener");
  }

  var fichaAj = $("#ficha-ajustes");
  function avisoPix() {
    var c = $("#aj-pix-chave").value.trim();
    $("#aj-pix-aviso").textContent = /exemplo|\.invalid$/i.test(c) ? "⚠️ Esta é uma chave de EXEMPLO, que não existe. Troque pela chave Pix verdadeira da loja; até lá o site avisa o cliente para não pagar por ela." : "O cliente vê o QR Code e o copia e cola com o valor do pedido. Confira a chave com cuidado.";
  }
  $("#aj-pix-chave").addEventListener("input", avisoPix);
  $("#zerar-txt").addEventListener("input", function () { $("#zerar-btn").disabled = this.value.trim().toUpperCase() !== "ZERAR"; });
  $("#zerar-btn").addEventListener("click", function () {
    var b = this; b.disabled = true; b.textContent = "Zerando…";
    P.api("/api/zerar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirma: "ZERAR" }) })
      .then(function (j) { fichaAj.close(); P.avisar(j.apagados + " pedido(s) apagados. Tudo zerado."); carregar(); })
      .catch(function (err) { alert("Não zerou: " + err.message); })
      .finally(function () { b.textContent = "🗑️ Zerar pedidos"; $("#zerar-txt").value = ""; });
  });
  $("#ajustes-btn").addEventListener("click", function () {
    carregarAjustes().then(function (a) {
      $("#aj-pix-chave").value = a.pix ? a.pix.chave : ""; $("#aj-pix-nome").value = a.pix ? a.pix.nome : ""; $("#aj-pix-cidade").value = a.pix ? a.pix.cidade : "";
      $("#aj-avaliacao").value = a.avaliacao || ""; $("#aj-raio").value = String(a.raioKm || "").replace(".", ",");
      var op = a.operacao || {};
      $("#aj-pausado").checked = !!op.pausado; $("#aj-pausa-msg").value = op.mensagemPausa || "";
      $("#aj-limite-ativos").value = op.limiteAtivos || 0; $("#aj-limite-janela").value = op.limiteJanela || 0;
      $("#aj-janela-min").value = op.janelaMin || 30;
      $("#aj-preparo-base").value = op.preparoBaseMin != null ? op.preparoBaseMin : 20;
      $("#aj-preparo-fila").value = op.preparoPorPedidoMin != null ? op.preparoPorPedidoMin : 3;
      $("#aj-preparo-teto").value = op.preparoTetoMin != null ? op.preparoTetoMin : 60;
      $("#aj-pico-valor").value = P.precoTexto(op.picoValor || 0); $("#aj-pico-pct").value = op.picoPercentual || 0;
      $("#aj-pico-inicio").value = op.picoInicio || ""; $("#aj-pico-fim").value = op.picoFim || "";
      $("#aj-cozinha-alerta").value = op.cozinhaAlertaMin || 15; $("#aj-cozinha-atraso").value = op.cozinhaAtrasoMin || 30;
      avisoPix(); $("#zerar-txt").value = ""; $("#zerar-btn").disabled = true; fichaAj.showModal();
    });
  });
  $("#form-ajustes").addEventListener("submit", function (e) {
    if (!e.submitter || e.submitter.value !== "salvar") return;
    function numAj(id) { return Number(String($(id).value).replace(",", ".")) || 0; }
    var corpo = { pix: { chave: $("#aj-pix-chave").value, nome: $("#aj-pix-nome").value, cidade: $("#aj-pix-cidade").value },
      avaliacao: $("#aj-avaliacao").value.trim(), raioKm: Number($("#aj-raio").value.replace(",", ".")),
      operacao: {
        pausado: $("#aj-pausado").checked, mensagemPausa: $("#aj-pausa-msg").value.trim(),
        limiteAtivos: numAj("#aj-limite-ativos"), limiteJanela: numAj("#aj-limite-janela"), janelaMin: numAj("#aj-janela-min"),
        preparoBaseMin: numAj("#aj-preparo-base"), preparoPorPedidoMin: numAj("#aj-preparo-fila"), preparoTetoMin: numAj("#aj-preparo-teto"),
        picoValor: numAj("#aj-pico-valor"), picoPercentual: numAj("#aj-pico-pct"),
        picoInicio: $("#aj-pico-inicio").value.trim(), picoFim: $("#aj-pico-fim").value.trim(),
        cozinhaAlertaMin: numAj("#aj-cozinha-alerta"), cozinhaAtrasoMin: numAj("#aj-cozinha-atraso")
      } };
    if (corpo.avaliacao && !/^https:\/\//.test(corpo.avaliacao)) { e.preventDefault(); alert("O link de avaliação precisa começar com https://"); return; }
    P.api("/api/ajustes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      .then(function (j) { AJ = j; P.avisar("Ajustes salvos"); desenhar(); })
      .catch(function (err) { alert("Não salvou: " + err.message); });
  });

  function botao(t, cls, fn, rotulo) {
    var b = el("button", "btn " + cls, t); b.type = "button";
    if (rotulo) b.setAttribute("aria-label", rotulo);
    b.addEventListener("click", fn);
    return b;
  }
  function soltar(col) {
    col.addEventListener("dragover", function (e) { e.preventDefault(); col.classList.add("alvo"); });
    col.addEventListener("dragleave", function (e) { if (!col.contains(e.relatedTarget)) col.classList.remove("alvo"); });
    col.addEventListener("drop", function (e) {
      e.preventDefault(); col.classList.remove("alvo");
      var id = Number(e.dataTransfer.getData("text/plain")), p = pedidos.filter(function (x) { return x.id === id; })[0];
      if (p && p.status !== col.dataset.status) mover(p, col.dataset.status);
    });
  }

  function mover(p, status) {
    var antes = p.status;
    p.status = status; p.atualizado = Date.now();
    if (conhecidos) conhecidos[p.id] = status;
    if (status === "preparo" && antes === "novo" && IMP.auto === "preparo") imprimirSozinho([p]);
    desenhar();
    P.api("/api/pedidos/" + p.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: status }) })
      .then(function (j) { Object.assign(p, j.pedido); desenhar(); if (j.erroFidelidade) alert(j.erroFidelidade); })
      .catch(function (err) { p.status = antes; desenhar(); alert("Não foi possível mudar o pedido: " + err.message); });
  }

  // Ficha para anotar ou editar um pedido.
  var ficha = $("#ficha-ped"), editando = null, linhas = [];
  function catalogo() {
    var d = P.cardapio(), lista = [];
    if (!d) return lista;
    d.categorias.forEach(function (c) {
      (c.itens || []).forEach(function (it) {
        if (it.ativo === false) return;
        var ops = it.opcoes || [];
        ops.forEach(function (o) {
          lista.push({ cat: c.nome, nome: it.nome, opcao: ops.length > 1 ? (o.nome || "") : "", preco: o.preco == null ? null : o.preco, estacao: it.estacao || "cozinha" });
        });
      });
    });
    return lista;
  }
  function valorDe(lista, l) {
    for (var i = 0; i < lista.length; i++) if (lista[i].nome === l.nome && lista[i].opcao === (l.opcao || "")) return String(i);
    return l.nome ? "outro" : "";
  }
  function radios(nome, valor) {
    document.querySelectorAll("input[name=" + nome + "]").forEach(function (r) { r.checked = r.value === valor; });
  }
  function radio(nome) { var r = document.querySelector("input[name=" + nome + "]:checked"); return r ? r.value : ""; }

  function abrir(p) {
    editando = p || null;
    $("#ped-titulo").textContent = p ? "Pedido #" + p.codigo : "Novo pedido";
    $("#p-cliente").value = p ? p.cliente || "" : "";
    $("#p-telefone").value = p ? p.telefone || "" : "";
    $("#p-mesa").value = p ? p.mesa || "" : "";
    $("#p-cliente").classList.remove("erro"); $("#p-telefone").classList.remove("erro");
    $("#p-volta").hidden = true; foneBuscado = p ? String(p.telefone || "").replace(/\D/g, "") : ""; bairroFicha = p ? p.bairro || "" : "";
    if (p && p.vez > 1) { $("#p-volta").hidden = false; $("#p-volta").textContent = "⭐ Cliente de volta · " + p.vez + "º pedido"; }
    $("#p-endereco").value = p ? p.endereco || "" : "";
    $("#p-troco").value = p ? p.troco || "" : "";
    $("#p-taxa").value = p && p.taxa != null ? P.precoTexto(p.taxa) : "";
    kmFicha = p && p.km != null ? p.km : null; taxaManual = !!(p && p.taxa != null);
    latFicha = p && p.lat != null ? p.lat : null; lonFicha = p && p.lon != null ? p.lon : null;
    $("#p-km").textContent = kmFicha != null ? "(" + kmTxt(kmFicha) + ")" : "(calcula sozinho pelo endereço; dá para mudar)";
    $("#p-obs").value = p ? p.obs || "" : "";
    radios("p-modo", p ? p.modo || "Comer no local" : "Comer no local");
    radios("p-pag", p ? p.pagamento || "Pix" : "Pix");
    linhas = p ? p.itens.map(function (i) { return { q: i.q, nome: i.nome, opcao: i.opcao || "", preco: i.preco, obs: i.obs || "", pessoa: i.pessoa || "", estacao: i.estacao || "cozinha" }; }) : [{ q: 1, nome: "", opcao: "", preco: null, obs: "", estacao: "cozinha" }];
    camposVisiveis(); desenharLinhas();
    ficha.returnValue = "";
    ficha.showModal();
  }
  function camposVisiveis() {
    $("#p-endereco-box").hidden = radio("p-modo") !== "Entrega";
    $("#p-mesa-box").hidden = radio("p-modo") !== "Comer no local";
    $("#p-nome-regra").textContent = radio("p-modo") === "Comer no local" && $("#p-mesa").value.trim() ? "(opcional com mesa)" : "*";
    $("#p-troco-box").hidden = radio("p-pag") !== "Dinheiro";
    $("#p-tel-regra").textContent = radio("p-modo") === "Comer no local" ? "(opcional para comer no local)" : "* obrigatório para " + radio("p-modo").toLowerCase();
  }
  document.querySelectorAll("input[name=p-modo], input[name=p-pag]").forEach(function (r) { r.addEventListener("change", camposVisiveis); });
  $("#p-mesa").addEventListener("input", camposVisiveis);
  document.querySelectorAll("input[name=p-modo]").forEach(function (r) { r.addEventListener("change", somar); });

  // Cliente que volta: pelo telefone, o painel acha os pedidos anteriores e preenche nome e endereço.
  var foneBuscado = "", bairroFicha = "";
  function buscarCliente() {
    var d = $("#p-telefone").value.replace(/\D/g, "");
    if (d.length < 10 || d === foneBuscado) return;
    foneBuscado = d;
    P.api("/api/clientes?fone=" + d, { cache: "no-store" }).then(function (j) {
      var box = $("#p-volta"), c = j.cliente;
      if (!c) { box.hidden = false; box.textContent = "Cliente novo: primeiro pedido com este telefone."; return; }
      box.hidden = false;
      box.textContent = "⭐ Cliente de volta: já pediu " + c.pedidos + (c.pedidos > 1 ? " vezes" : " vez") + ", " + P.reais(c.gasto) + " no total. Último pedido em " +
        new Date(c.ultimo).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) + ".";
      if (!$("#p-cliente").value.trim() && c.nome) $("#p-cliente").value = c.nome;
      if (!$("#p-endereco").value.trim() && c.endereco) { $("#p-endereco").value = c.endereco; calcularTaxa(false); }
      camposVisiveis();
    }).catch(function () {});
  }
  $("#p-telefone").addEventListener("change", buscarCliente);
  $("#p-telefone").addEventListener("input", function () { if ($("#p-telefone").value.replace(/\D/g, "").length >= 11) buscarCliente(); });

  // Taxa de entrega pela distância (mesma regra do site). O valor pode ser mudado à mão.
  var kmFicha = null, taxaManual = false, latFicha = null, lonFicha = null;
  function calcularTaxa(forcar) {
    var end = $("#p-endereco").value.trim();
    if (radio("p-modo") !== "Entrega" || end.length < 5 || (taxaManual && !forcar)) return;
    var b = $("#p-calcular"); b.disabled = true; $("#p-km").textContent = "(calculando…)";
    var cep = (/\b(\d{5})-?(\d{3})\b/.exec(end) || []).slice(1).join("");
    fetch("/api/frete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endereco: end, cep: cep }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.erro) { $("#p-km").textContent = "(" + j.erro + " Digite a taxa à mão.)"; return; }
        kmFicha = j.km; taxaManual = false; bairroFicha = j.bairro || "";
        latFicha = j.lat != null ? j.lat : null; lonFicha = j.lon != null ? j.lon : null;
        if (j.fora) alert("Atenção: esse endereço fica a " + kmTxt(j.km) + ", fora da área de entrega (até " + kmTxt(j.raioKm) + "). O site não aceitaria; aqui você decide.");
        $("#p-taxa").value = P.precoTexto(j.taxa);
        $("#p-km").textContent = "(" + kmTxt(j.km) + " · " + j.local + (j.precisao === "numero" ? "" : ", aproximado") + ")";
        somar();
      })
      .catch(function () { $("#p-km").textContent = "(sem conexão para calcular)"; })
      .finally(function () { b.disabled = false; });
  }
  $("#p-calcular").addEventListener("click", function () { calcularTaxa(true); });
  $("#p-endereco").addEventListener("change", function () { calcularTaxa(false); });
  $("#p-taxa").addEventListener("input", function () { taxaManual = true; somar(); });

  function desenharLinhas() {
    var box = $("#p-itens"), lista = catalogo();
    box.textContent = "";
    linhas.forEach(function (l, i) {
      var d = el("div", "item-ped");
      var sel = el("select"); sel.setAttribute("aria-label", "Item " + (i + 1));
      var vazio = el("option", "", "Escolha o item…"); vazio.value = ""; sel.appendChild(vazio);
      var grupos = {};
      lista.forEach(function (x, k) {
        if (!grupos[x.cat]) { grupos[x.cat] = el("optgroup"); grupos[x.cat].label = x.cat; sel.appendChild(grupos[x.cat]); }
        var o = el("option", "", x.nome + (x.opcao ? " · " + x.opcao : "") + " — " + (x.preco == null ? "consultar" : reais(x.preco)));
        o.value = String(k); grupos[x.cat].appendChild(o);
      });
      var outro = el("option", "", "Outro (digitar nome e preço)"); outro.value = "outro"; sel.appendChild(outro);
      sel.value = valorDe(lista, l);
      var q = el("input"); q.type = "number"; q.min = "1"; q.max = "99"; q.value = l.q; q.setAttribute("aria-label", "Quantidade do item " + (i + 1));
      var x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Tirar item " + (i + 1)); x.disabled = linhas.length < 2;

      var livre = el("div", "livre");
      var nome = el("input"); nome.type = "text"; nome.placeholder = "Nome do item (ex.: Taxa de entrega)"; nome.maxLength = 80; nome.value = l.nome;
      var preco = el("input"); preco.type = "text"; preco.setAttribute("inputmode", "decimal"); preco.placeholder = "R$ 0,00"; preco.value = P.precoTexto(l.preco);
      livre.appendChild(nome); livre.appendChild(preco);
      livre.hidden = sel.value !== "outro";

      var obs = el("input", "obs-item"); obs.type = "text"; obs.placeholder = "Obs. do item (ex.: sem cebola)"; obs.maxLength = 200; obs.value = l.obs;

      sel.addEventListener("change", function () {
        if (sel.value === "outro") { l.nome = ""; l.opcao = ""; l.preco = null; l.estacao = "cozinha"; nome.value = ""; preco.value = ""; livre.hidden = false; nome.focus(); }
        else if (sel.value === "") { l.nome = ""; livre.hidden = true; }
        else { var it = lista[Number(sel.value)]; l.nome = it.nome; l.opcao = it.opcao; l.preco = it.preco; l.estacao = it.estacao; livre.hidden = true; }
        somar();
      });
      q.addEventListener("input", function () { l.q = Math.max(1, Math.min(99, Math.round(Number(q.value) || 1))); somar(); });
      nome.addEventListener("input", function () { l.nome = nome.value.trim(); l.opcao = ""; });
      preco.addEventListener("input", function () { l.preco = P.lerPreco(preco.value); somar(); });
      obs.addEventListener("input", function () { l.obs = obs.value; });
      x.addEventListener("click", function () { linhas.splice(i, 1); desenharLinhas(); });

      d.appendChild(sel); d.appendChild(q); d.appendChild(x); d.appendChild(livre); d.appendChild(obs);
      box.appendChild(d);
    });
    somar();
  }
  function somar() {
    var t = 0, consultar = false;
    linhas.forEach(function (l) { if (!l.nome) return; if (l.preco == null) consultar = true; else t += l.q * l.preco; });
    var tx = radio("p-modo") === "Entrega" ? P.lerPreco($("#p-taxa").value) : null;
    if (tx != null) t += tx;
    $("#p-total").textContent = "Total: " + reais(t) + (consultar ? " + a consultar" : "") + (tx != null ? " (com entrega)" : "");
  }
  $("#p-mais").addEventListener("click", function () { linhas.push({ q: 1, nome: "", opcao: "", preco: null, obs: "" }); desenharLinhas(); var s = $("#p-itens").lastChild.querySelector("select"); if (s) s.focus(); });
  $("#novo-pedido").addEventListener("click", function () { abrir(null); });

  $("#form-ped").addEventListener("submit", function (e) {
    if (!e.submitter || e.submitter.value !== "salvar") return;
    var itens = linhas.filter(function (l) { return l.nome; });
    if (!itens.length) { e.preventDefault(); alert("Escolha pelo menos um item."); return; }
    var modo = radio("p-modo"), pag = radio("p-pag");
    var cli = $("#p-cliente"), tel = $("#p-telefone");
    var mesa = modo === "Comer no local" ? $("#p-mesa").value.trim() : "";
    var nomeOk = !!mesa || cli.value.trim().length >= 2, telOk = modo === "Comer no local" || tel.value.replace(/\D/g, "").length >= 10;
    cli.classList.toggle("erro", !nomeOk); tel.classList.toggle("erro", !telOk);
    if (!nomeOk || !telOk) {
      e.preventDefault();
      alert(!nomeOk ? "Informe o nome do cliente." : "Informe o telefone com DDD.");
      (!nomeOk ? cli : tel).focus();
      return;
    }
    var corpo = {
      cliente: cli.value, telefone: tel.value, mesa: mesa, modo: modo, endereco: modo === "Entrega" ? $("#p-endereco").value : "",
      pagamento: pag, troco: pag === "Dinheiro" ? $("#p-troco").value : "", obs: $("#p-obs").value, itens: itens,
      taxa: modo === "Entrega" ? P.lerPreco($("#p-taxa").value) : null, km: modo === "Entrega" ? kmFicha : null, bairro: modo === "Entrega" ? bairroFicha : "",
      lat: modo === "Entrega" ? latFicha : null, lon: modo === "Entrega" ? lonFicha : null
    };
    var botaoSalvar = $("#p-salvar");
    botaoSalvar.disabled = true;
    var req = editando
      ? P.api("/api/pedidos/" + editando.id, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      : P.api("/api/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    req.then(function (j) {
      var i = pedidos.map(function (x) { return x.id; }).indexOf(j.pedido.id);
      if (i > -1) pedidos[i] = j.pedido; else { pedidos.push(j.pedido); if (conhecidos) conhecidos[j.pedido.id] = j.pedido.status; if (IMP.auto === "novo") imprimirSozinho([j.pedido]); }
      desenhar(); P.avisar("Pedido #" + j.pedido.codigo + " salvo");
    }).catch(function (err) { alert("O pedido não foi salvo: " + err.message); abrirDeNovo(); })
      .finally(function () { botaoSalvar.disabled = false; });
  });
  function abrirDeNovo() { if (!ficha.open) ficha.showModal(); }

  // ---------- Comanda impressa ----------
  function lerJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  var IMP = Object.assign({ papel: "80", auto: "nunca", precos: true }, lerJSON("tm-imp") || {});
  var impressos = lerJSON("tm-impressos") || {};
  (function () { var limite = Date.now() - 2 * 864e5; Object.keys(impressos).forEach(function (k) { if (impressos[k] < limite) delete impressos[k]; }); })();
  var NOME_ORIGEM = { site: "Site / WhatsApp", mesa: "Salão (garçom)", manual: "Balcão / telefone" };
  function dataHora(ms) { return new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }); }
  function valorTroco(t) {
    var s = String(t || "").replace(/[^\d,.]/g, "");
    if (!s) return null;
    s = s.indexOf(",") > -1 ? s.replace(/\./g, "").replace(",", ".") : s;
    var n = Number(s); return isFinite(n) && n > 0 ? n : null;
  }
  function linhaDupla(a, b, cls) { var d = el("div", "c-par" + (cls ? " " + cls : "")); d.appendChild(el("span", "", a)); d.appendChild(el("span", "", b)); return d; }

  function comanda(p) {
    var d = el("section", "comanda");
    d.appendChild(el("div", "c-loja", LOJA.nome + " · Cozinha"));
    d.appendChild(el("div", "c-grande", p.mesa ? nomeMesa(p.mesa) : (p.modo || "Pedido")));
    d.appendChild(linhaDupla("#" + p.codigo, dataHora(p.criado), "c-cod"));
    d.appendChild(el("div", "c-peq", NOME_ORIGEM[p.origem] || NOME_ORIGEM.manual));
    if (p.cliente) d.appendChild(el("div", "c-cli", p.cliente));
    d.appendChild(el("div", "c-sep"));
    var o = ordenar(p.itens), ultima = null;
    o.ordem.forEach(function (i) {
      if (o.porPessoa && i.pessoa !== ultima) { ultima = i.pessoa; d.appendChild(el("div", "c-pessoa", "— " + (i.pessoa || "Sem pessoa") + " —")); }
      d.appendChild(el("div", "c-item", i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : "")));
      if (i.obs) d.appendChild(el("div", "c-obs-item", "» " + i.obs));
    });
    d.appendChild(el("div", "c-sep"));
    if (p.obs) d.appendChild(el("div", "c-obs", "OBS: " + p.obs));
    var n = 0; p.itens.forEach(function (i) { n += i.q; });
    d.appendChild(el("div", "c-peq", n + (n === 1 ? " item" : " itens") + " · impresso às " + hora(Date.now())));

    // Via com preços: vai junto na sacola (entrega e retirada).
    if (IMP.precos && (p.modo === "Entrega" || p.modo === "Retirada")) {
      d.appendChild(el("div", "c-corte", "- - - - - - ✂ - - - - - -"));
      d.appendChild(el("div", "c-loja", LOJA.nome + " · " + (p.modo === "Entrega" ? "Via da entrega" : "Via do cliente")));
      d.appendChild(linhaDupla("#" + p.codigo, dataHora(p.criado), "c-cod"));
      if (p.cliente) d.appendChild(el("div", "c-cli", p.cliente));
      if (p.telefone) d.appendChild(el("div", "", "Tel.: " + p.telefone));
      if (p.modo === "Entrega") d.appendChild(el("div", "c-end", p.endereco || "Endereço não informado"));
      d.appendChild(el("div", "c-sep"));
      p.itens.forEach(function (i) {
        d.appendChild(linhaDupla(i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : ""), i.preco == null ? "consultar" : reais(i.q * i.preco)));
      });
      if (p.modo === "Entrega") d.appendChild(linhaDupla("Entrega" + (p.km != null ? " (" + kmTxt(p.km) + ")" : ""), p.taxa != null ? reais(p.taxa) : "a combinar", "c-taxa"));
      d.appendChild(el("div", "c-sep"));
      d.appendChild(linhaDupla("TOTAL", totalTexto(p), "c-total"));
      if (p.pagamento) d.appendChild(el("div", "", "Pagamento: " + p.pagamento));
      if (p.pagamento === "Dinheiro" && p.troco) {
        var v = valorTroco(p.troco);
        d.appendChild(el("div", "", "Troco para " + p.troco + (v && v > p.total && !p.consultar ? " → levar " + reais(v - p.total) : "")));
      }
    }
    return d;
  }
  function imprimir(lista) {
    lista = lista.filter(function (p) { return p && p.itens && p.itens.length; });
    if (!lista.length) return;
    var box = $("#impressao");
    box.textContent = ""; box.dataset.papel = IMP.papel;
    lista.forEach(function (p) { box.appendChild(comanda(p)); if (p.id) impressos[p.id] = Date.now(); });
    localStorage.setItem("tm-impressos", JSON.stringify(impressos));
    desenhar();
    setTimeout(function () { window.print(); }, 60);
  }
  function imprimirSozinho(lista) { imprimir(lista.filter(function (p) { return !impressos[p.id]; })); }
  addEventListener("afterprint", function () { $("#impressao").textContent = ""; });

  var fichaImp = $("#ficha-imp");
  $("#impressao-cfg").addEventListener("click", function () {
    radios("imp-papel", IMP.papel); radios("imp-auto", IMP.auto); $("#imp-precos").checked = !!IMP.precos;
    fichaImp.showModal();
  });
  function lerImp() { return { papel: radio("imp-papel") || "80", auto: radio("imp-auto") || "nunca", precos: $("#imp-precos").checked }; }
  $("#imp-teste").addEventListener("click", function () {
    var guardado = IMP; IMP = lerImp();
    imprimir([{ codigo: "TESTE", origem: "site", modo: "Entrega", cliente: "Cliente de teste", telefone: "(11) 90000-0000", endereco: "Rua de Exemplo, 100 - Bairro",
      pagamento: "Dinheiro", troco: "R$ 100", obs: "Teste de impressão", criado: Date.now(), total: 41.9, consultar: false,
      itens: [{ q: 1, nome: "Marmitex de frango ao molho", opcao: "Médio", preco: 15, obs: "sem tomate" }, { q: 1, nome: "Refrigerante", opcao: "", preco: 7, obs: "" }] }]);
    IMP = guardado;
  });
  $("#form-imp").addEventListener("submit", function (e) {
    if (!e.submitter || e.submitter.value !== "salvar") return;
    IMP = lerImp(); localStorage.setItem("tm-imp", JSON.stringify(IMP));
    P.avisar(IMP.auto === "nunca" ? "Impressão: só pelo botão 🖨️" : IMP.auto === "novo" ? "Vai imprimir sozinho cada pedido novo" : "Vai imprimir sozinho ao começar o preparo");
  });

  // ---------- Link do motoboy ----------
  var fichaMoto = $("#ficha-moto");
  function gerarLink(trocar) {
    $("#moto-link").value = "Gerando…";
    return P.api("/api/motoboy/acesso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trocar: !!trocar }) })
      .then(function (j) {
        var link = location.origin + "/motoboy/#acesso=" + j.token;
        $("#moto-link").value = link;
        $("#moto-zap").href = "https://wa.me/?text=" + encodeURIComponent(LOJA.nome + ": este é o seu acesso à tela de entregas. Abra no celular e deixe aberta durante o turno:\n" + link);
        $("#moto-abrir").href = link;
      })
      .catch(function (err) { $("#moto-link").value = ""; alert("Não deu para gerar o link: " + err.message); });
  }
  $("#motoboy").addEventListener("click", function () { fichaMoto.showModal(); gerarLink(false); });
  $("#moto-copiar").addEventListener("click", function () {
    var i = $("#moto-link"); i.select();
    (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(function () { P.avisar("Link copiado"); }, function () { document.execCommand("copy"); P.avisar("Link copiado"); });
  });
  $("#moto-trocar").addEventListener("click", function () {
    if (confirm("Trocar o link? Quem estiver com o link antigo perde o acesso em até 2 minutos e vai precisar do novo.")) gerarLink(true).then(function () { P.avisar("Link novo gerado. Mande para o motoboy."); });
  });

  // Atualiza sozinho a cada 10 segundos enquanto a tela estiver aberta.
  function ciclo() {
    clearTimeout(timer);
    if (document.visibilityState === "visible") carregar();
    else if (++relogio % 6 === 0) carregar();
    timer = setTimeout(ciclo, 10000);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && timer) carregar(); });

  window.Pedidos = {
    iniciar: function () { conhecidos = null; ciclo(); },
    parar: function () { clearTimeout(timer); timer = null; pedidos = []; conhecidos = null; }
  };
})();
