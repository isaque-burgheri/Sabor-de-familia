// Cartão fidelidade do cliente: /fidelidade/#CODIGO.chave
// O link é a chave do cartão e fica guardado neste navegador.
(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + Number(v).toFixed(2).replace(".", ","); }
  function data(ms) { return new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }); }

  var guardado = null;
  try { guardado = JSON.parse(localStorage.getItem("tm-fidelidade") || "null"); } catch (e) {}
  var m = /^#?([A-Z0-9]{6})\.([a-z0-9]{16})$/.exec(location.hash);
  var codigo = m ? m[1] : (guardado && guardado.codigo) || "";
  var chave = m ? m[2] : (guardado && guardado.chave) || "";
  if (m) guardar(m[1], m[2]);

  function guardar(c, k) {
    codigo = c; chave = k;
    try { localStorage.setItem("tm-fidelidade", JSON.stringify({ codigo: c, chave: k })); } catch (e) {}
  }

  function regraTexto(r) {
    if (!r || !r.ativo || !r.premio) return "";
    return "Junte " + r.selos + " selos e ganhe: " + r.premio + ".";
  }

  function mostrarRegras(r, ul) {
    ul.textContent = "";
    if (!r) return;
    ul.appendChild(el("li", "", "Cada pedido finalizado vale 1 selo" + (r.minimo > 0 ? " em pedidos a partir de " + reais(r.minimo) : "") + "."));
    ul.appendChild(el("li", "", "Com " + r.selos + " selos, você ganha: " + (r.premio || "um prêmio da casa") + "."));
    ul.appendChild(el("li", "", "O prêmio é resgatado no balcão, mostrando o código do cartão."));
    ul.appendChild(el("li", "", "Pedido cancelado estorna o selo. Os selos são do telefone cadastrado e não transferem."));
    ul.appendChild(el("li", "", "Você pode sair do programa quando quiser; os selos ficam guardados se voltar."));
  }

  function abrirCadastro(regra) {
    $("#entrar").hidden = false;
    if (regra && regra.ativo && regra.premio) {
      $("#entrar-sub").textContent = regraTexto(regra);
      $("#aceite-texto").textContent = "Quero participar: a cada pedido finalizado ganho 1 selo" +
        (regra.minimo > 0 ? " (pedidos a partir de " + reais(regra.minimo) + ")" : "") +
        " e com " + regra.selos + " selos ganho " + regra.premio + ", resgatado no balcão pelo código do cartão.";
    }
  }

  $("#form-entrar").addEventListener("submit", function (e) {
    e.preventDefault();
    var b = $("#btn-entrar"), erro = $("#erro-entrar");
    b.disabled = true; erro.hidden = true; $("#ja-participa").hidden = true;
    fetch("/api/fidelidade/entrar", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: $("#nome").value, telefone: $("#telefone").value, aceite: $("#aceite").checked })
    }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || "Não deu certo."); return j; }); })
      .then(function (j) {
        if (j.jaParticipa) { $("#ja-participa").hidden = false; return; }
        guardar(j.codigo, j.chave);
        history.replaceState(null, "", "/fidelidade/#" + j.codigo + "." + j.chave);
        $("#entrar").hidden = true;
        carregarCartao();
      })
      .catch(function (err) { erro.textContent = err.message || "Sem conexão. Tente de novo."; erro.hidden = false; })
      .finally(function () { b.disabled = false; });
  });

  function desenharCartao(c) {
    $("#entrar").hidden = true; $("#inativo").hidden = true; $("#cartao-area").hidden = false;
    $("#quem").textContent = "Cartão de " + c.nome;
    var grade = $("#selos"); grade.textContent = "";
    for (var i = 0; i < c.meta; i++) grade.appendChild(el("div", "selo" + (i < c.saldo ? " cheio" : ""), i < c.saldo ? "★" : "☆"));
    var liberado = c.premiosDisponiveis && c.premiosDisponiveis.length;
    $("#premio-liberado").hidden = !liberado;
    if (liberado) $("#premio-liberado").textContent = "🎉 Prêmio liberado: " + c.premiosDisponiveis[0].descricao + ". Mostre o código abaixo no balcão para resgatar.";
    $("#falta").textContent = !c.ativo ? "Você saiu do programa. Seus selos estão guardados."
      : c.faltam === 0 ? "Cartão completo!"
      : "Você tem " + c.saldo + " de " + c.meta + " selos. " + (c.faltam === 1 ? "Falta só 1!" : "Faltam " + c.faltam + ".");
    $("#premio").textContent = c.premio ? "Prêmio: " + c.premio : "";
    $("#codigo").textContent = c.codigo;
    var q = qrcode(0, "M"); q.addData("TMF:" + c.codigo); q.make();
    $("#qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR Code do cartão fidelidade" });
    var ul = $("#historico"); ul.textContent = "";
    (c.historico || []).forEach(function (s) {
      var li = el("li");
      li.appendChild(el("span", "", s.status === "ativo" ? "Selo ganho" : s.status === "usado" ? "Selo usado no prêmio" : "Selo estornado"));
      li.appendChild(el("small", "", data(s.criado)));
      ul.appendChild(li);
    });
    $("#historico-caixa").hidden = !(c.historico && c.historico.length);
    mostrarRegras({ ativo: c.programaAtivo, selos: c.meta, premio: c.premio, minimo: c.minimo }, $("#regras"));
    // Botão da Wallet: só com a integração ligada, cliente ativo e Android.
    // iPhone continua usando esta página, com o mesmo saldo.
    var android = /Android/i.test(navigator.userAgent || "");
    $("#btn-wallet").hidden = !(c.googleWallet && c.ativo && android);
    $("#sair").hidden = !c.ativo;
    $("#voltar").hidden = !!c.ativo;
  }

  $("#btn-wallet").addEventListener("click", function () {
    var b = $("#btn-wallet"), erro = $("#erro-wallet");
    b.disabled = true; erro.hidden = true;
    fetch("/api/fidelidade/wallet?c=" + codigo + "&k=" + chave, { method: "POST" })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.saveUrl) throw new Error(j.erro || "Não deu certo."); return j; }); })
      .then(function (j) { location.href = j.saveUrl; })
      .catch(function (err) {
        erro.textContent = err.message || "Sem conexão. Tente de novo.";
        erro.hidden = false; b.disabled = false;
      });
  });

  function carregarCartao() {
    fetch("/api/fidelidade/cartao?c=" + codigo + "&k=" + chave, { cache: "no-store" })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || "Erro"); return j; }); })
      .then(desenharCartao)
      .catch(function () {
        // Link velho ou chave trocada no balcão: volta para o cadastro.
        try { localStorage.removeItem("tm-fidelidade"); } catch (e) {}
        codigo = ""; chave = "";
        iniciar();
      });
  }

  function mudarParticipacao(acao) {
    fetch("/api/fidelidade/cartao?c=" + codigo + "&k=" + chave, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: acao })
    }).then(function () { carregarCartao(); });
  }
  $("#sair").addEventListener("click", function () {
    if (confirm("Sair do cartão fidelidade?\nVocê para de ganhar selos, mas os que já tem ficam guardados.")) mudarParticipacao("sair");
  });
  $("#voltar").addEventListener("click", function () { mudarParticipacao("voltar"); });

  function iniciar() {
    if (codigo && chave) { carregarCartao(); return; }
    fetch("/api/ajustes", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (a) {
        var regra = a && a.fidelidade;
        if (!regra || !regra.ativo || !regra.premio) { $("#inativo").hidden = false; return; }
        abrirCadastro(regra);
      })
      .catch(function () { $("#inativo").hidden = false; });
  }
  iniciar();
})();
