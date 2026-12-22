// Tela Fidelidade do painel: regra do programa, números, busca de cliente,
// resgate de prêmio, ajuste manual de selos e reemissão do link do cartão.
(function () {
  var P = window.Painel, el = P.el;
  function $(s) { return document.querySelector(s); }
  function data(ms) { return new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }); }
  var ajustes = null, clienteAtual = null;

  function kpi(rotulo, valor, nota) {
    var d = el("div", "kpi");
    d.appendChild(el("small", "", rotulo));
    d.appendChild(el("b", "", String(valor)));
    if (nota) d.appendChild(el("span", "", nota));
    return d;
  }

  function desenharNumeros(j) {
    var box = $("#fid-numeros"); box.textContent = "";
    var n = j.numeros;
    box.appendChild(kpi("Participantes", n.participantes, n.ativos + " ativos"));
    box.appendChild(kpi("Selos nos cartões", n.selosNoSaldo, n.selosDados + " dados no total"));
    box.appendChild(kpi("Prêmios esperando", n.premiosDisponiveis, "para resgatar no balcão"));
    box.appendChild(kpi("Prêmios resgatados", n.premiosResgatados));
    var erros = $("#fid-erros"); erros.textContent = "";
    if (j.erros && j.erros.length) {
      var bloco = el("section", "bloco");
      bloco.appendChild(el("h3", "", "⚠️ Falhas recentes de selo"));
      j.erros.forEach(function (e) {
        bloco.appendChild(el("p", "", data(e.criado) + " · " + e.contexto + (e.pedido_id ? " · pedido " + e.pedido_id : "") + " · " + e.erro));
      });
      erros.appendChild(bloco);
    }
  }

  function desenharWallet(w) {
    var box = $("#fid-wallet"); box.textContent = "";
    if (!w) return;
    var bloco = el("section", "bloco");
    bloco.appendChild(el("h3", "", "📱 Google Wallet"));
    if (!w.configurado) {
      bloco.appendChild(el("p", "dica", "Integração ainda não configurada: falta colocar os segredos do Google no Cloudflare (ver README). O cartão web funciona normalmente sem isso."));
    } else {
      bloco.appendChild(el("p", "", "Integração configurada · " + w.clientesComWallet + " cliente(s) com o cartão na carteira · " +
        (w.pendentes ? w.pendentes + " sincronização(ões) pendente(s)." : "nenhuma sincronização pendente.")));
      (w.pendencias || []).forEach(function (p) {
        bloco.appendChild(el("p", "dica", data(p.criado) + " · cartão " + (p.codigo || "?") + " · " + p.motivo +
          " · " + p.tentativas + " tentativa(s)" + (p.ultimo_erro ? " · " + p.ultimo_erro : "")));
      });
      if (w.pendentes) {
        var btn = el("button", "btn escuro", "Tentar sincronizar de novo"); btn.type = "button";
        btn.addEventListener("click", function () {
          btn.disabled = true;
          P.api("/api/fidelidade/painel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "reprocessar-wallet" }) })
            .then(function (j) {
              P.avisar(j.falhas ? "Ainda falhou para " + j.falhas + " cliente(s)" : "Wallet sincronizada ✓");
              abrir();
            })
            .catch(function (err) { alert(err.message); btn.disabled = false; });
        });
        bloco.appendChild(btn);
      }
    }
    box.appendChild(bloco);
  }

  function preencherRegra(regra) {
    $("#fid-ativo").checked = !!regra.ativo;
    $("#fid-selos").value = regra.selos;
    $("#fid-premio").value = regra.premio || "";
    $("#fid-minimo").value = P.precoTexto(regra.minimo || 0);
  }

  function abrir() {
    P.api("/api/fidelidade/painel").then(function (j) {
      desenharNumeros(j); desenharWallet(j.wallet); preencherRegra(j.regra);
    }).catch(function (err) { P.avisar(err.message); });
    fetch("/api/ajustes", { cache: "no-store" }).then(function (r) { return r.json(); })
      .then(function (a) { ajustes = a; }).catch(function () {});
  }

  $("#fid-salvar-regra").addEventListener("click", function () {
    var regra = {
      ativo: $("#fid-ativo").checked,
      selos: Math.round(Number($("#fid-selos").value)) || 8,
      premio: $("#fid-premio").value.trim(),
      minimo: P.lerPreco($("#fid-minimo").value) || 0
    };
    if (regra.ativo && !regra.premio) { alert("Para ligar o programa, escreva qual é o prêmio."); $("#fid-premio").focus(); return; }
    var corpo = Object.assign({}, ajustes || {}, { fidelidade: regra });
    P.api("/api/ajustes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
      .then(function (j) { ajustes = j; preencherRegra(j.fidelidade); P.avisar(regra.ativo ? "Cartão fidelidade valendo!" : "Regra salva (programa desligado)"); abrir(); })
      .catch(function (err) { alert("Não salvou: " + err.message); });
  });

  function linha(rotulo, valor) {
    var d = el("div", "par");
    d.appendChild(el("span", "", rotulo));
    d.appendChild(el("b", "", valor));
    return d;
  }

  function desenharCliente(c) {
    clienteAtual = c;
    var box = $("#fid-cliente"); box.textContent = "";
    if (!c) { box.appendChild(el("p", "dica", "Ninguém encontrado com esse telefone ou código. O cliente precisa se cadastrar em /fidelidade primeiro.")); return; }
    box.appendChild(el("h3", "", c.nome + (c.ativo ? "" : " (saiu do programa)")));
    box.appendChild(linha("Telefone", c.fone));
    box.appendChild(linha("Código do cartão", c.codigo));
    box.appendChild(linha("Selos no cartão", c.saldo + " de " + c.meta));
    box.appendChild(linha("Prêmios esperando", String(c.premiosDisponiveis.length)));
    c.premiosDisponiveis.forEach(function (p) { box.appendChild(linha("Prêmio", p.descricao)); });

    var acoes = el("div", "chips"); acoes.style.marginTop = "14px";
    var resgatar = el("button", "btn forte", "🎁 Resgatar prêmio"); resgatar.type = "button";
    resgatar.disabled = !c.premiosDisponiveis.length;
    resgatar.addEventListener("click", function () {
      if (!confirm("Confirmar o resgate de \"" + c.premiosDisponiveis[0].descricao + "\" para " + c.nome + "?")) return;
      P.api("/api/fidelidade/resgatar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: c.codigo }) })
        .then(function (j) { P.avisar("Prêmio resgatado 🎉"); desenharCliente(j.resumo); abrir(); })
        .catch(function (err) { alert(err.message); });
    });
    acoes.appendChild(resgatar);
    var reemitir = el("button", "btn", "Reemitir link do cartão"); reemitir.type = "button";
    reemitir.addEventListener("click", function () {
      if (!confirm("Gerar um link novo para " + c.nome + "?\nO link antigo para de funcionar.")) return;
      P.api("/api/fidelidade/painel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "reemitir", q: c.codigo }) })
        .then(function (j) {
          var link = location.origin + j.caminho;
          (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject())
            .then(function () { P.avisar("Link novo copiado"); }, function () { prompt("Link novo do cartão:", link); });
        })
        .catch(function (err) { alert(err.message); });
    });
    acoes.appendChild(reemitir);
    box.appendChild(acoes);

    var ajuste = el("div");
    ajuste.appendChild(el("label", "campo", "Ajustar selos na mão"));
    var linhaAjuste = el("div", "junto"); linhaAjuste.style.gridTemplateColumns = "110px 1fr auto";
    var qtd = el("input"); qtd.type = "text"; qtd.setAttribute("inputmode", "numeric"); qtd.placeholder = "+1 ou -1"; qtd.setAttribute("aria-label", "Quantidade de selos do ajuste");
    var motivo = el("input"); motivo.type = "text"; motivo.maxLength = 200; motivo.placeholder = "Motivo (obrigatório)"; motivo.setAttribute("aria-label", "Motivo do ajuste");
    var aplicar = el("button", "btn escuro", "Aplicar"); aplicar.type = "button";
    aplicar.addEventListener("click", function () {
      P.api("/api/fidelidade/ajuste", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: c.codigo, delta: Math.round(Number(qtd.value)), motivo: motivo.value })
      }).then(function (j) { P.avisar("Selos ajustados"); desenharCliente(j.resumo); abrir(); })
        .catch(function (err) { alert(err.message); });
    });
    linhaAjuste.appendChild(qtd); linhaAjuste.appendChild(motivo); linhaAjuste.appendChild(aplicar);
    ajuste.appendChild(linhaAjuste);
    box.appendChild(ajuste);

    if (c.historico && c.historico.length) {
      box.appendChild(el("label", "campo", "Histórico de selos"));
      c.historico.forEach(function (s) {
        box.appendChild(linha(
          (s.status === "ativo" ? "Selo ganho" : s.status === "usado" ? "Selo usado no prêmio" : "Selo estornado") + (s.motivo ? " · " + s.motivo : ""),
          data(s.criado)
        ));
      });
    }
  }

  function buscar() {
    var q = $("#fid-busca").value.trim();
    if (!q) { $("#fid-busca").focus(); return; }
    P.api("/api/fidelidade/painel?q=" + encodeURIComponent(q))
      .then(function (j) { desenharCliente(j.cliente); })
      .catch(function (err) { alert(err.message); });
  }
  $("#fid-buscar").addEventListener("click", buscar);
  $("#fid-busca").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); buscar(); } });

  window.Fidelidade = { abrir: abrir };
})();
