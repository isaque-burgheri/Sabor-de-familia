// Tela da cozinha (KDS): pedidos ativos por estação, item pronto no toque.
// Atualiza sozinha a cada 8 segundos; o relógio de espera anda a cada segundo
// sem redesenhar tudo (só troca o texto do tempo).
(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function avisar(t) { var a = $("#aviso"); a.textContent = t; a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 2800); }

  var token = localStorage.getItem("tm-token") || "";
  var pedidos = [], estacoes = [], filtro = localStorage.getItem("tm-cozinha-estacao") || "";
  var alertaMin = 15, atrasoMin = 30, conhecidos = null, timer = null, carregando = false;

  function api(caminho, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: "Bearer " + token, "Content-Type": "application/json" }, opcoes.headers || {});
    return fetch(caminho, opcoes).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { sair(); throw new Error("Entre de novo com a senha."); }
        if (!r.ok) throw new Error(j.erro || "Erro. Tente de novo.");
        return j;
      });
    });
  }

  // Login: mesma senha e mesmo token do painel.
  $("#form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = $("#btn-entrar"), erro = $("#erro-entrar");
    b.disabled = true; erro.hidden = true;
    fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ senha: $("#senha").value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.token) throw new Error(j.erro || "Não deu certo.");
        token = j.token; localStorage.setItem("tm-token", token); $("#senha").value = ""; comecar();
      })
      .catch(function (err) { erro.textContent = err.message || "Sem conexão. Tente de novo."; erro.hidden = false; })
      .finally(function () { b.disabled = false; });
  });
  function sair() {
    token = ""; localStorage.removeItem("tm-token"); clearTimeout(timer); timer = null; conhecidos = null;
    $("#app").hidden = true; $("#entrar").hidden = false;
  }
  $("#sair").addEventListener("click", sair);

  // Som de pedido novo (opcional, lembra a escolha neste aparelho).
  var somLigado = localStorage.getItem("tm-cozinha-som") !== "nao", audio = null;
  function prepararAudio() {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio && audio.state === "suspended") audio.resume();
  }
  document.addEventListener("click", prepararAudio);
  function tocar() {
    if (!somLigado || !audio) return;
    [0, .18].forEach(function (t, i) {
      var o = audio.createOscillator(), g = audio.createGain(), ini = audio.currentTime + t;
      o.frequency.value = [880, 1175][i]; o.type = "sine";
      g.gain.setValueAtTime(.0001, ini); g.gain.exponentialRampToValueAtTime(.3, ini + .02); g.gain.exponentialRampToValueAtTime(.0001, ini + .16);
      o.connect(g); g.connect(audio.destination); o.start(ini); o.stop(ini + .18);
    });
  }
  function desenharSom() { $("#som").textContent = somLigado ? "🔔 Som ligado" : "🔕 Som desligado"; }
  $("#som").addEventListener("click", function () {
    somLigado = !somLigado; localStorage.setItem("tm-cozinha-som", somLigado ? "sim" : "nao"); desenharSom(); if (somLigado) { prepararAudio(); tocar(); }
  });
  desenharSom();

  function esperaTxt(criado) {
    var s = Math.max(0, Math.floor((Date.now() - criado) / 1000));
    var m = Math.floor(s / 60);
    return m < 60 ? m + ":" + String(s % 60).padStart(2, "0") : Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0");
  }
  function canal(p) {
    if (p.mesa) return "🍽️ " + (/^\d+$/.test(p.mesa) ? "Mesa " + p.mesa : p.mesa);
    if (p.modo === "Entrega") return "🛵 Entrega";
    if (p.modo === "Retirada") return "🛍️ Retirada";
    return p.origem === "site" ? "🌐 Site" : "🏪 Balcão";
  }

  function carregar() {
    if (carregando || !token) return;
    carregando = true;
    api("/api/cozinha", { cache: "no-store" })
      .then(function (j) {
        var antes = conhecidos;
        pedidos = j.pedidos; estacoes = j.estacoes;
        alertaMin = j.alertaMin || 15; atrasoMin = j.atrasoMin || 30;
        conhecidos = {};
        pedidos.forEach(function (p) { conhecidos[p.id] = 1; });
        if (antes) {
          var novos = pedidos.filter(function (p) { return p.status !== "pronto" && !antes[p.id]; });
          if (novos.length) { tocar(); avisar(novos.length > 1 ? novos.length + " pedidos novos na cozinha" : "Pedido novo: #" + novos[0].codigo); }
        }
        var v = $("#vivo"); v.classList.remove("off");
        v.textContent = "ao vivo · " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/Sao_Paulo" });
        desenhar();
      })
      .catch(function () { var v = $("#vivo"); if (token) { v.classList.add("off"); v.textContent = "sem conexão — tentando de novo"; } })
      .finally(function () { carregando = false; });
  }
  function ciclo() {
    clearTimeout(timer);
    if (document.visibilityState === "visible") carregar();
    timer = setTimeout(ciclo, 8000);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && token) carregar(); });
  // Relógio de espera andando sem redesenhar os cartões.
  setInterval(function () {
    document.querySelectorAll("[data-espera]").forEach(function (n) { n.textContent = esperaTxt(Number(n.dataset.espera)); });
  }, 1000);

  function desenharFiltros() {
    var box = $("#filtros"); box.textContent = "";
    var ativos = pedidos.filter(function (p) { return p.status !== "pronto"; });
    function botao(valor, rotulo, n) {
      var b = el("button", filtro === valor ? "ativa" : "", rotulo); b.type = "button";
      if (n) b.appendChild(el("span", "n", String(n)));
      b.addEventListener("click", function () { filtro = valor; localStorage.setItem("tm-cozinha-estacao", valor); desenhar(); });
      box.appendChild(b);
    }
    botao("", "Todas as estações", ativos.length);
    estacoes.forEach(function (est) {
      var n = ativos.filter(function (p) { return p.itens.some(function (i) { return i.estacao === est && !i.pronto; }); }).length;
      botao(est, est, n);
    });
    if (filtro && estacoes.indexOf(filtro) < 0) filtro = "";
  }

  function desenhar() {
    desenharFiltros();
    var ativos = pedidos.filter(function (p) { return p.status !== "pronto"; });
    var prontos = pedidos.filter(function (p) { return p.status === "pronto"; });
    if (filtro) {
      ativos = ativos.filter(function (p) { return p.itens.some(function (i) { return i.estacao === filtro; }); });
      prontos = prontos.filter(function (p) { return p.itens.some(function (i) { return i.estacao === filtro; }); });
    }
    // Quem espera há mais tempo primeiro.
    ativos.sort(function (a, b) { return a.criado - b.criado; });
    var grade = $("#grade"); grade.textContent = "";
    if (!ativos.length) {
      var v = el("div", "vazio");
      v.appendChild(el("b", "", filtro ? "Nada nesta estação" : "Cozinha livre 🎉"));
      v.appendChild(document.createTextNode(filtro ? "Quando entrar item de " + filtro + ", aparece aqui." : "Quando entrar pedido, ele aparece aqui sozinho."));
      grade.appendChild(v);
    }
    ativos.forEach(function (p) { grade.appendChild(cartao(p)); });
    $("#prontos-box").hidden = !prontos.length;
    var gp = $("#grade-prontos"); gp.textContent = "";
    prontos.sort(function (a, b) { return b.atualizado - a.atualizado; });
    prontos.forEach(function (p) { gp.appendChild(cartao(p)); });
    document.title = (ativos.length ? "(" + ativos.length + ") " : "") + "Cozinha · " + LOJA.nomeCurto;
  }

  function cartao(p) {
    var min = Math.floor((Date.now() - p.criado) / 60000);
    var c = el("article", "ped" + (p.status === "pronto" ? " pronto" : min >= atrasoMin ? " atrasado" : min >= alertaMin ? " alerta" : ""));
    var cab = el("div", "cab");
    cab.appendChild(el("span", "cod", "#" + p.codigo));
    cab.appendChild(el("span", "canal", canal(p)));
    var esp = el("span", "espera", p.status === "pronto" ? "✓ pronto" : esperaTxt(p.criado));
    if (p.status !== "pronto") esp.dataset.espera = p.criado;
    cab.appendChild(esp);
    c.appendChild(cab);
    if (p.cliente) c.appendChild(el("div", "quem", p.cliente));
    if (p.obs) c.appendChild(el("div", "obs-geral", "OBS: " + p.obs));
    var ul = el("ul");
    var itens = filtro ? p.itens.filter(function (i) { return i.estacao === filtro; }) : p.itens;
    itens.forEach(function (i) {
      var li = el("li", i.pronto ? "feito" : "");
      var txt = el("div", "txt");
      txt.appendChild(el("span", "est", i.estacao));
      txt.appendChild(el("div", "nome", i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : "")));
      if (i.pessoa) txt.appendChild(el("span", "pessoa", i.pessoa));
      if (i.obs) txt.appendChild(el("span", "obs", "» " + i.obs));
      li.appendChild(txt);
      var b = el("button", "", i.pronto ? "✓ Pronto" : "Pronto");
      b.type = "button";
      b.setAttribute("aria-label", (i.pronto ? "Desfazer pronto de " : "Marcar pronto ") + i.nome + " do pedido " + p.codigo);
      b.addEventListener("click", function () { marcar(p, { indice: i.indice, pronto: !i.pronto }, b); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    c.appendChild(ul);
    var feitos = p.itens.filter(function (i) { return i.pronto; }).length;
    var rod = el("div", "rodape");
    rod.appendChild(el("span", "progresso", feitos + " de " + p.itens.length + (p.itens.length > 1 ? " itens prontos" : " item pronto")));
    if (filtro && p.status !== "pronto") {
      var daEstacao = p.itens.filter(function (i) { return i.estacao === filtro; });
      var todos = daEstacao.every(function (i) { return i.pronto; });
      var be = el("button", "btn" + (todos ? "" : " forte"), todos ? "Desfazer estação" : "✓ Estação pronta");
      be.type = "button";
      be.addEventListener("click", function () { marcar(p, { estacao: filtro, pronto: !todos }, be); });
      rod.appendChild(be);
    }
    if (!filtro && p.status !== "pronto") {
      var bt = el("button", "btn forte", "✓ Tudo pronto");
      bt.type = "button";
      bt.addEventListener("click", function () { marcar(p, { indices: p.itens.map(function (i) { return i.indice; }), pronto: true }, bt); });
      rod.appendChild(bt);
    }
    c.appendChild(rod);
    return c;
  }

  function marcar(p, dados, botao) {
    if (botao) botao.disabled = true;
    api("/api/cozinha", { method: "POST", body: JSON.stringify(Object.assign({ pedidoId: p.id }, dados)) })
      .then(function (j) {
        p.itens = j.itens; p.status = j.status; p.atualizado = Date.now();
        if (j.tudoPronto) avisar("Pedido #" + p.codigo + " pronto! 🎉");
        desenhar();
      })
      .catch(function (err) { avisar(err.message || "Não deu certo. Tente de novo."); carregar(); })
      .finally(function () { if (botao) botao.disabled = false; });
  }

  function comecar() {
    $("#entrar").hidden = true; $("#app").hidden = false;
    conhecidos = null; ciclo();
  }
  if (token) comecar(); else $("#entrar").hidden = false;
})();
