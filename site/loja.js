// ============================================================================
// CONFIGURAÇÃO DA LOJA — o único arquivo de identidade do sistema.
//
// Para replicar este site para outro restaurante: copie o repositório e
// edite SÓ este arquivo (mais logo/foto, cardápio e a infraestrutura nova —
// o passo a passo completo está no README, seção "Replicar para outro
// restaurante"). Nome, cores, contato, endereço, coordenadas, padrões de
// nascimento e textos do cartão Google Wallet leem daqui, tanto nas páginas
// (este arquivo é carregado no <head> de cada página) quanto na API
// (lib/*.js importa este mesmo arquivo). Não duplique estes valores em
// outro lugar.
//
// O que NÃO fica aqui:
// - Segredos (senha do painel, chaves do Google Wallet): só variáveis do
//   Cloudflare, nunca neste arquivo nem no Git.
// - O que a loja ajusta no dia a dia pelo painel (Pix, link de avaliação,
//   raio de entrega, regra do cartão fidelidade): fica no KV pelo painel;
//   aqui só estão os valores de nascimento, usados antes do primeiro ajuste.
// - Cardápio e preços: site/cardapio.json e editor do painel.
// ============================================================================
var LOJA = {
  // Nome que aparece no site, no painel, nas mensagens e no cartão.
  nome: "Sabor de Família",
  // Nome curto, para títulos apertados ("Painel · Sabor de Família").
  nomeCurto: "Sabor de Família",
  cidade: "São Paulo",
  // Endereço exibido no site (uma linha por item).
  endereco: [
    "Rua Wilson Fernando São Carvalho, 22",
    "Conjunto Habitacional Sítio Conceição",
    "São Paulo – SP, 08473-000"
  ],
  // Telefone/WhatsApp da loja: só dígitos com DDI+DDD para links wa.me,
  // e a versão bonita para exibição.
  whatsapp: "5511979572160",
  telefoneExibicao: "(11) 97957-2160",
  instagram: "",
  // Endereço público do site, sem barra no fim. É daqui que o cartão
  // Google Wallet monta os links e busca logo/foto.
  siteUrl: "https://sabor-de-familia.pages.dev",
  // Imagens da identidade, publicadas no próprio site.
  // logo: PNG quadrado (ideal 1350x1350) — é a logo do cartão Wallet.
  // hero: foto principal do site e imagem principal do cartão.
  logo: "/media/logo.svg",
  hero: "/media/hero.svg",
  heroAlt: "Sabor de Família — lanchonete e marmitex",
  // Cores da identidade. Aplicadas como variáveis CSS em todas as páginas;
  // "marrom" também é a cor de fundo do cartão Google Wallet.
  cores: {
    marrom: "#3a2410",
    brasa: "#c96a1b",
    brasaEsc: "#9a4f10",
    creme: "#f6e9d6",
    papel: "#fff8ee",
    borda: "#e6d3bb",
    texto2: "#6b4a3a",
    verde: "#1f9d55",
    vermelho: "#c0392b"
  },
  // Horário de atendimento mostrado no site (fuso da loja).
  horario: { fuso: "America/Sao_Paulo", dias: [1, 2, 3, 4, 5, 6], abreMin: 570, fechaMin: 1200, fechaTexto: "20:00" },
  // Entrega: coordenadas da loja (origem do cálculo de distância e da rota
  // do motoboy), raio padrão e regra da taxa. O raio pode ser ajustado
  // depois pelo painel; a regra da taxa muda só aqui.
  entrega: {
    lat: -23.5779172,
    lon: -46.3915718,
    raioKmPadrao: 7.2,
    taxa: { base: 5, kmBase: 3, porKm: 2 }
  },
  // Valores de nascimento dos ajustes do painel. Depois que a loja salva
  // pelo painel, vale o que está no KV, não o daqui. O Pix nasce como
  // exemplo marcado, para ninguém pagar na chave errada sem configurar.
  padroes: {
    pix: { chave: "pix-exemplo@sabordefamilia.invalid", nome: "Sabor de Familia", cidade: "Sao Paulo", exemplo: true },
    avaliacao: ""
  },
  // Cartão Google Wallet: textos da classe (igual para todos os clientes).
  // A regra (selos/prêmio/mínimo) continua sendo só do painel.
  wallet: {
    issuerName: "Sabor de Família",
    programName: "Sabor de Família",
    logoAlt: "Logo do Sabor de Família",
    // Prefixo do código de barras do cartão (QR lido no balcão).
    prefixoCodigo: "SFF:"
  }
};

// Aplica a identidade nas páginas: cores, título, textos marcados com
// data-loja e links marcados com data-loja-href. Os textos no HTML são só
// reserva para o caso de o JavaScript falhar; quem manda é esta config.
(function () {
  if (typeof document === "undefined") return;
  var vars = {
    "--marrom": LOJA.cores.marrom, "--brasa": LOJA.cores.brasa,
    "--brasa-esc": LOJA.cores.brasaEsc, "--creme": LOJA.cores.creme,
    "--papel": LOJA.cores.papel, "--borda": LOJA.cores.borda,
    "--texto2": LOJA.cores.texto2, "--verde": LOJA.cores.verde,
    "--vermelho": LOJA.cores.vermelho
  };
  for (var k in vars) document.documentElement.style.setProperty(k, vars[k]);
  function trocar(txt) {
    return String(txt)
      .replace(/\{nome\}/g, LOJA.nome)
      .replace(/\{nomeCurto\}/g, LOJA.nomeCurto)
      .replace(/\{cidade\}/g, LOJA.cidade)
      .replace(/\{whatsapp\}/g, LOJA.whatsapp)
      .replace(/\{telefone\}/g, LOJA.telefoneExibicao)
      .replace(/\{instagram\}/g, LOJA.instagram)
      .replace(/\{endereco1\}/g, LOJA.endereco[0] || "");
  }
  if (document.title) document.title = trocar(document.title);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", LOJA.cores.marrom);
  function aplicar() {
    document.querySelectorAll("[data-loja]").forEach(function (n) {
      var campo = n.getAttribute("data-loja");
      if (campo === "endereco") n.innerHTML = LOJA.endereco.join("<br>");
      else if (LOJA[campo] != null) n.textContent = LOJA[campo];
    });
    document.querySelectorAll("[data-loja-texto]").forEach(function (n) {
      n.textContent = trocar(n.getAttribute("data-loja-texto"));
    });
    document.querySelectorAll("[data-loja-href]").forEach(function (n) {
      n.href = trocar(n.getAttribute("data-loja-href"));
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", aplicar);
  else aplicar();
})();

if (typeof globalThis !== "undefined") globalThis.LOJA = LOJA;
