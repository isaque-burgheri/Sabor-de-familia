// Tela do garçom: lança pedidos por mesa e por pessoa, acompanha a cozinha e divide a conta.
(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, "."); }
  function sem(t) { return String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function ler(k, padrao) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? padrao : v; } catch (e) { return padrao; } }
  function guardar() { localStorage.setItem("tm-garcom", JSON.stringify(est)); }
  function avisar(t, verde) {
    var a = $("#aviso"); a.textContent = t; a.className = "aviso" + (verde ? " verde" : ""); a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, verde ? 5000 : 2200);
  }
  var MESA = "Para a mesa";

  var token = localStorage.getItem("tm-token") || "";
  var cardapio = null, pedidos = [], prontosVistos = null, timer = null;
  // Rascunho por mesa: dá para alternar entre mesas sem perder nada.
  var est = ler("tm-garcom", { mesa: "", rasc: {} });
  if (!est.rasc) est.rasc = {};

  function rasc(m) {
    m = m == null ? est.mesa : m;
    if (!est.rasc[m]) est.rasc[m] = { pessoas: ["Pessoa 1"], atual: 0, linhas: [], obs: "" };
    return est.rasc[m];
  }

  function api(caminho, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: "Bearer " + token, "Content-Type": "application/json" }, opcoes.headers || {});
    return fetch(caminho, opcoes).then(function (r) {
      if (r.status === 401) { sair(); throw new Error("Entre de novo com a senha."); }
      return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.erro) || "Erro."); return j; });
    });
  }

  // Login (mesma senha do painel).
  $("#form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = $("#btn-entrar"), erro = $("#erro-entrar");
    b.disabled = true; erro.hidden = true;
    fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ senha: $("#senha").value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.token) throw new Error(j.erro || "Não deu certo."); token = j.token; localStorage.setItem("tm-token", token); $("#senha").value = ""; iniciar(); })
      .catch(function (err) { erro.textContent = err.message || "Sem conexão."; erro.hidden = false; })
      .finally(function () { b.disabled = false; });
  });
  function sair() { token = ""; localStorage.removeItem("tm-token"); clearTimeout(timer); $("#app").hidden = true; $("#entrar").hidden = false; }
  $("#sair").addEventListener("click", function () { if (confirm("Sair da tela do garçom?")) sair(); });

  function iniciar() {
    $("#entrar").hidden = true; $("#app").hidden = false;
    fetch("/api/cardapio", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw r; return r.json(); })
      .then(function (d) { if (!d || !d.categorias) throw d; return d; })
      .catch(function () { return fetch("/cardapio.json", { cache: "no-store" }).then(function (r) { return r.json(); }); })
      .then(function (d) {
        d.categorias.forEach(function (c) {
          c.itens = (c.itens || []).filter(function (it) { return it.ativo !== false; });
          c.itens.forEach(function (it) { it.opcoes = (it.opcoes || []).map(function (o) { return Array.isArray(o) ? { nome: o[0], preco: o[1] } : o; }); });
        });
        cardapio = d; desenharCats(); desenharLista(); desenharTopo();
        if (!est.mesa) abrirMesas();
      });
    ciclo();
  }

  // Telas.
  function tela(qual) {
    document.querySelectorAll(".abas button").forEach(function (b) { b.classList.toggle("ativa", b.dataset.tela === qual); });
    $("#tela-lancar").hidden = qual !== "lancar"; $("#topo-lancar").hidden = qual !== "lancar";
    $("#tela-mesas").hidden = qual !== "mesas";
    if (qual === "mesas") { desenharMesas(); carregar(); }
    scrollTo(0, 0); medirTopo();
  }
  document.querySelectorAll(".abas button").forEach(function (b) { b.addEventListener("click", function () { tela(b.dataset.tela); }); });
  function medirTopo() { document.documentElement.style.setProperty("--alto-topo", $("#topo").offsetHeight + "px"); }
  addEventListener("resize", medirTopo);

  // Topo: mesa e pessoas.
  function desenharTopo() {
    var r = rasc();
    $("#mesa-nome").textContent = est.mesa ? (/^\d+$/.test(est.mesa) ? "Mesa " + est.mesa : est.mesa) : "Mesa ?";
    var box = $("#pessoas"); box.textContent = "";
    function chip(nome, idx, qtd) {
      var b = el("button", "pessoa" + (r.atual === idx ? " ativa" : ""), nome); b.type = "button";
      if (qtd) b.appendChild(el("span", "n", "(" + qtd + ")"));
      b.addEventListener("click", function () {
        if (r.atual === idx && idx >= 0) {
          var novo = prompt("Nome desta pessoa (ex.: Ana, camisa azul):", r.pessoas[idx]);
          if (novo != null && novo.trim()) r.pessoas[idx] = novo.trim().slice(0, 24);
        }
        r.atual = idx; guardar(); desenharTopo(); desenharLista();
      });
      box.appendChild(b);
      return b;
    }
    r.pessoas.forEach(function (p, i) { chip(p, i, contar(r, i)); });
    var mais = el("button", "pessoa mais", "+ Pessoa"); mais.type = "button";
    mais.addEventListener("click", function () { r.pessoas.push("Pessoa " + (r.pessoas.length + 1)); r.atual = r.pessoas.length - 1; guardar(); desenharTopo(); desenharLista(); });
    box.appendChild(mais);
    chip("🍟 " + MESA, -1, contar(r, -1));
    var ativo = box.querySelector(".ativa");
    if (ativo) box.scrollLeft = Math.max(0, ativo.offsetLeft - box.offsetLeft - box.clientWidth / 2 + ativo.offsetWidth / 2);
    $("#para-quem").textContent = nomePessoa(r, r.atual);
    var n = 0, t = 0, consultar = false;
    r.linhas.forEach(function (l) { n += l.q; if (l.preco == null) consultar = true; else t += l.q * l.preco; });
    $("#resumo").textContent = n ? "· " + n + (n > 1 ? " itens · " : " item · ") + reais(t) + (consultar ? " +" : "") : "· vazio";
    medirTopo();
  }
  function contar(r, idx) { return r.linhas.reduce(function (s, l) { return s + (l.p === idx ? l.q : 0); }, 0); }

  // Cardápio.
  var busca = "";
  function desenharCats() {
    var box = $("#cats"); box.textContent = "";
    cardapio.categorias.forEach(function (c) {
      if (!c.itens.length) return;
      var b = el("button", "", c.nome); b.type = "button";
      b.addEventListener("click", function () {
        if (busca) { busca = ""; $("#busca").value = ""; desenharLista(); }
        var alvo = document.getElementById("cat-" + c.id);
        if (alvo) alvo.scrollIntoView({ behavior: "smooth" });
      });
      box.appendChild(b);
    });
  }
  $("#busca").addEventListener("input", function () { busca = sem(this.value.trim()); desenharLista(); });

  function desenharLista() {
    if (!cardapio) return;
    var box = $("#lista"), r = rasc(), achou = 0;
    box.textContent = "";
    cardapio.categorias.forEach(function (c) {
      var itens = c.itens.filter(function (it) { return !busca || sem(it.nome + " " + (it.desc || "")).indexOf(busca) > -1; });
      if (!itens.length) return;
      var t = el("h2", "cat-tit", c.nome); t.id = "cat-" + c.id; box.appendChild(t);
      itens.forEach(function (it) {
        achou++;
        var card = el("div", "item" + (it.esgotado ? " esgotado" : ""));
        card.appendChild(el("b", "", it.nome));
        if (it.desc) card.appendChild(el("p", "", it.desc));
        var ops = el("div", "ops");
        it.opcoes.forEach(function (o) {
          var rot = it.opcoes.length > 1 ? (o.nome || "Pedir") : "Adicionar";
          var b = el("button", "op"); b.type = "button"; b.disabled = !!it.esgotado;
          b.appendChild(el("span", "", it.esgotado ? "Esgotado" : "+ " + rot));
          b.appendChild(el("span", "p", o.preco == null ? "consultar" : reais(o.preco)));
          var opcao = it.opcoes.length > 1 ? (o.nome || "") : "";
          var q = r.linhas.reduce(function (s, l) { return s + (l.p === r.atual && l.nome === it.nome && l.opcao === opcao ? l.q : 0); }, 0);
          if (q) b.appendChild(el("span", "qt", "×" + q));
          b.setAttribute("aria-label", "Adicionar " + it.nome + (opcao ? " " + opcao : "") + " para " + nomePessoa(r, r.atual));
          b.addEventListener("click", function () { adicionar(it, opcao, o.preco); });
          ops.appendChild(b);
        });
        card.appendChild(ops);
        box.appendChild(card);
      });
    });
    if (!achou) box.appendChild(el("p", "vazio", "Nada encontrado."));
  }
  function nomePessoa(r, idx) { return idx < 0 ? MESA : r.pessoas[idx] || "Pessoa"; }

  var seq = Date.now();
  function adicionar(it, opcao, preco) {
    if (!est.mesa) { abrirMesas(); avisar("Escolha a mesa primeiro"); return; }
    var r = rasc();
    var l = r.linhas.filter(function (x) { return x.p === r.atual && x.nome === it.nome && x.opcao === opcao && !x.tirar.length && !x.obs && !(x.mais || []).length; })[0];
    if (l) l.q++;
    else r.linhas.push({ k: String(seq++), nome: it.nome, opcao: opcao, preco: preco == null ? null : preco, base: preco == null ? null : preco, q: 1, p: r.atual, tirar: [], podeTirar: it.tirar || [],
      mais: [], podeMais: (it.adicionais || []).filter(function (a) { return a && a.nome && a.preco != null && a.preco !== ""; }).map(function (a) { return { nome: a.nome, preco: Number(a.preco) }; }), obs: "" });
    guardar(); desenharTopo(); desenharLista();
    if (navigator.vibrate) navigator.vibrate(15);
    avisar("+1 " + it.nome + (opcao ? " (" + opcao + ")" : "") + " → " + nomePessoa(r, r.atual));
  }

  // Escolher mesa.
  var dMesa = $("#d-mesa");
  function mesasAbertas() {
    var m = {};
    pedidos.forEach(function (p) { if (p.mesa && !p.fechado && p.status !== "cancelado") m[p.mesa] = 1; });
    return m;
  }
  function abrirMesas() {
    var grade = $("#grade-mesas"), abertas = mesasAbertas(), nums = [];
    for (var i = 1; i <= 20; i++) nums.push(String(i));
    Object.keys(abertas).concat(Object.keys(est.rasc)).forEach(function (m) { if (m && nums.indexOf(m) < 0) nums.push(m); });
    grade.textContent = "";
    nums.forEach(function (m) {
      var b = el("button", (abertas[m] ? "aberta" : "") + (m === est.mesa ? " atual" : ""), m); b.type = "button";
      if (!/^\d+$/.test(m)) b.style.fontSize = "1rem";
      b.addEventListener("click", function () { escolherMesa(m); });
      grade.appendChild(b);
    });
    $("#mesa-outra").value = "";
    if (!dMesa.open) dMesa.showModal();
  }
  function escolherMesa(m) {
    m = String(m).trim().slice(0, 10);
    if (!m) return;
    var semMesa = est.rasc[""];
    if (!est.mesa && semMesa && semMesa.linhas.length && !(est.rasc[m] && est.rasc[m].linhas.length)) { est.rasc[m] = semMesa; delete est.rasc[""]; }
    est.mesa = m; rasc(); guardar();
    dMesa.close(); desenharTopo(); desenharLista(); tela("lancar");
  }
  $("#mesa-btn").addEventListener("click", abrirMesas);
  $("#mesa-ok").addEventListener("click", function () { escolherMesa($("#mesa-outra").value); });
  $("#mesa-outra").addEventListener("keydown", function (e) { if (e.key === "Enter") escolherMesa(this.value); });

  // Revisar a rodada.
  var dRev = $("#d-revisar"), abertos = {};
  $("#revisar").addEventListener("click", function () {
    if (!rasc().linhas.length) { avisar("Toque nos itens para lançar"); return; }
    desenharRevisao(); dRev.showModal();
  });
  function desenharRevisao() {
    var r = rasc(), box = $("#rev-linhas"), total = 0, consultar = false;
    $("#rev-titulo").textContent = $("#mesa-nome").textContent;
    $("#rev-obs").value = r.obs || "";
    box.textContent = "";
    var ordem = r.pessoas.map(function (_, i) { return i; }).concat([-1]);
    ordem.forEach(function (idx) {
      var linhas = r.linhas.filter(function (l) { return l.p === idx; });
      if (!linhas.length) return;
      var g = el("div", "grupo"), sub = 0;
      linhas.forEach(function (l) { if (l.preco != null) sub += l.q * l.preco; });
      var cab = el("div", "grupo-cab");
      cab.appendChild(el("span", "", nomePessoa(r, idx))); cab.appendChild(el("span", "", reais(sub)));
      g.appendChild(cab);
      linhas.forEach(function (l) {
        if (l.preco == null) consultar = true; else total += l.q * l.preco;
        g.appendChild(linhaRevisao(r, l));
      });
      box.appendChild(g);
    });
    $("#rev-total").textContent = reais(total) + (consultar ? " + a consultar" : "");
    $("#enviar").textContent = "Enviar para a cozinha · " + $("#mesa-nome").textContent;
  }
  function detalhe(l) {
    var d = (l.mais || []).map(function (t) { return "+ " + t; }).concat(l.tirar.map(function (t) { return "sem " + t; }));
    if (l.obs.trim()) d.push(l.obs.trim());
    return d.join("; ");
  }
  function linhaRevisao(r, l) {
    var box = el("div", "linha"), top = el("div", "linha-top"), nome = el("div", "nome", l.nome + (l.opcao ? " (" + l.opcao + ")" : ""));
    var det = detalhe(l); if (det) nome.appendChild(el("small", "", det));
    var q = el("div", "qtd");
    var menos = el("button", "", "−"); menos.type = "button"; menos.setAttribute("aria-label", "Tirar um " + l.nome);
    var out = el("output", "", String(l.q));
    var mais = el("button", "", "+"); mais.type = "button"; mais.setAttribute("aria-label", "Somar um " + l.nome);
    menos.addEventListener("click", function () {
      l.q--; if (l.q < 1) r.linhas.splice(r.linhas.indexOf(l), 1);
      depois();
    });
    mais.addEventListener("click", function () { l.q++; depois(); });
    q.appendChild(menos); q.appendChild(out); q.appendChild(mais);
    top.appendChild(nome); top.appendChild(q);
    box.appendChild(top);

    var aj = el("button", "ajustar", abertos[l.k] ? "Fechar ajustes ▴" : "Ajustar (adicionar, tirar, obs., trocar pessoa) ▾"); aj.type = "button";
    aj.addEventListener("click", function () { abertos[l.k] = !abertos[l.k]; desenharRevisao(); });
    box.appendChild(aj);
    if (abertos[l.k]) {
      var ajs = el("div", "ajustes");
      if (l.q > 1) {
        var sep = el("button", "btn", "Separar 1 para ajustar só ele"); sep.type = "button";
        sep.addEventListener("click", function () {
          l.q--; var n = JSON.parse(JSON.stringify(l)); n.q = 1; n.k = String(seq++);
          r.linhas.splice(r.linhas.indexOf(l) + 1, 0, n); abertos[n.k] = true; abertos[l.k] = false; depois();
        });
        ajs.appendChild(sep);
      }
      if (l.podeTirar && l.podeTirar.length) {
        var chips = el("div", "chips");
        l.podeTirar.forEach(function (t) {
          var c = el("button", "chip" + (l.tirar.indexOf(t) > -1 ? " on" : ""), "Sem " + t); c.type = "button";
          c.setAttribute("aria-pressed", String(l.tirar.indexOf(t) > -1));
          c.addEventListener("click", function () { var i = l.tirar.indexOf(t); if (i > -1) l.tirar.splice(i, 1); else l.tirar.push(t); depois(); });
          chips.appendChild(c);
        });
        ajs.appendChild(chips);
      }
      if (l.podeMais && l.podeMais.length) {
        if (!l.mais) l.mais = [];
        var chipsMais = el("div", "chips");
        l.podeMais.forEach(function (a) {
          var on = l.mais.indexOf(a.nome) > -1;
          var c = el("button", "chip mais" + (on ? " on" : ""), "+ " + a.nome + " " + reais(a.preco)); c.type = "button";
          c.setAttribute("aria-pressed", String(on));
          c.addEventListener("click", function () {
            var i = l.mais.indexOf(a.nome); if (i > -1) l.mais.splice(i, 1); else l.mais.push(a.nome);
            var soma = 0; l.podeMais.forEach(function (x) { if (l.mais.indexOf(x.nome) > -1) soma += x.preco; });
            if (l.base == null && l.preco != null) l.base = l.preco - 0;
            l.preco = l.base == null ? null : Math.round((l.base + soma) * 100) / 100;
            depois();
          });
          chipsMais.appendChild(c);
        });
        ajs.appendChild(chipsMais);
      }
      var obs = el("input"); obs.type = "text"; obs.maxLength = 120; obs.placeholder = "Obs. (ex.: ovo bem passado)"; obs.value = l.obs;
      obs.setAttribute("aria-label", "Observação de " + l.nome);
      obs.addEventListener("change", function () { l.obs = obs.value; depois(); });
      ajs.appendChild(obs);
      var mv = el("div", "mover"); mv.appendChild(el("span", "", "Passar para:"));
      r.pessoas.map(function (_, i) { return i; }).concat([-1]).forEach(function (idx) {
        if (idx === l.p) return;
        var b = el("button", "", nomePessoa(r, idx)); b.type = "button";
        b.addEventListener("click", function () { l.p = idx; depois(); });
        mv.appendChild(b);
      });
      ajs.appendChild(mv);
      box.appendChild(ajs);
    }
    return box;
  }
  function depois() {
    guardar(); desenharTopo(); desenharLista();
    if (!rasc().linhas.length) { dRev.close(); return; }
    desenharRevisao();
  }
  $("#rev-obs").addEventListener("input", function () { rasc().obs = this.value; guardar(); });
  $("#limpar").addEventListener("click", function () {
    if (!confirm("Apagar os itens desta rodada (ainda não enviados)?")) return;
    var r = rasc(); r.linhas = []; r.obs = ""; guardar(); dRev.close(); desenharTopo(); desenharLista();
  });

  $("#enviar").addEventListener("click", function () {
    var r = rasc(), b = this;
    if (!est.mesa || !r.linhas.length) return;
    b.disabled = true; b.textContent = "Enviando…";
    var corpo = {
      mesa: est.mesa, cliente: "", modo: "Comer no local", pagamento: "", obs: r.obs || "",
      itens: r.linhas.map(function (l) { return { q: l.q, nome: l.nome, opcao: l.opcao, preco: l.preco, obs: detalhe(l), pessoa: nomePessoa(r, l.p), estacao: l.estacao || "cozinha" }; })
    };
    api("/api/pedidos", { method: "POST", body: JSON.stringify(corpo) })
      .then(function (j) {
        var n = r.linhas.reduce(function (s, l) { return s + l.q; }, 0);
        r.linhas = []; r.obs = ""; guardar();
        pedidos.push(j.pedido);
        dRev.close(); desenharTopo(); desenharLista();
        $("#ok-titulo").textContent = $("#mesa-nome").textContent + " enviado";
        $("#ok-texto").textContent = "Pedido #" + j.pedido.codigo + " · " + n + (n > 1 ? " itens" : " item") + ". Ele já está no quadro da cozinha. Você será avisada quando ficar pronto.";
        $("#d-ok").showModal();
      })
      .catch(function (err) { alert("Não foi enviado: " + err.message + "\nOs itens continuam aqui. Confira a internet e tente de novo."); })
      .finally(function () { b.disabled = false; desenharRevisao(); });
  });
  $("#ok-mais").addEventListener("click", function () { $("#d-ok").close(); });
  $("#ok-outra").addEventListener("click", function () { $("#d-ok").close(); abrirMesas(); });

  // Fechar folhas pelo ✕ ou tocando fora.
  document.querySelectorAll("dialog").forEach(function (d) {
    d.addEventListener("click", function (e) { if (e.target === d || e.target.hasAttribute("data-fechar")) d.close(); });
  });

  // Mesas abertas.
  var ETAPA = { novo: "Na fila", preparo: "Na chapa", pronto: "Pronto, servir!", finalizado: "Servido" };
  function porMesa() {
    var m = {};
    pedidos.forEach(function (p) {
      if (!p.mesa || p.fechado || p.status === "cancelado") return;
      (m[p.mesa] = m[p.mesa] || []).push(p);
    });
    return m;
  }
  function desenharMesas() {
    var box = $("#mesas"), grupos = porMesa();
    var chaves = Object.keys(grupos).sort(function (a, b) { return (parseInt(a, 10) || 999) - (parseInt(b, 10) || 999) || a.localeCompare(b); });
    box.textContent = "";
    var prontos = pedidos.filter(function (p) { return p.mesa && !p.fechado && p.status === "pronto"; }).length;
    $("#badge-pronto").hidden = !prontos; $("#badge-pronto").textContent = prontos;
    if (!chaves.length) { box.appendChild(el("p", "vazio", "Nenhuma mesa com conta aberta.")); return; }
    chaves.forEach(function (m) {
      var lista = grupos[m].sort(function (a, b) { return a.criado - b.criado; }), total = 0;
      lista.forEach(function (p) { total += p.total; });
      var card = el("div", "mesa-card"), cab = el("div", "cab");
      cab.appendChild(el("h3", "", /^\d+$/.test(m) ? "Mesa " + m : m));
      cab.appendChild(el("span", "valor", reais(total)));
      card.appendChild(cab);
      var pend = est.rasc[m] && est.rasc[m].linhas.length;
      if (pend) card.appendChild(el("p", "legenda", "⚠ " + pend + " item(ns) lançado(s) e ainda não enviado(s)."));
      lista.forEach(function (p) {
        var ln = el("div", "ped-status"), n = p.itens.reduce(function (s, i) { return s + i.q; }, 0);
        var min = Math.max(0, Math.round((Date.now() - p.criado) / 60000));
        ln.appendChild(el("span", "", "#" + p.codigo + " · " + n + (n > 1 ? " itens" : " item") + " · há " + min + " min"));
        if (p.status === "pronto") {
          var s = el("button", "servido", "Servido ✓"); s.type = "button";
          s.addEventListener("click", function () { mudar(p, { status: "finalizado" }).then(function () { avisar("#" + p.codigo + " servido"); }); });
          var dir = el("span"); dir.appendChild(el("span", "etq pronto", ETAPA.pronto)); dir.appendChild(document.createTextNode(" ")); dir.appendChild(s);
          ln.appendChild(dir);
        } else ln.appendChild(el("span", "etq " + p.status, ETAPA[p.status] || p.status));
        card.appendChild(ln);
      });
      var ac = el("div", "acoes");
      var conta = el("button", "btn", "Ver conta"); conta.type = "button";
      conta.addEventListener("click", function () { abrirConta(m); });
      var lanc = el("button", "btn azul", "+ Lançar"); lanc.type = "button";
      lanc.addEventListener("click", function () { escolherMesa(m); });
      ac.appendChild(conta); ac.appendChild(lanc);
      card.appendChild(ac);
      box.appendChild(card);
    });
  }
  function mudar(p, dados) {
    return api("/api/pedidos/" + p.id, { method: "PATCH", body: JSON.stringify(dados) })
      .then(function (j) { Object.assign(p, j.pedido); desenharMesas(); })
      .catch(function (err) { alert("Não deu certo: " + err.message); throw err; });
  }

  // Conta da mesa, separada por pessoa.
  var contaMesa = null;
  function abrirConta(m) {
    contaMesa = m;
    var lista = porMesa()[m] || [], corpo = $("#conta-corpo"), grupos = {}, ordem = [], total = 0, consultar = false;
    lista.forEach(function (p) {
      p.itens.forEach(function (i) {
        var quem = i.pessoa || MESA;
        if (!grupos[quem]) { grupos[quem] = []; ordem.push(quem); }
        grupos[quem].push(i);
        if (i.preco == null) consultar = true; else total += i.q * i.preco;
      });
    });
    ordem.sort(function (a, b) { return (a === MESA) - (b === MESA); });
    corpo.textContent = "";
    var subs = {};
    ordem.forEach(function (quem) {
      var g = el("div", "grupo"), sub = 0;
      grupos[quem].forEach(function (i) { if (i.preco != null) sub += i.q * i.preco; });
      subs[quem] = sub;
      var cab = el("div", "grupo-cab"); cab.appendChild(el("span", "", quem)); cab.appendChild(el("span", "", reais(sub)));
      g.appendChild(cab);
      grupos[quem].forEach(function (i) {
        var l = el("div", "conta-linha"), esq = el("span", "", i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : ""));
        if (i.obs) esq.appendChild(el("small", "", i.obs));
        l.appendChild(esq); l.appendChild(el("span", "", i.preco == null ? "consultar" : reais(i.q * i.preco)));
        g.appendChild(l);
      });
      corpo.appendChild(g);
    });
    var pessoas = ordem.filter(function (q) { return q !== MESA; });
    if (subs[MESA] && pessoas.length > 1) {
      var parte = subs[MESA] / pessoas.length;
      var d = el("div", "divisao");
      d.appendChild(el("b", "", "Dividindo os itens \"" + MESA + "\" entre " + pessoas.length + " pessoas: " + reais(parte) + " cada"));
      pessoas.forEach(function (q) {
        var l = el("div", "conta-pessoa"); l.appendChild(el("span", "", q)); l.appendChild(el("span", "", reais(subs[q] + parte)));
        d.appendChild(l);
      });
      corpo.appendChild(d);
    }
    if (!ordem.length) corpo.appendChild(el("p", "vazio", "Nada lançado nesta mesa."));
    $("#conta-titulo").textContent = "Conta · " + (/^\d+$/.test(m) ? "Mesa " + m : m);
    $("#conta-total").textContent = reais(total) + (consultar ? " + a consultar" : "");
    $("#d-conta").showModal();
  }
  $("#fechar-conta").addEventListener("click", function () {
    var m = contaMesa, lista = porMesa()[m] || [];
    var naCozinha = lista.filter(function (p) { return p.status === "novo" || p.status === "preparo"; }).length;
    if (!confirm((naCozinha ? "Ainda há " + naCozinha + " pedido(s) na cozinha.\n" : "") + "Fechar a conta da " + $("#conta-titulo").textContent.replace("Conta · ", "") + "? Ela sai das mesas abertas.")) return;
    var b = this; b.disabled = true;
    Promise.all(lista.map(function (p) { return api("/api/pedidos/" + p.id, { method: "PATCH", body: JSON.stringify({ fechado: true }) }).then(function (j) { Object.assign(p, j.pedido); }); }))
      .then(function () {
        if (est.rasc[m] && !est.rasc[m].linhas.length) delete est.rasc[m];
        if (est.mesa === m && !est.rasc[m]) est.mesa = "";
        guardar(); $("#d-conta").close(); desenharMesas(); desenharTopo(); avisar("Conta fechada", true);
      })
      .catch(function (err) { alert("Não deu certo: " + err.message); carregar(); })
      .finally(function () { b.disabled = false; });
  });

  // Atualiza a cada 10 s e avisa quando um pedido de mesa fica pronto.
  var audio = null;
  document.addEventListener("click", function () {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio && audio.state === "suspended") audio.resume();
  });
  function tocar() {
    if (!audio) return;
    [0, .2].forEach(function (t, i) {
      var o = audio.createOscillator(), g = audio.createGain(), ini = audio.currentTime + t;
      o.frequency.value = [1046, 1568][i];
      g.gain.setValueAtTime(.0001, ini); g.gain.exponentialRampToValueAtTime(.3, ini + .02); g.gain.exponentialRampToValueAtTime(.0001, ini + .18);
      o.connect(g); g.connect(audio.destination); o.start(ini); o.stop(ini + .2);
    });
  }
  function carregar() {
    return api("/api/pedidos", { cache: "no-store" }).then(function (j) {
      pedidos = j.pedidos;
      var prontos = pedidos.filter(function (p) { return p.mesa && !p.fechado && p.status === "pronto"; });
      if (prontosVistos) {
        var novos = prontos.filter(function (p) { return !prontosVistos[p.id]; });
        if (novos.length) {
          avisar(novos.map(function (p) { return (/^\d+$/.test(p.mesa) ? "Mesa " + p.mesa : p.mesa) + ": #" + p.codigo; }).join(", ") + " pronto para servir!", true);
          if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
          tocar();
        }
      }
      prontosVistos = {}; prontos.forEach(function (p) { prontosVistos[p.id] = 1; });
      if (!$("#tela-mesas").hidden) desenharMesas();
      else { $("#badge-pronto").hidden = !prontos.length; $("#badge-pronto").textContent = prontos.length; }
    }).catch(function () {});
  }
  function ciclo() {
    clearTimeout(timer);
    if (document.visibilityState === "visible") carregar();
    timer = setTimeout(ciclo, 10000);
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && token) carregar(); });

  if (token) iniciar();
})();
