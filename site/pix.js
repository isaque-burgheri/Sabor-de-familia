// Pix "copia e cola" com valor (BR Code estático do Banco Central) e QR Code.
// Precisa de vendor/qrcode.js carregado antes.
(function () {
  function campo(id, valor) { valor = String(valor); return id + String(valor.length).padStart(2, "0") + valor; }
  function crc16(s) {
    var crc = 0xFFFF;
    for (var i = 0; i < s.length; i++) {
      crc ^= s.charCodeAt(i) << 8;
      for (var j = 0; j < 8; j++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }
  function limpo(t, max) { return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .-]/g, "").trim().slice(0, max); }

  // chave, nome (até 25), cidade (até 15), valor em reais, identificador (só letras e números, até 25).
  function codigo(p) {
    var conta = campo("00", "br.gov.bcb.pix") + campo("01", p.chave);
    var s = campo("00", "01") + campo("26", conta) + campo("52", "0000") + campo("53", "986");
    if (p.valor > 0) s += campo("54", Number(p.valor).toFixed(2));
    s += campo("58", "BR") + campo("59", limpo(p.nome, 25) || limpo(LOJA.padroes.pix.nome, 25)) + campo("60", limpo(p.cidade, 15) || limpo(LOJA.padroes.pix.cidade, 15));
    s += campo("62", campo("05", (String(p.id || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***"));
    s += "6304";
    return s + crc16(s);
  }
  function qr(texto) {
    var q = qrcode(0, "M"); q.addData(texto); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: "QR Code do Pix" });
  }

  // Monta a caixa do Pix: QR, botão de copiar e aviso quando a chave ainda é de exemplo.
  function caixa(pix, valor, id) {
    var d = document.createElement("div"); d.className = "pix-caixa";
    var cod = codigo({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valor: valor, id: id });
    var q = document.createElement("div"); q.className = "pix-qr"; q.innerHTML = qr(cod);
    d.appendChild(q);
    var lado = document.createElement("div"); lado.className = "pix-lado";
    var v = document.createElement("b"); v.textContent = "Pix de R$ " + Number(valor).toFixed(2).replace(".", ","); lado.appendChild(v);
    var dica = document.createElement("p"); dica.textContent = "Abra o app do banco, escolha Pix > Ler QR Code ou Copia e Cola."; lado.appendChild(dica);
    var b = document.createElement("button"); b.type = "button"; b.className = "pix-copiar"; b.textContent = "Copiar código Pix";
    b.addEventListener("click", function () {
      var ok = function () { b.textContent = "Copiado ✓"; setTimeout(function () { b.textContent = "Copiar código Pix"; }, 2500); };
      if (navigator.clipboard) navigator.clipboard.writeText(cod).then(ok, function () { prompt("Copie o código:", cod); });
      else prompt("Copie o código:", cod);
    });
    lado.appendChild(b);
    if (pix.exemplo) {
      var ex = document.createElement("p"); ex.className = "pix-exemplo";
      ex.textContent = "Pix de demonstração: a loja ainda não cadastrou a chave. Não pague por aqui; combine o Pix no WhatsApp.";
      lado.appendChild(ex);
    }
    d.appendChild(lado);
    return d;
  }

  window.Pix = { codigo: codigo, qr: qr, caixa: caixa };
})();
