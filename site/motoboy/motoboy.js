// Tela do motoboy: só pedidos de entrega, sincronizados com o quadro do painel.
(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+,)/g, "."); }
  function ler(k, padrao) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? padrao : v; } catch (e) { return padrao; } }
  function hora(ms) { return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }); }
  function minutos(ms) { return Math.max(0, Math.round((Date.now() - ms) / 60000)); }
  function ha(ms) { var m = minutos(ms); return m < 1 ? "agora" : m < 60 ? "há " + m + " min" : "há " + Math.floor(m / 60) + "h" + String(m % 60).padStart(2, "0"); }
  function avisar(t, verde) {
    var a = $("#aviso"); a.textContent = t; a.className = "aviso" + (verde ? " verde" : ""); a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 3500);
  }

  var AJ = {};
  fetch("/api/ajustes").then(function (r) { return r.json(); }).then(function (j) { AJ = j; }).catch(function () {});
  var ORIGEM = LOJA.entrega.lat + "," + LOJA.entrega.lon; // coordenadas da loja (site/loja.js)
  var APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

  // O link do restaurante traz o acesso em #acesso=...; guardamos e tiramos da barra de endereço.
  var m = /[#&]acesso=([^&]+)/.exec(location.hash);
  if (m) { localStorage.setItem("tm-moto", decodeURIComponent(m[1])); history.replaceState(null, "", location.pathname); }
  var token = localStorage.getItem("tm-moto") || localStorage.getItem("tm-token") || "";

  var pedidos = [], timer = null, carregando = false, vistos = null, comecou = false, rotaAtual = null;
  var ciente = ler("tm-moto-ok", {}); // pedidos prontos que o motoboy já viu ("Estou indo")

  function api(caminho, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: "Bearer " + token, "Content-Type": "application/json" }, opcoes.headers || {});
    opcoes.cache = "no-store";
    return fetch(caminho, opcoes).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401) { sair(j.erro || "Acesso expirado."); throw new Error(j.erro || "Acesso expirado."); }
        if (!r.ok) { var e = new Error(j.erro || "Erro."); e.status = r.status; throw e; }
        return j;
      });
    });
  }

  // ---------- Entrada ----------
  $("#form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = $("#btn-entrar"), erro = $("#erro-entrar");
    b.disabled = true; erro.hidden = true;
    fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ senha: $("#senha").value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (!j.token) throw new Error(j.erro || "Não deu certo."); token = j.token; localStorage.setItem("tm-moto", token); $("#senha").value = ""; comecar(); })
      .catch(function (err) { erro.textContent = err.message || "Sem conexão."; erro.hidden = false; })
      .finally(function () { b.disabled = false; });
  });
  function sair(motivo) {
    token = ""; localStorage.removeItem("tm-moto");
    clearTimeout(timer); timer = null; soltarTela();
    $("#app").hidden = true; $("#comecar").hidden = true; $("#entrar").hidden = false;
    var e = $("#erro-acesso"); e.hidden = !motivo; e.textContent = motivo || "";
  }
  $("#sair").addEventListener("click", function () { if (confirm("Sair da tela de entregas? Para voltar, abra de novo o link do restaurante.")) { localStorage.removeItem("tm-token"); sair(); } });

  // Um toque antes de começar libera o som (regra dos navegadores) e mantém a tela ligada.
  function comecar() {
    $("#entrar").hidden = true; $("#app").hidden = true; $("#comecar").hidden = false;
    $("#btn-comecar").focus();
  }
  $("#btn-comecar").addEventListener("click", function () {
    prepararAudio(); bipar(1); prenderTela();
    comecou = true;
    $("#comecar").hidden = true; $("#app").hidden = false; medirTopo();
    ciclo();
  });

  // ---------- Som, vibração e tela ligada ----------
  var audio = null;
  function prepararAudio() {
    if (!audio && (window.AudioContext || window.webkitAudioContext)) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio && audio.state === "suspended") audio.resume();
  }
  document.addEventListener("click", prepararAudio);
  function bipar(vezes) {
    if (navigator.vibrate) navigator.vibrate(vezes > 1 ? [300, 120, 300, 120, 500] : 120);
    if (!audio) return;
    for (var k = 0; k < vezes; k++) [0, .16, .32].forEach(function (t, i) {
      var o = audio.createOscillator(), g = audio.createGain(), ini = audio.currentTime + k * .7 + t;
      o.frequency.value = [988, 1319, 1760][i]; o.type = "square";
      g.gain.setValueAtTime(.0001, ini); g.gain.exponentialRampToValueAtTime(.25, ini + .02); g.gain.exponentialRampToValueAtTime(.0001, ini + .14);
      o.connect(g); g.connect(audio.destination); o.start(ini); o.stop(ini + .16);
    });
  }
  var trava = null, querTela = ler("tm-moto-tela", true);
  function prenderTela() {
    var b = $("#tela-btn");
    if (!("wakeLock" in navigator)) { b.hidden = true; return; }
    b.hidden = false;
    if (!querTela) { desenharTela(); return; }
    navigator.wakeLock.request("screen").then(function (t) {
      trava = t; desenharTela();
      t.addEventListener("release", function () { trava = null; desenharTela(); });
    }).catch(function () { trava = null; desenharTela(); });
  }
  function soltarTela() { if (trava) trava.release(); trava = null; }
  function desenharTela() { var b = $("#tela-btn"); b.classList.toggle("on", !!trava); b.textContent = trava ? "☀ Tela ligada" : "Tela apaga";
    b.title = trava ? "A tela não vai apagar sozinha" : "Toque para manter a tela ligada"; }
  $("#tela-btn").addEventListener("click", function () {
    querTela = !trava; localStorage.setItem("tm-moto-tela", JSON.stringify(querTela));
    if (querTela) prenderTela(); else { soltarTela(); desenharTela(); }
  });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && comecou) { if (querTela && !trava) prenderTela(); carregar(); }
  });
  function medirTopo() { document.documentElement.style.setProperty("--alto-topo", $("#topo").offsetHeight + "px"); }
  addEventListener("resize", medirTopo);

  // ---------- Dados ----------
  function etapa(p) {
    if (p.status === "cancelado") return "cancelado";
    if (p.status === "finalizado") return "fim";
    if (p.status === "pronto") return p.saiu ? "rota" : "pronto";
    return p.status; // novo, preparo
  }
  function carregar() {
    if (carregando || !token) return;
    carregando = true;
    api("/api/motoboy")
      .then(function (j) {
        var antes = vistos;
        pedidos = j.pedidos; rotaAtual = j.rota || null; vistos = {};
        pedidos.forEach(function (p) { vistos[p.id] = etapa(p); });
        if (antes) pedidos.forEach(function (p) {
          var e = etapa(p), a = antes[p.id];
          if (e === "preparo" && a === "novo") avisar("#" + p.codigo + " foi para a chapa");
          if (e === "cancelado" && a && a !== "cancelado") avisar("Pedido #" + p.codigo + " foi cancelado");
        });
        // Limpa marcas antigas de "já vi".
        Object.keys(ciente).forEach(function (id) { if (!vistos[id] || vistos[id] !== "pronto") delete ciente[id]; });
        localStorage.setItem("tm-moto-ok", JSON.stringify(ciente));
        $("#vivo").classList.remove("off"); $("#vivo").textContent = "ao vivo " + hora(Date.now());
        desenhar();
      })
      .catch(function (e) { if (token) { $("#vivo").classList.add("off"); $("#vivo").textContent = "sem conexão"; } })
      .finally(function () { carregando = false; });
  }
  function ciclo() {
    clearTimeout(timer);
    carregar();
    timer = setTimeout(ciclo, document.visibilityState === "visible" ? 5000 : 15000);
  }

  // ---------- Desenho ----------
  var GRUPOS = [
    { id: "pronto", tit: "🔥 Retirar agora", sub: "Pronto no balcão, esperando você" },
    { id: "rota", tit: "🛵 Em rota", sub: "Com você, a caminho do cliente" },
    { id: "preparo", tit: "👨‍🍳 Na chapa", sub: "Ficam prontos em breve" },
    { id: "novo", tit: "⏳ Na fila", sub: "Ainda não começaram" }
  ];
  function desenhar() {
    var lista = $("#lista"), por = { pronto: [], rota: [], preparo: [], novo: [], fim: [], cancelado: [] };
    pedidos.forEach(function (p) { por[etapa(p)].push(p); });
    por.pronto.sort(function (a, b) { return a.atualizado - b.atualizado; });
    por.rota.sort(function (a, b) { return a.saiu - b.saiu; });
    lista.textContent = "";

    var r = $("#resumo"); r.textContent = "";
    var hoje = 0; por.fim.forEach(function (p) { hoje += p.taxa || 0; });
    r.appendChild(el("span", "grana", "Hoje " + reais(hoje)));
    [["pronto", "pra retirar"], ["rota", "em rota"], ["preparo", "na chapa"], ["novo", "na fila"], ["fim", "entregues"]].forEach(function (x) {
      r.appendChild(el("span", x[0] === "pronto" && por.pronto.length ? "quente" : "", por[x[0]].length + " " + x[1]));
    });

    var ativos = por.pronto.length + por.rota.length + por.preparo.length + por.novo.length;
    if (!ativos) {
      var v = el("div", "vazio"); v.appendChild(el("b", "", "Nenhuma entrega agora"));
      v.appendChild(document.createTextNode("Quando entrar um pedido de entrega, ele aparece aqui na hora."));
      lista.appendChild(v);
    }
    if (rotaAtual && rotaAtual.paradas.length > 1) lista.appendChild(secaoRota());
    GRUPOS.forEach(function (g) {
      var ps = por[g.id];
      if (!ps.length) return;
      var s = el("section", "secao"), h = el("h2", "", g.tit);
      h.appendChild(el("span", "n", String(ps.length))); s.appendChild(h);
      s.appendChild(el("p", "sub", g.sub));
      if (g.id === "rota" && ps.length > 1) s.appendChild(rotaTodas(ps));
      ps.forEach(function (p) { s.appendChild(cartao(p, g.id)); });
      lista.appendChild(s);
    });
    if (por.fim.length || por.cancelado.length) lista.appendChild(encerrados(por.fim, por.cancelado));
    alarme(por.pronto);
    medirTopo();
  }

  // Rota sugerida: ordem do vizinho mais próximo a partir da loja, com as
  // entregas que ainda não saíram (prontas e em preparo). É sugestão de
  // ordem para a saída; nada é atribuído automaticamente.
  function secaoRota() {
    var porId = {};
    pedidos.forEach(function (p) { porId[p.id] = p; });
    var s = el("section", "secao"), h = el("h2", "", "🗺️ Rota sugerida");
    h.appendChild(el("span", "n", String(rotaAtual.paradas.length)));
    s.appendChild(h);
    s.appendChild(el("p", "sub", "Ordem sugerida saindo da loja" +
      (rotaAtual.bairros && rotaAtual.bairros.length ? " · " + rotaAtual.bairros.join(", ") : "") +
      (rotaAtual.totalKm ? " · cerca de " + String(rotaAtual.totalKm).replace(".", ",") + " km e " + rotaAtual.totalMin + " min (estimativa, sem trânsito ao vivo)" : "") + "."));
    var ol = el("ol"); ol.style.margin = "0 0 10px 22px";
    rotaAtual.paradas.forEach(function (parada) {
      var p = porId[parada.id]; if (!p) return;
      var etapaTxt = p.status === "pronto" ? "pronto" : p.status === "preparo" ? "na chapa" : "na fila";
      var li = el("li", "", "#" + p.codigo + " · " + (p.cliente || "Sem nome") + " · " + (p.bairro || p.endereco || "") + " · " + etapaTxt +
        (parada.kmTrecho != null ? " · trecho de " + String(parada.kmTrecho).replace(".", ",") + " km" : ""));
      li.style.padding = "3px 0";
      ol.appendChild(li);
    });
    s.appendChild(ol);
    if (rotaAtual.link) {
      var a = el("a", "btn escuro rota-todas", "🗺️ Abrir rota com as " + rotaAtual.paradas.length + " paradas (Google Maps)");
      a.href = rotaAtual.link; a.target = "_blank"; a.rel = "noopener";
      s.appendChild(a);
    }
    return s;
  }

  function cartao(p, e) {
    var grande = e === "pronto" || e === "rota";
    var c = el("article", "ped " + e + (grande ? "" : " compacto"));
    var cab = el("div", "cab");
    cab.appendChild(el("span", "cod", "#" + p.codigo));
    var t = e === "pronto" ? "pronto " + ha(p.atualizado) : e === "rota" ? "saiu às " + hora(p.saiu) : "pedido " + ha(p.criado) + " · " + hora(p.criado);
    if (p.posicaoRota) cab.appendChild(el("span", "tempo", "🗺️ " + p.posicaoRota + "ª parada"));
    cab.appendChild(el("span", "tempo" + (e === "pronto" && minutos(p.atualizado) >= 5 ? " urgente" : ""), t));
    c.appendChild(cab);
    if (grande) c.appendChild(ganho(p));
    c.appendChild(el("div", "nome", p.cliente || "Cliente sem nome"));
    c.appendChild(el("div", "end" + (p.endereco ? "" : " falta"), p.endereco || "Sem endereço: ligue para o cliente"));
    c.appendChild(etapas(e));

    if (grande) {
      if (p.endereco) c.appendChild(mapas(p.endereco));
      c.appendChild(contato(p, e));
      c.appendChild(cobrar(p));
      if (p.obs) c.appendChild(el("div", "obs", "Obs.: " + p.obs));
      c.appendChild(itens(p));
      if (e === "pronto") c.appendChild(principal("🛵 Peguei, saindo para entrega", "forte", p, "saiu"));
      if (e === "rota") {
        c.appendChild(principal("✓ Entregue", "verde", p, "entregue"));
        var d = el("button", "desfazer", "Ainda não saí (desfazer)"); d.type = "button";
        d.addEventListener("click", function () { agir(p, "voltar"); });
        c.appendChild(d);
      }
    } else {
      var mini = el("div", "ganho-mini", p.taxa != null ? reais(p.taxa) : "Taxa a combinar");
      if (p.km != null) mini.appendChild(el("span", "", " · " + kmTxt(p.km)));
      c.appendChild(mini);
      var cb = el("div", "cobrar"); cb.appendChild(el("span", "", (p.pagamento || "Pagamento a combinar"))); cb.appendChild(el("span", "", total(p)));
      c.appendChild(cb);
      c.appendChild(itens(p));
    }
    return c;
  }
  function kmTxt(v) { return String(v).replace(".", ",") + " km"; }
  // Quanto o motoboy ganha nessa entrega, em destaque.
  function ganho(p) {
    var g = el("div", "ganho"), a = el("div");
    a.appendChild(el("small", "", "Você recebe"));
    a.appendChild(el("div", "valor" + (p.taxa != null ? "" : " sem"), p.taxa != null ? reais(p.taxa) : "A combinar"));
    g.appendChild(a);
    if (p.km != null) {
      var d = el("div", "dist");
      d.appendChild(el("b", "", kmTxt(p.km)));
      d.appendChild(el("small", "", "pela rua"));
      g.appendChild(d);
    }
    return g;
  }
  function etapas(e) {
    var nomes = ["Fila", "Chapa", "Pronto", "Em rota", "Entregue"], i = ["novo", "preparo", "pronto", "rota", "fim"].indexOf(e);
    var d = el("div", "etapas"); d.setAttribute("aria-label", "Etapa: " + nomes[i]);
    nomes.forEach(function (n, k) { d.appendChild(el("span", k < i ? "feito" : k === i ? "agora" : "", n)); });
    return d;
  }

  // Endereço pronto para o GPS: completa com a cidade quando faltar.
  function destino(end) {
    var e = String(end).trim();
    if (!/s[aã]o paulo|\bsp\b|\d{5}-?\d{3}/i.test(e)) e += ", São Paulo - SP";
    return e;
  }
  var APPS = {
    google: { nome: "Google Maps", url: function (d) { return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(d) + "&travelmode=driving"; } },
    waze: { nome: "Waze", url: function (d) { return "https://waze.com/ul?q=" + encodeURIComponent(d) + "&navigate=yes"; } },
    apple: { nome: "Mapas", url: function (d) { return "https://maps.apple.com/?daddr=" + encodeURIComponent(d) + "&dirflg=d"; } }
  };
  function mapas(end) {
    var d = destino(end), box = el("div", "linha-acao mapas"), pref = localStorage.getItem("tm-mapa") || "";
    var ordem = ["google", "waze"].concat(APPLE ? ["apple"] : []);
    if (pref && ordem.indexOf(pref) > -1) ordem = [pref].concat(ordem.filter(function (x) { return x !== pref; }));
    ordem.forEach(function (k) {
      var a = el("a", "btn" + (k === pref ? " pref" : ""), APPS[k].nome);
      a.href = APPS[k].url(d); a.target = "_blank"; a.rel = "noopener";
      a.setAttribute("aria-label", "Abrir rota no " + APPS[k].nome);
      a.addEventListener("click", function () { localStorage.setItem("tm-mapa", k); });
      box.appendChild(a);
    });
    return box;
  }
  // Várias entregas na mesma saída: uma rota só no Google Maps, saindo do restaurante.
  function rotaTodas(ps) {
    var com = ps.filter(function (p) { return p.endereco; }).map(function (p) { return destino(p.endereco); });
    var a = el("a", "btn escuro rota-todas", "🗺️ Rota com as " + com.length + " entregas (Google Maps)");
    var ultimo = com[com.length - 1], meio = com.slice(0, -1);
    a.href = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(ORIGEM) + "&destination=" + encodeURIComponent(ultimo) +
      (meio.length ? "&waypoints=" + encodeURIComponent(meio.join("|")) : "") + "&travelmode=driving";
    a.target = "_blank"; a.rel = "noopener";
    a.hidden = com.length < 2;
    return a;
  }
  function contato(p, e) {
    var box = el("div", "linha-acao"), d = String(p.telefone || "").replace(/\D/g, "");
    if (!d) { box.appendChild(el("span", "", "Sem telefone")); return box; }
    if (d.length === 10 || d.length === 11) d = "55" + d;
    var lig = el("a", "btn", "📞 Ligar"); lig.href = "tel:+" + d; lig.setAttribute("aria-label", "Ligar para " + p.telefone);
    var primeiro = String(p.cliente || "").split(" ")[0];
    var texto = e === "rota"
      ? "Olá" + (primeiro ? ", " + primeiro : "") + "! Aqui é o entregador da " + LOJA.nome + ". Seu pedido #" + p.codigo + " saiu para entrega e já está a caminho." +
        (p.chave ? " Acompanhe: " + location.origin + "/pedido/#" + p.codigo + "." + p.chave : "")
      : "Olá" + (primeiro ? ", " + primeiro : "") + "! Aqui é o entregador da " + LOJA.nome + ", sobre o pedido #" + p.codigo + ".";
    var zap = el("a", "btn verde", e === "rota" ? "💬 Avisar que saiu" : "💬 WhatsApp");
    zap.href = "https://wa.me/" + d + "?text=" + encodeURIComponent(texto); zap.target = "_blank"; zap.rel = "noopener";
    box.appendChild(lig); box.appendChild(zap);
    return box;
  }
  function total(p) { return reais(p.total) + (p.consultar ? " + a consultar" : ""); }
  function valor(t) {
    var s = String(t || "").replace(/[^\d,.]/g, "");
    if (!s) return null;
    s = s.indexOf(",") > -1 ? s.replace(/\./g, "").replace(",", ".") : s;
    var n = Number(s); return isFinite(n) && n > 0 ? n : null;
  }
  function cobrar(p) {
    var box = el("div", "cobrar");
    box.appendChild(el("span", "", "Receber: " + total(p)));
    box.appendChild(el("span", "", p.pagamento || "Pagamento a combinar"));
    if (p.pagamento === "Dinheiro") {
      var v = valor(p.troco);
      var txt = !p.troco ? "Cliente não pediu troco." : v && v > p.total && !p.consultar
        ? "Troco para " + reais(v) + ": leve " + reais(v - p.total) + " de troco."
        : "Troco para " + p.troco + ".";
      box.appendChild(el("span", "troco", txt));
    }
    return box;
  }
  function itens(p) {
    var d = el("details"), n = 0;
    p.itens.forEach(function (i) { n += i.q; });
    d.appendChild(el("summary", "", "Conferir a sacola (" + n + (n > 1 ? " itens)" : " item)")));
    var ul = el("ul");
    p.itens.forEach(function (i) {
      var li = el("li", "", i.q + "x " + i.nome + (i.opcao ? " (" + i.opcao + ")" : ""));
      if (i.obs) li.appendChild(el("small", "", i.obs));
      ul.appendChild(li);
    });
    d.appendChild(ul);
    return d;
  }
  function principal(txt, cls, p, acao) {
    var b = el("button", "btn principal " + cls, txt); b.type = "button";
    b.addEventListener("click", function () { b.disabled = true; agir(p, acao); });
    return b;
  }
  function agir(p, acao) {
    api("/api/motoboy/" + p.id, { method: "PATCH", body: JSON.stringify({ acao: acao }) })
      .then(function (j) {
        Object.assign(p, j.pedido);
        vistos[p.id] = etapa(p);
        desenhar();
        if (acao === "saiu") avisar("Boa entrega! Toque em “Avisar que saiu” para mandar mensagem ao cliente.", true);
        if (acao === "entregue") avisar("#" + p.codigo + " entregue ✓" + (AJ.avaliacao ? " Toque na ⭐ para pedir a avaliação." : ""), true);
      })
      .catch(function (e) { avisar(e.message || "Não deu certo. Tente de novo."); carregar(); });
  }

  function encerrados(fim, canc) {
    var s = el("section", "secao"), h = el("h2", "", "✓ Encerrados hoje");
    h.appendChild(el("span", "n", String(fim.length))); s.appendChild(h);
    var dinheiro = 0, ganhos = 0, semTaxa = 0;
    fim.forEach(function (p) { if (p.pagamento === "Dinheiro") dinheiro += p.total; if (p.taxa != null) ganhos += p.taxa; else semTaxa++; });
    var gd = el("div", "ganhos-dia"), ga = el("div");
    ga.appendChild(el("small", "", "Seus ganhos hoje")); ga.appendChild(el("div", "valor", reais(ganhos)));
    gd.appendChild(ga);
    gd.appendChild(el("div", "lado", fim.length + (fim.length === 1 ? " entrega" : " entregas") + (semTaxa ? " · " + semTaxa + " a combinar" : "")));
    s.appendChild(gd);
    if (dinheiro) {
      var t = el("div", "turno");
      t.appendChild(el("b", "", reais(dinheiro)));
      t.appendChild(document.createTextNode(" recebidos em dinheiro dos clientes (para acertar no caixa)"));
      s.appendChild(t);
    }
    fim.concat(canc).sort(function (a, b) { return b.atualizado - a.atualizado; }).forEach(function (p) {
      var l = el("div", "fim-linha" + (p.status === "cancelado" ? " cancelado" : ""));
      l.appendChild(el("span", "", "#" + p.codigo + " · " + (p.cliente || "Sem nome")));
      var dir = el("span", "", p.status === "cancelado" ? "Cancelado" : hora(p.atualizado));
      l.appendChild(dir);
      var dz = String(p.telefone || "").replace(/\D/g, "");
      if (p.status === "finalizado" && AJ.avaliacao && dz.length >= 10) {
        var av = el("a", "btn leve", "⭐"); av.target = "_blank"; av.rel = "noopener";
        av.setAttribute("aria-label", "Pedir avaliação no Google para " + (p.cliente || "o cliente"));
        av.href = "https://wa.me/" + (dz.length <= 11 ? "55" + dz : dz) + "?text=" + encodeURIComponent("Olá" + (p.cliente ? ", " + String(p.cliente).split(" ")[0] : "") +
          "! Obrigado pelo pedido na " + LOJA.nome + ". Se gostou, deixa sua avaliação no Google? Ajuda muito: " + AJ.avaliacao);
        l.appendChild(av);
      }
      if (p.status === "finalizado" && p.saiu && minutos(p.atualizado) < 30) {
        var b = el("button", "btn leve", "Desfazer"); b.type = "button";
        b.setAttribute("aria-label", "Desfazer entrega do pedido " + p.codigo);
        b.addEventListener("click", function () { agir(p, "voltar"); });
        l.appendChild(b);
      }
      s.appendChild(l);
    });
    return s;
  }

  // Pedido pronto que o motoboy ainda não confirmou: faixa verde, som e vibração repetidos.
  function alarme(prontos) {
    var novos = prontos.filter(function (p) { return !ciente[p.id]; }), a = $("#alarme");
    a.hidden = !novos.length;
    if (!novos.length) return;
    $("#alarme-tit").textContent = novos.length > 1 ? novos.length + " pedidos prontos!" : "Pedido #" + novos[0].codigo + " pronto!";
    var soma = 0; novos.forEach(function (p) { soma += p.taxa || 0; });
    $("#alarme-sub").textContent = "Venha retirar no balcão" + (soma ? " · " + reais(soma) + " pra você" : "");
    bipar(2);
  }
  $("#alarme-ok").addEventListener("click", function () {
    pedidos.forEach(function (p) { if (etapa(p) === "pronto") ciente[p.id] = 1; });
    localStorage.setItem("tm-moto-ok", JSON.stringify(ciente));
    $("#alarme").hidden = true;
    var alvo = document.querySelector(".ped.pronto");
    if (alvo) alvo.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  if (token) comecar(); else sair();
})();
