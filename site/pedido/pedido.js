// Acompanhe seu pedido: /pedido/#CODIGO.chave (o link vai na mensagem do WhatsApp).
(function () {
  function $(s) { return document.querySelector(s); }
  function el(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function reais(v) { return "R$ " + Number(v).toFixed(2).replace(".", ","); }
  function hora(ms) { return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }); }

  var m = /^#?([A-Z0-9]{4})\.([a-z0-9]{8})$/.exec(location.hash);
  if (!m) { erro("Link incompleto. Abra o link que veio na mensagem do seu pedido."); return; }
  var codigo = m[1], chave = m[2], timer = null, pixFeito = false;

  function erro(t) { $("#estado").textContent = ""; $("#estado").appendChild(el("p", "erro", t)); }

  function carregar() {
    fetch("/api/acompanhar?c=" + codigo + "&k=" + chave, { cache: "no-store" })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || "Erro"); return j; }); })
      .then(desenhar)
      .catch(function (e) { if (/não encontrado|inválido/i.test(e.message)) { erro(e.message); clearInterval(timer); } else $("#vivo").textContent = "Sem conexão. Tentando de novo…"; });
  }

  function desenhar(p) {
    var ent = p.modo === "Entrega", ret = p.modo === "Retirada";
    var passos = [
      ["recebido", "Pedido recebido", "A loja já viu o seu pedido."],
      ["preparo", "Na chapa", "Seu pedido está sendo preparado."],
      ent ? ["pronto", "Pronto", "Esperando o entregador."] : ["pronto", ret ? "Pronto para retirar" : "Pronto", ret ? "Pode vir buscar!" : "Já vai para a mesa."],
      ent ? ["rota", "Saiu para entrega", "O entregador está a caminho."] : null,
      ["fim", ent ? "Entregue" : ret ? "Retirado" : "Servido", "Bom apetite!"]
    ].filter(Boolean);
    var etapa = p.status === "novo" ? "recebido" : p.status === "preparo" ? "preparo" : p.status === "pronto" ? (ent && p.saiu ? "rota" : "pronto") : p.status === "finalizado" ? "fim" : "cancelado";
    $("#cod").textContent = "Pedido #" + p.codigo + (p.cliente ? " · " + p.cliente : "");
    var ol = $("#etapas"); ol.textContent = "";
    if (etapa === "cancelado") {
      $("#titulo").textContent = "Pedido cancelado";
      $("#sub").textContent = "Se foi engano, fale com a gente no WhatsApp.";
    } else {
      var i = passos.map(function (x) { return x[0]; }).indexOf(etapa);
      $("#titulo").textContent = passos[i][1];
      $("#sub").textContent = passos[i][2] + (etapa === "rota" && p.saiu ? " Saiu às " + hora(p.saiu) + "." : "");
      passos.forEach(function (x, k) {
        var li = el("li", k < i ? "feito" : k === i ? "agora" : "", x[1]);
        if (k === 0) li.appendChild(el("small", "", "às " + hora(p.criado)));
        ol.appendChild(li);
      });
    }
    document.title = $("#titulo").textContent + " · " + LOJA.nome;
    var prev = $("#previsao"), pv = p.previsao;
    prev.hidden = !(pv && pv.totalMin > 0 && etapa !== "cancelado" && etapa !== "fim");
    if (!prev.hidden) {
      prev.textContent = etapa === "rota"
        ? "⏱️ Chegada em cerca de " + pv.totalMin + " min (estimativa pelo caminho, sem trânsito ao vivo)."
        : ent
          ? "⏱️ Previsão: cerca de " + pv.totalMin + " min até chegar (" + pv.preparoMin + " de preparo conforme a fila + " + pv.deslocamentoMin + " de caminho)."
          : "⏱️ Previsão de preparo: cerca de " + pv.preparoMin + " min, conforme a fila da cozinha.";
    }

    // Resumo do pedido.
    var ul = $("#itens"); ul.textContent = "";
    p.itens.forEach(function (it) {
      var li = el("li"), a = el("span", "", it.q + "x " + it.nome + (it.opcao ? " (" + it.opcao + ")" : ""));
      if (it.obs) a.appendChild(el("small", "", it.obs));
      li.appendChild(a); li.appendChild(el("span", "", it.preco == null ? "consultar" : reais(it.q * it.preco)));
      ul.appendChild(li);
    });
    var t = $("#totais"); t.textContent = "";
    if (ent) {
      var s = el("div", "sub2"); s.appendChild(el("span", "", "Entrega" + (p.km != null ? " (" + String(p.km).replace(".", ",") + " km)" : "")));
      s.appendChild(el("span", "", p.taxa != null ? reais(p.taxa) : "a confirmar")); t.appendChild(s);
    }
    var tt = el("div", "tot"); tt.appendChild(el("span", "", "Total")); tt.appendChild(el("span", "", reais(p.total) + (p.consultar ? " + a consultar" : "") + (ent && p.taxa == null ? " + entrega" : "")));
    t.appendChild(tt);
    if (p.pagamento) t.appendChild(el("div", "sub2", "Pagamento: " + p.pagamento));
    $("#resumo").hidden = false;

    // Pix com o valor exato (quando o total está fechado).
    var podePix = p.pagamento === "Pix" && p.status !== "cancelado" && p.status !== "finalizado" && !p.consultar && !(ent && p.taxa == null) && p.pix && p.pix.chave;
    $("#pix").hidden = !podePix;
    if (podePix && !pixFeito) { $("#pix-corpo").appendChild(Pix.caixa(p.pix, p.total, "TM" + p.codigo)); pixFeito = true; }

    // Depois de entregue: pedir a avaliação.
    $("#avaliar").hidden = !(p.status === "finalizado" && p.avaliacao);
    if (p.avaliacao) $("#avaliar-link").href = p.avaliacao;

    // Convite do cartão fidelidade, só se o programa estiver valendo.
    var fid = p.fidelidade;
    $("#fidelidade").hidden = !(fid && fid.ativo && fid.premio && p.status !== "cancelado");
    if (fid && fid.premio) $("#fidelidade-texto").textContent = "Junte " + fid.selos + " selos, um a cada pedido, e ganhe: " + fid.premio + ".";

    $("#vivo").textContent = p.status === "finalizado" || p.status === "cancelado" ? "" : "Esta página se atualiza sozinha · " + hora(p.agora);
    if ((p.status === "finalizado" || p.status === "cancelado") && timer) { clearInterval(timer); timer = null; }
  }

  carregar();
  timer = setInterval(function () { if (document.visibilityState === "visible") carregar(); }, 10000);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && timer) carregar(); });
})();
