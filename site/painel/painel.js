(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + Number(v).toFixed(2).replace(".", ","); }
  function lerPreco(t) {
    t = String(t || "").replace(/[^\d,.]/g, "");
    if (!t) return null;
    if (t.indexOf(",") > -1) t = t.replace(/\./g, "").replace(",", ".");
    var v = Number(t); return isFinite(v) ? Math.round(v * 100) / 100 : null;
  }
  function precoTexto(v) { return v == null ? "" : Number(v).toFixed(2).replace(".", ","); }
  function slug(s) { return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item"; }
  function avisar(t) { var a = $("#aviso"); a.textContent = t; a.hidden = false; clearTimeout(avisar.t); avisar.t = setTimeout(function () { a.hidden = true; }, 2600); }

  var token = localStorage.getItem("tm-token") || "";
  var dados = null, catAtual = 0;

  function api(caminho, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: "Bearer " + token }, opcoes.headers || {});
    return fetch(caminho, opcoes).then(function (r) {
      if (r.status === 401) { sair(); throw new Error("Entre de novo com a senha."); }
      return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.erro) || "Erro ao salvar."); return j; });
    });
  }

  // Login.
  $("#form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = $("#btn-entrar"), erro = $("#erro-entrar");
    b.disabled = true; erro.hidden = true;
    fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ senha: $("#senha").value }) })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.token) throw new Error(j.erro || "Não deu certo.");
        token = j.token; localStorage.setItem("tm-token", token); $("#senha").value = ""; iniciar();
      })
      .catch(function (err) { erro.textContent = err.message || "Sem conexão. Tente de novo."; erro.hidden = false; })
      .finally(function () { b.disabled = false; });
  });
  function sair() {
    token = ""; localStorage.removeItem("tm-token"); $("#app").hidden = true; $("#entrar").hidden = false;
    if (window.Pedidos) Pedidos.parar();
  }
  $("#sair").addEventListener("click", sair);

  // Telas: Pedidos e Cardápio.
  function mostrarTela(qual) {
    document.querySelectorAll(".telas button").forEach(function (b) { b.classList.toggle("ativa", b.dataset.tela === qual); });
    $("#tela-pedidos").hidden = qual !== "pedidos"; $("#tela-cardapio").hidden = qual !== "cardapio"; $("#tela-numeros").hidden = qual !== "numeros"; $("#tela-fidelidade").hidden = qual !== "fidelidade";
    if (qual === "numeros" && window.Numeros) Numeros.abrir();
    if (qual === "fidelidade" && window.Fidelidade) Fidelidade.abrir();
    $("#situacao").hidden = qual !== "cardapio";
    localStorage.setItem("tm-tela", qual);
  }
  document.querySelectorAll(".telas button").forEach(function (b) { b.addEventListener("click", function () { mostrarTela(b.dataset.tela); }); });
  var telaGuardada = localStorage.getItem("tm-tela");
  document.addEventListener("DOMContentLoaded", function () { mostrarTela(telaGuardada === "cardapio" || telaGuardada === "numeros" || telaGuardada === "fidelidade" ? telaGuardada : "pedidos"); });

  window.Painel = {
    api: function (c, o) { return api(c, o); }, el: el, reais: reais, lerPreco: lerPreco, precoTexto: precoTexto, avisar: avisar,
    cardapio: function () { return dados; }
  };

  function iniciar() {
    $("#entrar").hidden = true; $("#app").hidden = false;
    if (window.Pedidos) Pedidos.iniciar();
    fetch("/api/cardapio", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw r; return r.json(); })
      .then(function (d) { if (!d || !d.categorias) throw d; return d; })
      .catch(function () { return fetch("/cardapio.json", { cache: "no-store" }).then(function (r) { return r.json(); }); })
      .then(function (d) {
        dados = d;
        dados.categorias.forEach(function (c) { (c.itens || []).forEach(function (it) { it.opcoes = (it.opcoes || []).map(function (o) { return Array.isArray(o) ? { nome: o[0], preco: o[1] } : o; }); }); });
        desenharTudo();
      });
  }

  // Salvar o cardápio inteiro.
  var salvando = Promise.resolve();
  function salvar(msg) {
    var s = $("#situacao"); s.className = ""; s.textContent = "Salvando…";
    salvando = salvando.then(function () {
      return api("/api/cardapio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) })
        .then(function () { s.className = "ok"; s.textContent = "Tudo salvo"; if (msg) avisar(msg); })
        .catch(function (err) { s.textContent = "Não salvou"; alert("Não foi possível salvar: " + err.message + "\nConfira a internet e tente de novo."); });
    });
    return salvando;
  }

  function desenharTudo() {
    var abas = $("#abas"); abas.textContent = "";
    if (catAtual >= dados.categorias.length) catAtual = 0;
    dados.categorias.forEach(function (c, i) {
      var b = el("button", i === catAtual ? "ativa" : "", c.nome); b.type = "button";
      b.addEventListener("click", function () { catAtual = i; desenharTudo(); });
      abas.appendChild(b);
    });
    var cat = dados.categorias[catAtual];
    $("#titulo-cat").textContent = cat ? cat.nome : "Sem categorias";
    var lista = $("#lista"); lista.textContent = "";
    if (!cat) return;
    if (!cat.itens.length) lista.appendChild(el("p", "dica", "Nenhum item aqui ainda. Toque em + Novo item."));
    cat.itens.forEach(function (it, i) {
      var l = el("div", "linha" + (it.ativo === false ? " fora" : ""));
      var mini;
      if (it.foto) { mini = el("img", "mini"); mini.src = it.foto.charAt(0) === "/" ? it.foto : "/" + it.foto; mini.alt = ""; }
      else mini = el("div", "mini", "sem foto");
      l.appendChild(mini);
      var meio = el("div");
      meio.appendChild(el("b", "", it.nome));
      meio.appendChild(el("span", "precos", it.opcoes.map(function (o) { return (o.nome ? o.nome + " " : "") + (o.preco == null ? "consultar" : reais(o.preco)); }).join(" · ")));
      if (it.adicionais && it.adicionais.length) meio.appendChild(el("span", "precos", " · " + it.adicionais.length + (it.adicionais.length > 1 ? " adicionais" : " adicional")));
      meio.appendChild(el("span", "precos", " · 👨‍🍳 " + (it.estacao || "cozinha")));
      var marcas = el("div", "marcas");
      [["ativo", "No cardápio", it.ativo !== false], ["esgotado", "Esgotado hoje", !!it.esgotado]].forEach(function (m) {
        var lb = el("label"), cx = el("input"); cx.type = "checkbox"; cx.checked = m[2];
        cx.addEventListener("change", function () {
          it[m[0]] = cx.checked; desenharTudo();
          salvar(it.nome + (m[0] === "ativo" ? (cx.checked ? " voltou ao cardápio" : " saiu do cardápio") : (cx.checked ? " marcado como esgotado" : " disponível de novo")));
        });
        lb.appendChild(cx); lb.appendChild(document.createTextNode(m[1])); marcas.appendChild(lb);
      });
      meio.appendChild(marcas);
      l.appendChild(meio);
      var lado = el("div", "lado");
      [["↑", -1, "Subir"], ["↓", 1, "Descer"]].forEach(function (s) {
        var b = el("button", "seta", s[0]); b.type = "button"; b.setAttribute("aria-label", s[2] + " " + it.nome);
        var j = i + s[1]; b.disabled = j < 0 || j >= cat.itens.length;
        b.addEventListener("click", function () { var t = cat.itens[j]; cat.itens[j] = it; cat.itens[i] = t; desenharTudo(); salvar(); });
        lado.appendChild(b);
      });
      var ed = el("button", "btn escuro", "Editar"); ed.type = "button";
      ed.addEventListener("click", function () { abrirFicha(it); });
      lado.appendChild(ed);
      l.appendChild(lado);
      lista.appendChild(l);
    });
  }

  // Ficha de item.
  var ficha = $("#ficha"), editando = null, rascunho = null;
  function abrirFicha(it) {
    editando = it;
    rascunho = JSON.parse(JSON.stringify(it || { nome: "", desc: "", foto: "", tag: "", destaque: false, opcoes: [{ nome: "", preco: null }], tirar: [], ativo: true, esgotado: false }));
    $("#ficha-titulo").textContent = it ? "Editar item" : "Novo item";
    $("#excluir").hidden = !it;
    $("#f-nome").value = rascunho.nome; $("#f-desc").value = rascunho.desc || ""; $("#f-tag").value = rascunho.tag || "";
    $("#f-estacao").value = rascunho.estacao || "";
    $("#f-destaque").checked = !!rascunho.destaque;
    var sel = $("#f-cat"); sel.textContent = "";
    dados.categorias.forEach(function (c, i) { var o = el("option", "", c.nome); o.value = i; o.selected = i === catAtual; sel.appendChild(o); });
    if (!rascunho.adicionais) rascunho.adicionais = [];
    desenharFoto(); desenharOpcoes(); desenharChips(); desenharMais();
    ficha.returnValue = "";
    ficha.showModal();
  }
  function desenharFoto() {
    var p = $("#previa"), nova;
    if (rascunho.foto) { nova = el("img", "previa"); nova.src = rascunho.foto.charAt(0) === "/" ? rascunho.foto : "/" + rascunho.foto; nova.alt = "Foto do item"; }
    else nova = el("div", "previa", "Sem foto");
    nova.id = "previa"; p.replaceWith(nova);
    $("#tirar-foto").hidden = !rascunho.foto;
  }
  function desenharOpcoes() {
    var box = $("#opcoes"); box.textContent = "";
    rascunho.opcoes.forEach(function (o, i) {
      var l = el("div", "opcao-linha");
      var n = el("input"); n.type = "text"; n.value = o.nome || ""; n.placeholder = rascunho.opcoes.length > 1 ? "Ex.: Combo, Pequena" : "Opção (pode ficar vazio)"; n.setAttribute("aria-label", "Nome da opção " + (i + 1));
      n.addEventListener("input", function () { o.nome = n.value; });
      var p = el("input"); p.type = "text"; p.setAttribute("inputmode", "decimal"); p.value = precoTexto(o.preco); p.placeholder = "R$ 0,00"; p.setAttribute("aria-label", "Preço da opção " + (i + 1));
      p.addEventListener("input", function () { o.preco = lerPreco(p.value); });
      var x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Remover opção " + (i + 1)); x.disabled = rascunho.opcoes.length < 2;
      x.addEventListener("click", function () { rascunho.opcoes.splice(i, 1); desenharOpcoes(); });
      l.appendChild(n); l.appendChild(p); l.appendChild(x); box.appendChild(l);
    });
  }
  $("#mais-opcao").addEventListener("click", function () { rascunho.opcoes.push({ nome: "", preco: null }); desenharOpcoes(); });
  // Adicionais pagos ("+ bacon R$ 8,00"): somam no preço do item.
  function desenharMais() {
    var box = $("#adicionais"); box.textContent = "";
    if (!rascunho.adicionais.length) box.appendChild(el("p", "dica", "Nenhum adicional. Ex.: Bacon R$ 8,00."));
    rascunho.adicionais.forEach(function (a, i) {
      var l = el("div", "opcao-linha");
      var n = el("input"); n.type = "text"; n.value = a.nome || ""; n.placeholder = "Ex.: Bacon"; n.maxLength = 30; n.setAttribute("aria-label", "Nome do adicional " + (i + 1));
      n.addEventListener("input", function () { a.nome = n.value; });
      var p = el("input"); p.type = "text"; p.setAttribute("inputmode", "decimal"); p.value = precoTexto(a.preco); p.placeholder = "R$ 0,00"; p.setAttribute("aria-label", "Preço do adicional " + (i + 1));
      p.addEventListener("input", function () { a.preco = lerPreco(p.value); });
      var x = el("button", "x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Remover adicional " + (i + 1));
      x.addEventListener("click", function () { rascunho.adicionais.splice(i, 1); desenharMais(); });
      l.appendChild(n); l.appendChild(p); l.appendChild(x); box.appendChild(l);
    });
  }
  $("#mais-adicional").addEventListener("click", function () { rascunho.adicionais.push({ nome: "", preco: null }); desenharMais(); var i = $("#adicionais").querySelectorAll("input"); if (i.length) i[i.length - 2].focus(); });
  function desenharChips() {
    var box = $("#chips"); box.textContent = "";
    if (!rascunho.tirar.length) box.appendChild(el("span", "", "Nenhum."));
    rascunho.tirar.forEach(function (ing, i) {
      var c = el("span", "chip", "Sem " + ing), x = el("button", "", "✕"); x.type = "button"; x.setAttribute("aria-label", "Remover " + ing);
      x.addEventListener("click", function () { rascunho.tirar.splice(i, 1); desenharChips(); });
      c.appendChild(x); box.appendChild(c);
    });
  }
  function addIng() {
    var c = $("#novo-ing"), v = c.value.trim().replace(/^sem\s+/i, "").toLowerCase();
    if (v && rascunho.tirar.indexOf(v) < 0) rascunho.tirar.push(v);
    c.value = ""; c.focus(); desenharChips();
  }
  $("#add-ing").addEventListener("click", addIng);
  $("#novo-ing").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); addIng(); } });
  $("#tirar-foto").addEventListener("click", function () { rascunho.foto = ""; desenharFoto(); });

  // Foto: reduz no navegador antes de enviar.
  $("#arquivo").addEventListener("change", function () {
    var f = this.files[0]; this.value = "";
    if (!f) return;
    var salvarBtn = $("#salvar"); salvarBtn.disabled = true; salvarBtn.textContent = "Enviando foto…";
    var url = URL.createObjectURL(f), img = new Image();
    img.onload = function () {
      var max = 1400, e = Math.min(1, max / Math.max(img.width, img.height));
      var c = document.createElement("canvas"); c.width = Math.round(img.width * e); c.height = Math.round(img.height * e);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (blob) {
        api("/api/foto", { method: "POST", headers: { "Content-Type": blob.type }, body: blob })
          .then(function (j) { rascunho.foto = j.url; desenharFoto(); })
          .catch(function (err) { alert("A foto não foi enviada: " + err.message); })
          .finally(function () { salvarBtn.disabled = false; salvarBtn.textContent = "Salvar"; });
      }, "image/jpeg", 0.84);
    };
    img.onerror = function () { alert("Não consegui abrir essa imagem. Tente uma foto JPG ou PNG."); salvarBtn.disabled = false; salvarBtn.textContent = "Salvar"; };
    img.src = url;
  });

  $("#form-ficha").addEventListener("submit", function (e) {
    if (e.submitter && e.submitter.value === "salvar") {
      rascunho.nome = $("#f-nome").value.trim();
      if (!rascunho.nome) { e.preventDefault(); $("#f-nome").focus(); return; }
      rascunho.desc = $("#f-desc").value.trim(); rascunho.tag = $("#f-tag").value.trim(); rascunho.destaque = $("#f-destaque").checked;
      rascunho.estacao = $("#f-estacao").value.trim().toLowerCase() || "cozinha";
      rascunho.opcoes = rascunho.opcoes.filter(function (o, i) { return i === 0 || o.nome || o.preco != null; });
      if (rascunho.opcoes.length === 1 && !rascunho.opcoes[0].nome) rascunho.opcoes[0].nome = "";
      rascunho.adicionais = (rascunho.adicionais || []).map(function (a) { return { nome: String(a.nome || "").trim(), preco: a.preco }; }).filter(function (a) { return a.nome && a.preco != null; });
      var destino = dados.categorias[Number($("#f-cat").value)], origem = dados.categorias[catAtual];
      if (editando) {
        var i = origem.itens.indexOf(editando);
        if (destino === origem) origem.itens[i] = rascunho;
        else { origem.itens.splice(i, 1); destino.itens.push(rascunho); }
      } else {
        var base = slug(rascunho.nome), id = base, n = 2, usados = {};
        dados.categorias.forEach(function (c) { c.itens.forEach(function (x) { usados[x.id] = 1; }); });
        while (usados[id]) id = base + "-" + n++;
        rascunho.id = id;
        destino.itens.push(rascunho);
      }
      catAtual = dados.categorias.indexOf(destino);
      desenharTudo(); salvar(rascunho.nome + " salvo");
    }
  });
  $("#excluir").addEventListener("click", function () {
    if (!editando || !confirm("Excluir \"" + editando.nome + "\" do cardápio?\nSe for só por hoje, use \"Esgotado hoje\".")) return;
    var cat = dados.categorias[catAtual]; cat.itens.splice(cat.itens.indexOf(editando), 1);
    ficha.close(); desenharTudo(); salvar(editando.nome + " excluído");
  });
  $("#novo").addEventListener("click", function () { if (dados.categorias.length) abrirFicha(null); });

  // Categorias.
  var fcat = $("#ficha-cat"), catNova = false;
  function abrirCat(nova) {
    catNova = nova;
    var c = nova ? { nome: "", texto: "", nota: "" } : dados.categorias[catAtual];
    $("#c-nome").value = c.nome; $("#c-texto").value = c.texto || ""; $("#c-nota").value = c.nota || "";
    $("#excluir-cat").hidden = nova; $("#nova-cat").hidden = nova;
    if (!fcat.open) fcat.showModal();
  }
  $("#editar-cat").addEventListener("click", function () { if (dados.categorias.length) abrirCat(false); else abrirCat(true); });
  $("#nova-cat").addEventListener("click", function () { abrirCat(true); });
  fcat.querySelector("form").addEventListener("submit", function (e) {
    if (!e.submitter || e.submitter.value !== "salvar") return;
    var nome = $("#c-nome").value.trim(); if (!nome) { e.preventDefault(); return; }
    var c = catNova ? { id: slug(nome) + "-" + Date.now().toString(36).slice(-3), itens: [] } : dados.categorias[catAtual];
    c.nome = nome; c.texto = $("#c-texto").value.trim(); c.nota = $("#c-nota").value.trim();
    if (catNova) { dados.categorias.push(c); catAtual = dados.categorias.length - 1; }
    desenharTudo(); salvar("Categoria salva");
  });
  $("#excluir-cat").addEventListener("click", function () {
    var c = dados.categorias[catAtual];
    if (c.itens.length) { alert("Esta categoria ainda tem itens. Exclua ou mova os itens antes."); return; }
    if (!confirm("Excluir a categoria \"" + c.nome + "\"?")) return;
    dados.categorias.splice(catAtual, 1); catAtual = 0; fcat.close(); desenharTudo(); salvar("Categoria excluída");
  });

  if (token) document.addEventListener("DOMContentLoaded", iniciar);
})();
