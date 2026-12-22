(function () {
  var ZAP = LOJA.whatsapp;
  var calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + v.toFixed(2).replace(".", ","); }
  function guardar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ler(k, padrao) { try { return JSON.parse(localStorage.getItem(k)) || padrao; } catch (e) { return padrao; } }

  // Aberto ou fechado no horário da loja (config em site/loja.js).
  var sp = new Date(new Date().toLocaleString("en-US", { timeZone: LOJA.horario.fuso }));
  var dia = sp.getDay(), min = sp.getHours() * 60 + sp.getMinutes();
  var aberto = LOJA.horario.dias.includes(dia) && min >= LOJA.horario.abreMin && min < LOJA.horario.fechaMin;
  var st = $("#status");
  st.classList.add(aberto ? "aberto" : "fechado");
  st.lastElementChild.textContent = aberto ? "Aberto agora · até " + LOJA.horario.fechaTexto : "Fechado agora";
  document.querySelectorAll("#dias li").forEach(function (li) { if (Number(li.dataset.dia) === dia) li.classList.add("hoje"); });
  $("#fora").hidden = aberto;

  // Topo fica sólido depois do hero.
  var topo = $("#topo");
  function topoSolido() { topo.classList.toggle("solido", scrollY > innerHeight * 0.6); }
  addEventListener("scroll", topoSolido, { passive: true }); topoSolido();

  // Surgimento suave dos blocos.
  if ("IntersectionObserver" in window && !calmo) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("vis"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -10% 0px" });
    document.querySelectorAll(".revela").forEach(function (n) { io.observe(n); });
  } else document.querySelectorAll(".revela").forEach(function (n) { n.classList.add("vis"); });

  // Cardápio.
  var abas = $("#abas"), cats = $("#categorias"), precosAtuais = {}, maisAtuais = {};
  function montar(dadosCardapio) {
    abas.textContent = ""; cats.textContent = ""; precosAtuais = {}; maisAtuais = {};
    dadosCardapio.categorias.forEach(function (c) {
      var itens = (c.itens || []).filter(function (it) { return it.ativo !== false && it.nome; });
      if (!itens.length) return;
      var a = el("a", abas.children.length ? "" : "ativa", c.nome); a.href = "#cat-" + c.id; abas.appendChild(a);
      var s = el("section", "cat"); s.id = "cat-" + c.id;
      s.appendChild(el("h3", "", c.nome)); if (c.texto) s.appendChild(el("p", "", c.texto));
      var g = el("div", "itens");
      itens.forEach(function (it) {
        it.opcoes = (it.opcoes || []).map(function (o) { return Array.isArray(o) ? o : [o.nome || "", o.preco == null || o.preco === "" ? null : Number(o.preco)]; });
        if (!it.opcoes.length) it.opcoes = [["", null]];
        it.opcoes.forEach(function (o) { precosAtuais[it.nome + "|" + (it.opcoes.length > 1 ? o[0] : "")] = o[1]; });
        it.adicionais = (it.adicionais || []).filter(function (a) { return a && a.nome && a.preco != null && a.preco !== ""; });
        maisAtuais[it.nome] = {}; it.adicionais.forEach(function (a) { maisAtuais[it.nome][a.nome] = Number(a.preco); });
        var b = el("button", "item" + (it.destaque ? " astro" : "") + (it.esgotado ? " esgotado" : "")); b.type = "button";
        if (it.foto) { var f = new Image(); f.className = "foto"; f.alt = ""; f.loading = "lazy"; f.src = it.foto; f.onerror = function () { f.remove(); }; b.appendChild(f); }
        if (it.tag) b.appendChild(el("span", "tag", it.tag));
        b.appendChild(el("span", "nome", it.nome));
        if (it.desc) b.appendChild(el("span", "desc", it.desc));
        var p = el("span", "preco"), precos = it.opcoes.map(function (o) { return o[1]; }).filter(function (v) { return v != null; });
        if (it.esgotado) p.textContent = "Esgotado hoje";
        else if (!precos.length) p.textContent = "Preço no WhatsApp";
        else if (it.opcoes.length > 1) { p.appendChild(el("small", "", "a partir de ")); p.appendChild(document.createTextNode(reais(Math.min.apply(null, precos)))); }
        else p.textContent = reais(precos[0]);
        b.appendChild(p);
        if (it.esgotado) { b.disabled = true; }
        else {
          var add = el("span", "add", "+"); add.setAttribute("aria-hidden", "true"); b.appendChild(add);
          b.addEventListener("click", function () { abrirFicha(it, b, c); });
        }
        b.setAttribute("aria-label", it.nome + ". " + p.textContent + (it.esgotado ? "" : ". Abrir opções"));
        g.appendChild(b);
      });
      s.appendChild(g);
      if (c.nota) s.appendChild(el("p", "aviso-combo", c.nota));
      cats.appendChild(s);
    });
    // Aba ativa conforme a rolagem.
    if ("IntersectionObserver" in window) {
      var io2 = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          abas.querySelectorAll("a").forEach(function (a) {
            var on = a.getAttribute("href") === "#" + e.target.id; a.classList.toggle("ativa", on);
            if (on && a.scrollIntoView && abas.scrollWidth > abas.clientWidth) abas.scrollTo({ left: a.offsetLeft - 20, behavior: "smooth" });
          });
        });
      }, { rootMargin: "-45% 0px -50% 0px" });
      cats.querySelectorAll(".cat").forEach(function (s) { io2.observe(s); });
    }
    acertarPedido();
  }

  // Ficha do item.
  var ficha = $("#ficha"), atual = null, origem = null, qtd = 1, tirados = [], extras = [];
  function abrirFicha(it, botao, cat) {
    atual = it; origem = botao; qtd = 1; tirados = []; extras = [];
    var mx = $("#ficha-mais"); mx.textContent = "";
    if (it.adicionais.length) {
      mx.appendChild(el("span", "rotulo-campo", "Quer adicionar?"));
      var ml = el("div", "mais-lista");
      it.adicionais.forEach(function (a) {
        var l = el("label", "mais-op"), c = el("input"); c.type = "checkbox";
        l.appendChild(c); l.appendChild(el("span", "", a.nome)); l.appendChild(el("b", "", "+ " + reais(Number(a.preco))));
        c.addEventListener("change", function () {
          var i = extras.indexOf(a.nome);
          if (c.checked && i < 0) extras.push(a.nome); if (!c.checked && i > -1) extras.splice(i, 1);
          rodape();
        });
        ml.appendChild(l);
      });
      mx.appendChild(ml);
    }
    $("#ficha-nome").textContent = it.nome;
    $("#ficha-desc").textContent = it.desc || "";
    var op = $("#ficha-opcoes"); op.textContent = "";
    if (it.opcoes.length > 1) {
      op.appendChild(el("span", "rotulo-campo", it.opcoes[0][0] === "Pequena" ? "Tamanho" : "Escolha"));
      var lista = el("div", "opcoes");
      it.opcoes.forEach(function (o, i) {
        var l = el("label", "opcao"), r = el("input"); r.type = "radio"; r.name = "opcao"; r.value = i; r.checked = !i;
        l.appendChild(r); l.appendChild(el("span", "", o[0]));
        l.appendChild(el("b", "", o[1] == null ? "consultar" : reais(o[1])));
        r.addEventListener("change", rodape);
        lista.appendChild(l);
      });
      op.appendChild(lista);
      if (cat && cat.nota && it.opcoes.some(function (o) { return /combo/i.test(o[0]); })) op.appendChild(el("p", "nota", cat.nota));
    }
    var ti = $("#ficha-tirar"); ti.textContent = "";
    if (it.tirar && it.tirar.length) {
      ti.appendChild(el("span", "rotulo-campo", "Tirar algum ingrediente?"));
      var ch = el("div", "chips");
      it.tirar.forEach(function (ing) {
        var c = el("button", "chip", "Sem " + ing); c.type = "button"; c.setAttribute("aria-pressed", "false");
        c.addEventListener("click", function () {
          var i = tirados.indexOf(ing), on = i < 0;
          if (on) tirados.push(ing); else tirados.splice(i, 1);
          c.setAttribute("aria-pressed", String(on));
        });
        ch.appendChild(c);
      });
      ti.appendChild(ch);
    }
    $("#ficha-obs").value = "";
    rodape();
    ficha.returnValue = "";
    ficha.showModal();
  }
  function opcaoAtual() { var r = ficha.querySelector("input[name=opcao]:checked"); return atual.opcoes[r ? Number(r.value) : 0]; }
  function somaExtras(nome, lista) { var t = 0, m = maisAtuais[nome] || {}; lista.forEach(function (x) { t += m[x] || 0; }); return t; }
  function rodape() {
    $("#ficha-q").textContent = qtd;
    var o = opcaoAtual();
    $("#ficha-add").textContent = o[1] == null ? "Adicionar · preço no WhatsApp" : "Adicionar · " + reais((o[1] + somaExtras(atual.nome, extras)) * qtd);
  }
  ficha.querySelectorAll("[data-q]").forEach(function (b) {
    b.addEventListener("click", function () { qtd = Math.max(1, Math.min(20, qtd + Number(b.dataset.q))); rodape(); });
  });
  ficha.addEventListener("close", function () {
    if (ficha.returnValue !== "ok" || !atual) return;
    var o = opcaoAtual(), partes = [];
    if (tirados.length) partes.push(tirados.map(function (t) { return "sem " + t; }).join(", "));
    var livre = $("#ficha-obs").value.trim(); if (livre) partes.push(livre);
    var mais = atual.adicionais.map(function (a) { return a.nome; }).filter(function (n) { return extras.indexOf(n) > -1; });
    somar({ nome: atual.nome, opcao: atual.opcoes.length > 1 ? o[0] : "", base: o[1], mais: mais, estacao: atual.estacao || "cozinha",
      preco: o[1] == null ? null : Math.round((o[1] + somaExtras(atual.nome, mais)) * 100) / 100, obs: partes.join("; ") }, qtd);
    voar(origem);
  });

  // Pedido.
  var pedido = ler("tm-pedido-2", []);
  var dados = ler("tm-dados", { modo: "Entrega", pag: "Pix", nome: "", endereco: "", troco: "", obs: "" });
  if (dados.telefone == null) dados.telefone = "";
  if (dados.cep == null) dados.cep = "";
  // Taxa de entrega calculada pela distância (resposta de /api/frete).
  var frete = { estado: "vazio" };
  function taxaEntrega() { return dados.modo === "Entrega" && frete.estado === "ok" ? frete.taxa : null; }
  function km(v) { return String(v).replace(".", ",") + " km"; }
  function chave(l) { return [l.nome, l.opcao, (l.mais || []).join("+"), l.obs].join("|"); }
  function maisTexto(l) { return (l.mais || []).length ? "+ " + l.mais.join(", + ") : ""; }
  function somar(linha, q) {
    var k = chave(linha), achou = pedido.filter(function (l) { return chave(l) === k; })[0];
    if (achou) achou.q += q; else { linha.q = q; pedido.push(linha); }
    pedido = pedido.filter(function (l) { return l.q > 0; });
    desenhar();
  }
  function desenhar() {
    var box = $("#linhas"), n = 0, total = 0, consultar = false;
    box.textContent = "";
    pedido.forEach(function (l, i) {
      n += l.q; if (l.preco == null) consultar = true; else total += l.q * l.preco;
      var d = el("div", "linha-ped");
      d.appendChild(el("span", "t", l.nome + (l.opcao ? " · " + l.opcao : "")));
      d.appendChild(el("span", "", l.preco == null ? "consultar" : reais(l.q * l.preco)));
      if (maisTexto(l)) d.appendChild(el("span", "mais", maisTexto(l)));
      if (l.obs) d.appendChild(el("span", "obs", "Obs.: " + l.obs));
      var ac = el("div", "acoes-l"), q = el("div", "qtd");
      [["−", -1, "Tirar um"], [null], ["+", 1, "Somar um"]].forEach(function (x) {
        if (!x[0]) { q.appendChild(el("output", "", String(l.q))); return; }
        var b = el("button", "", x[0]); b.type = "button"; b.setAttribute("aria-label", x[2] + " " + l.nome);
        b.addEventListener("click", function () { l.q += x[1]; pedido = pedido.filter(function (y) { return y.q > 0; }); desenhar(); });
        q.appendChild(b);
      });
      ac.appendChild(q);
      ac.appendChild(el("span", "nota", l.preco == null ? "" : reais(l.preco) + " cada"));
      d.appendChild(ac);
      box.appendChild(d);
    });
    if (!n) box.appendChild(el("p", "vazio", "Seu pedido está vazio. Escolha um item no cardápio."));
    var taxa = taxaEntrega(), ent = dados.modo === "Entrega";
    $("#total").textContent = reais(total) + (consultar ? " + a consultar" : "");
    $("#linha-entrega").hidden = !ent;
    $("#entrega-rot").textContent = taxa != null ? "Entrega (" + km(frete.km) + ")" : "Entrega";
    $("#entrega-valor").textContent = taxa != null ? reais(taxa) : frete.estado === "calc" ? "calculando…" : "informe o endereço";
    $("#total-geral").textContent = reais(total + (taxa || 0)) + (consultar ? " + a consultar" : "") + (ent && taxa == null ? " + entrega" : "");
    $("#cont").textContent = n;
    $("#barra-total").textContent = n ? n + (n > 1 ? " itens · " : " item · ") + reais(total + (taxa || 0)) : "";
    desenharFrete();
    $("#barra-pedido").classList.toggle("tem", n > 0);
    var enviar = $("#enviar");
    enviar.setAttribute("aria-disabled", String(!n));
    if (enviado && assinatura() !== enviado) { codigo = novoCodigo(); chaveLink = novaChave(); enviado = ""; }
    desenharPix(total + (taxa || 0), consultar || (ent && taxa == null));
    enviar.href = n ? "https://wa.me/" + ZAP + "?text=" + encodeURIComponent(mensagem(total, consultar)) : "#";
    guardar("tm-pedido-2", pedido);
    if (ajustes) desenharOperacao();
  }

  // Cada envio leva um código curto, que também aparece no quadro de pedidos do painel.
  function novoCodigo() {
    var a = "ACDEFHJKMNPRTUVWXY34679", s = "", r = new Uint8Array(4);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : r.forEach(function (_, i) { r[i] = Math.random() * 256; });
    r.forEach(function (x) { s += a[x % a.length]; });
    return s;
  }
  function novaChave() {
    var a = "abcdefghjkmnpqrstuvwxyz23456789", s = "", r = new Uint8Array(8);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : r.forEach(function (_, i) { r[i] = Math.random() * 256; });
    r.forEach(function (x) { s += a[x % a.length]; });
    return s;
  }
  var codigo = novoCodigo(), chaveLink = novaChave(), enviado = "", enviando = false;
  function linkPedido() { return location.origin + "/pedido/#" + codigo + "." + chaveLink; }
  function assinatura() { return JSON.stringify([pedido, dados]); }
  function registrar() {
    var corpo = {
      codigo: codigo, chave: chaveLink, cliente: dados.nome, telefone: dados.telefone, modo: dados.modo,
      endereco: dados.modo === "Entrega" ? dados.endereco : "", cep: dados.modo === "Entrega" ? dados.cep : "",
      pagamento: dados.pag, troco: dados.pag === "Dinheiro" ? dados.troco : "", obs: dados.obs,
      itens: pedido.map(function (l) { return { q: l.q, nome: l.nome, opcao: l.opcao, preco: l.preco, estacao: l.estacao || "cozinha", obs: [maisTexto(l), l.obs].filter(Boolean).join("; ") }; })
    };
    // Aguarda a confirmação do servidor: no Android, abrir o WhatsApp ao
    // mesmo tempo matava o fetch e o pedido sumia sem aviso.
    return fetch("/api/pedidos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || j.erro) throw new Error(j.erro || "HTTP " + r.status);
        });
      })
      .then(function () {
        enviado = assinatura();
        // Guarda o link para o cliente acompanhar (chip verde no topo do site).
        var meus = ler("tm-meus", []).filter(function (x) { return Date.now() - x.t < 12 * 3600e3 && x.c !== codigo; });
        meus.unshift({ c: codigo, k: chaveLink, t: Date.now() }); guardar("tm-meus", meus.slice(0, 5));
        mostrarMeuPedido();
      });
  }
  function mostrarMeuPedido() {
    var meus = ler("tm-meus", []).filter(function (x) { return Date.now() - x.t < 12 * 3600e3; }), a = $("#meu-pedido");
    a.hidden = !meus.length; if (!meus.length) return;
    a.textContent = ""; a.href = "/pedido/#" + meus[0].c + "." + meus[0].k;
    a.appendChild(document.createTextNode("🛵 Acompanhar pedido #" + meus[0].c));
    var x = el("button", "", "✕"); x.type = "button"; x.setAttribute("aria-label", "Esconder");
    x.addEventListener("click", function (e) { e.preventDefault(); guardar("tm-meus", []); a.hidden = true; });
    a.appendChild(x);
  }
  mostrarMeuPedido();
  $("#enviar").addEventListener("click", function (e) {
    e.preventDefault();
    if (enviando || !pedido.length) return;
    if (operacaoBloqueada()) { desenharOperacao(); $("#operacao-aviso").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if (!conferirContato()) return;
    var btn = $("#enviar"), zap = btn.href, texto = btn.textContent;
    enviando = true;
    btn.textContent = "Enviando pedido…";
    btn.setAttribute("aria-disabled", "true");
    btn.style.pointerEvents = "none"; btn.style.opacity = ".6";
    registrar().then(function () {
      location.href = zap;
    }).catch(function () {
      var aviso = $("#falta");
      aviso.hidden = false;
      aviso.textContent = "Não conseguimos registrar seu pedido. Confira a internet e toque em enviar de novo.";
      aviso.scrollIntoView({ behavior: "smooth", block: "center" });
    }).then(function () {
      enviando = false;
      btn.textContent = texto;
      btn.setAttribute("aria-disabled", String(!pedido.length));
      btn.style.pointerEvents = ""; btn.style.opacity = "";
    });
  });

  // Nome é obrigatório sempre; telefone, para entrega e retirada.
  function precisaTelefone() { return dados.modo !== "Comer no local"; }
  function conferirContato(semFoco) {
    var faltam = [], primeiro = null;
    var nome = $("#nome"), tel = $("#telefone");
    var nomeOk = dados.nome.trim().length >= 2;
    var end = $("#endereco"), endOk = dados.modo !== "Entrega" || (dados.endereco.trim().length >= 5 && frete.estado !== "fora");
    end.classList.toggle("erro", !endOk);
    var telOk = !precisaTelefone() || dados.telefone.replace(/\D/g, "").length >= 10;
    nome.classList.toggle("erro", !nomeOk); tel.classList.toggle("erro", !telOk);
    if (!nomeOk) { faltam.push("seu nome"); primeiro = nome; }
    if (!telOk) { faltam.push("um telefone com DDD"); primeiro = primeiro || tel; }
    if (!endOk && frete.estado === "fora") { $("#falta").hidden = false; $("#falta").textContent = "Esse endereço fica fora da nossa área de entrega. Escolha Retirada."; if (!semFoco) end.focus(); return false; }
    if (!endOk) { faltam.push("o endereço de entrega"); primeiro = primeiro || end; }
    var aviso = $("#falta");
    aviso.hidden = !faltam.length;
    if (faltam.length) { aviso.textContent = "Para enviar, informe " + faltam.join(" e ") + "."; if (!semFoco) primeiro.focus(); }
    return !faltam.length;
  }
  function limparErro() {
    var aviso = $("#falta");
    if (aviso.hidden) return;
    conferirContato(true);
  }

  function mensagem(total, consultar) {
    var m = ["*Pedido #" + codigo + " · " + LOJA.nome + "*", ""];
    pedido.forEach(function (l) {
      m.push(l.q + "x " + l.nome + (l.opcao ? " (" + l.opcao + ")" : "") + (maisTexto(l) ? " " + maisTexto(l) : "") + " — " + (l.preco == null ? "preço a consultar" : reais(l.q * l.preco)));
      if (l.obs) m.push("   Obs.: " + l.obs);
    });
    var taxa = taxaEntrega();
    if (dados.modo === "Entrega" && taxa != null) {
      m.push("", "*Itens:* " + reais(total), "*Entrega (" + km(frete.km) + "):* " + reais(taxa), "*Total:* " + reais(total + taxa) + (consultar ? " + itens a consultar" : ""));
    } else {
      m.push("", "*Total dos itens:* " + reais(total) + (consultar ? " + itens a consultar" : ""));
      if (dados.modo === "Entrega") m.push("(taxa de entrega a confirmar)");
    }
    m.push("");
    if (dados.nome.trim()) m.push("*Nome:* " + dados.nome.trim());
    if (dados.telefone.trim()) m.push("*Telefone:* " + dados.telefone.trim());
    m.push("*Receber:* " + dados.modo + (dados.modo === "Entrega" && dados.endereco.trim() ? " — " + dados.endereco.trim() + (cepOk() ? " · CEP " + cepOk() : "") : ""));
    m.push("*Pagamento:* " + dados.pag + (dados.pag === "Dinheiro" && dados.troco.trim() ? " (troco para " + dados.troco.trim() + ")" : ""));
    if (dados.obs.trim()) m.push("*Observação:* " + dados.obs.trim());
    m.push("", "Acompanhe o pedido: " + linkPedido());
    return m.join("\n");
  }

  // Dados de entrega e pagamento.
  function campos() {
    var ent = dados.modo === "Entrega", din = dados.pag === "Dinheiro";
    $("#endereco").hidden = !ent; $("#cep").hidden = !ent; $("#frete").hidden = !ent; $("#troco").hidden = !din;
    if (ent) pedirFrete(true);
    $("#telefone").placeholder = precisaTelefone() ? "Telefone com DDD *" : "Telefone com DDD (opcional)";
    $("#telefone").setAttribute("aria-required", String(precisaTelefone()));
  }
  // CEP: completa a rua sozinho e ajuda a achar o endereço no mapa.
  function cepOk() { var d = dados.cep.replace(/\D/g, ""); return d.length === 8 ? d.slice(0, 5) + "-" + d.slice(5) : ""; }
  var cepBuscado = "";
  $("#cep").addEventListener("input", function () {
    var c = $("#cep"), d = c.value.replace(/\D/g, "").slice(0, 8);
    c.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    dados.cep = c.value; guardar("tm-dados", dados);
    if (d.length === 8 && d !== cepBuscado) {
      cepBuscado = d;
      fetch("https://viacep.com.br/ws/" + d + "/json/").then(function (r) { return r.json(); }).then(function (j) {
        if (!j || j.erro || !j.logradouro) return;
        var e = $("#endereco"), rua = j.logradouro.replace(/\.(?=[A-Za-zÀ-ú])/g, ". ");
        if (!dados.endereco.trim() || dados.endereco.toLowerCase().indexOf(rua.toLowerCase().slice(0, 8)) < 0) {
          dados.endereco = rua + ", "; e.value = dados.endereco;
          e.placeholder = "Número e complemento";
          guardar("tm-dados", dados); e.focus(); e.setSelectionRange(e.value.length, e.value.length);
        }
        pedirFrete();
      }).catch(function () {});
    }
    pedirFrete();
  });
  $("#cep").value = dados.cep;

  // Calcula a entrega pouco depois que o cliente para de digitar.
  var freteTimer = 0, freteChave = "", freteSeq = 0;
  function pedirFrete(agora) {
    clearTimeout(freteTimer);
    if (dados.modo !== "Entrega") return;
    var end = dados.endereco.trim(), cep = cepOk().replace("-", "");
    var chave = end.toLowerCase() + "|" + cep;
    if (chave === freteChave && frete.estado !== "erro") return;
    if (end.length < 6 || (!/\d/.test(end) && !cep)) { frete = { estado: "vazio" }; freteChave = ""; desenhar(); return; }
    freteTimer = setTimeout(function () {
      var seq = ++freteSeq; freteChave = chave;
      frete = { estado: "calc" }; desenhar();
      fetch("/api/frete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endereco: end, cep: cep }) })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (seq !== freteSeq) return;
          frete = j.erro ? { estado: "erro", msg: j.erro } : j.fora ? { estado: "fora", km: j.km, raio: j.raioKm, local: j.local } : { estado: "ok", km: j.km, taxa: j.taxa, local: j.local, precisao: j.precisao, pico: !!j.pico, picoExtra: j.picoExtra || 0, previsaoMin: j.previsaoMin };
          desenhar(); limparErro();
        })
        .catch(function () { if (seq !== freteSeq) return; frete = { estado: "erro", msg: "Sem conexão para calcular a entrega." }; desenhar(); });
    }, agora ? 50 : 1200);
  }
  // Pix com o valor exato do pedido (só quando o total está fechado).
  var ajustes = null, pixValor = -1;
  function carregarAjustes() {
    fetch("/api/ajustes", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (j) { ajustes = j; pixValor = -1; desenharOperacao(); desenhar(); }).catch(function () {});
  }
  carregarAjustes();
  setInterval(function () { if (document.visibilityState === "visible") carregarAjustes(); }, 30000);
  // Pausa/limite da cozinha e previsão: o servidor também barra, aqui é o aviso.
  function operacaoBloqueada() { return !!(ajustes && ajustes.estado && ajustes.estado.aceitando === false); }
  function desenharOperacao() {
    var aviso = $("#operacao-aviso"), prev = $("#previsao");
    if (!aviso) return;
    var bloqueado = operacaoBloqueada();
    aviso.hidden = !bloqueado;
    if (bloqueado) aviso.textContent = "⏸️ " + (ajustes.estado.motivo || "Pedidos do site pausados por alguns minutos.");
    var enviar = $("#enviar");
    enviar.setAttribute("aria-disabled", String(bloqueado || !pedido.length));
    enviar.textContent = bloqueado ? "Pedidos pausados agora" : "Enviar pedido pelo WhatsApp";
    var min = ajustes && ajustes.estado ? ajustes.estado.previsaoPreparoMin : null;
    prev.hidden = bloqueado || !min || dados.modo === "Entrega";
    if (!prev.hidden) prev.textContent = "⏱️ Previsão de preparo: cerca de " + min + " min, conforme a fila da cozinha.";
  }
  function desenharPix(valor, aberto) {
    var box = $("#pix-box"), pode = dados.pag === "Pix" && ajustes && ajustes.pix && ajustes.pix.chave && valor > 0 && !aberto;
    box.hidden = !pode;
    if (!pode || Math.abs(valor - pixValor) < .001) return;
    pixValor = valor;
    var c = $("#pix-corpo"); c.textContent = "";
    c.appendChild(Pix.caixa(ajustes.pix, Math.round(valor * 100) / 100, "TM" + codigo));
    c.appendChild(el("p", "nota", "Depois de pagar, mande o pedido e o comprovante no WhatsApp. Você também pode pagar depois, pelo link de acompanhamento."));
  }
  function desenharFrete() {
    var f = $("#frete"); if (!f) return;
    f.className = "frete " + frete.estado; f.textContent = "";
    if (frete.estado === "ok") {
      f.appendChild(el("b", "", "🛵 Entrega: " + reais(frete.taxa)));
      f.appendChild(document.createTextNode(" · " + km(frete.km) + " até a loja"));
      f.appendChild(el("small", "", "No mapa: " + frete.local + (frete.precisao === "numero" ? "" : " (aproximado)") + ". Não é aqui? Confira o número e o CEP."));
      if (frete.pico) f.appendChild(el("small", "", "Inclui taxa de pico de " + reais(frete.picoExtra) + " neste horário."));
      if (frete.previsaoMin) f.appendChild(el("small", "", "⏱️ Previsão: cerca de " + frete.previsaoMin + " min até chegar (preparo conforme a fila + caminho, sem trânsito ao vivo)."));
    } else if (frete.estado === "fora") {
      f.className = "frete erro";
      f.appendChild(el("b", "", "Fora da área de entrega: " + km(frete.km)));
      f.appendChild(el("small", "", "Entregamos até " + km(frete.raio) + " da loja. Você pode escolher Retirada. No mapa: " + frete.local + "."));
    } else if (frete.estado === "calc") f.appendChild(document.createTextNode("Calculando a entrega…"));
    else if (frete.estado === "erro") {
      f.appendChild(el("b", "", frete.msg));
      f.appendChild(el("small", "", "Confira o endereço e o CEP. Se não der, a taxa é confirmada no WhatsApp."));
    } else f.appendChild(document.createTextNode("Digite o endereço com número (ou o CEP) para calcular a entrega."));
  }

  [["nome", "nome"], ["telefone", "telefone"], ["endereco", "endereco"], ["troco", "troco"], ["obs-geral", "obs"]].forEach(function (p) {
    var c = $("#" + p[0]); c.value = dados[p[1]] || "";
    c.addEventListener("input", function () { dados[p[1]] = c.value; guardar("tm-dados", dados); desenhar(); limparErro(); if (p[0] === "endereco") pedirFrete(); });
  });
  [["modo", "modo"], ["pag", "pag"]].forEach(function (p) {
    document.querySelectorAll("input[name=" + p[0] + "]").forEach(function (r) {
      r.checked = r.value === dados[p[1]];
      r.addEventListener("change", function () { dados[p[1]] = r.value; guardar("tm-dados", dados); campos(); desenhar(); limparErro(); });
    });
  });
  campos();

  var gaveta = $("#gaveta");
  function abrirGaveta() { gaveta.showModal(); }
  $("#abrir-sacola").addEventListener("click", abrirGaveta);
  $("#abrir-sacola-2").addEventListener("click", abrirGaveta);
  [ficha, gaveta].forEach(function (d) {
    d.addEventListener("click", function (e) { if (e.target === d) d.close("fechar"); });
  });

  // O item voa em arco até o botão do pedido.
  function voar(de) {
    var alvo = innerWidth <= 720 ? $("#barra-pedido .cta") : $("#abrir-sacola");
    function pulo() { var s = $("#abrir-sacola"); s.classList.remove("pulo"); void s.offsetWidth; s.classList.add("pulo"); }
    if (calmo || !de || !document.body.animate) return pulo();
    setTimeout(function () {
      var a = de.getBoundingClientRect(), b = alvo.getBoundingClientRect();
      if (!b.width) b = $("#abrir-sacola").getBoundingClientRect();
      var img = new Image(); img.className = "voa"; img.alt = "";
      img.src = "media/hero.svg";
      img.onerror = function () { img.removeAttribute("src"); img.style.background = "var(--brasa)"; };
      img.style.left = (a.left + a.width / 2 - 28) + "px"; img.style.top = (a.top + a.height / 2 - 28) + "px";
      document.body.appendChild(img);
      var x = b.left + b.width / 2 - a.left - a.width / 2, y = b.top + b.height / 2 - a.top - a.height / 2;
      img.animate([
        { transform: "translate(0,0) scale(1) rotate(0)" },
        { transform: "translate(" + x * .5 + "px," + (y * .5 - 160) + "px) scale(1.15) rotate(160deg)" },
        { transform: "translate(" + x + "px," + y + "px) scale(.35) rotate(320deg)", opacity: .4 }
      ], { duration: 750, easing: "cubic-bezier(.4,0,.7,1)" }).onfinish = function () { img.remove(); pulo(); };
    }, 60);
  }

  // Pedido guardado de outra visita: atualiza preços e tira itens que saíram do cardápio.
  function acertarPedido() {
    pedido = pedido.filter(function (l) {
      var k = l.nome + "|" + l.opcao; if (!(k in precosAtuais)) return false;
      var m = maisAtuais[l.nome] || {};
      l.base = precosAtuais[k]; l.mais = (l.mais || []).filter(function (x) { return x in m; });
      l.preco = l.base == null ? null : Math.round((l.base + somaExtras(l.nome, l.mais)) * 100) / 100;
      return true;
    });
    desenhar();
  }

  desenhar();
  fetch("/api/cardapio", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw r; return r.json(); })
    .then(function (d) { if (!d || !d.categorias) throw d; return d; })
    .catch(function () { return fetch("cardapio.json").then(function (r) { return r.json(); }); })
    .then(montar)
    .catch(function () { cats.appendChild(el("p", "", "Não foi possível carregar o cardápio. Peça pelo WhatsApp: " + LOJA.telefoneExibicao + ".")); });
})();
