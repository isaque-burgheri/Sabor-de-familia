// Operação em pico: capacidade da cozinha, pausa de pedidos do site,
// previsão de tempo, taxa de pico e rota sugerida de entregas.
// Tudo nasce desligado/neutro: sem mexer nos ajustes, nada muda.
import { LOJA } from "./frete.js";

export const OPERACAO_PADRAO = {
  // Pausa manual: barra pedidos novos DO SITE (garçom/balcão continuam).
  pausado: false,
  mensagemPausa: "",
  // Limites do site: 0 = sem limite.
  limiteAtivos: 0,      // pedidos em novo/preparo ao mesmo tempo
  limiteJanela: 0,      // pedidos do site dentro da janela abaixo
  janelaMin: 30,
  // Previsão de preparo: base + por pedido na fila, até o teto.
  preparoBaseMin: 20,
  preparoPorPedidoMin: 3,
  preparoTetoMin: 60,
  // Taxa de pico na entrega: valor fixo e/ou percentual, numa janela de
  // horário (hora da loja). Zero = desligada.
  picoValor: 0,
  picoPercentual: 0,
  picoInicio: "",
  picoFim: "",
  // Tela da cozinha: minutos até amarelar / ficar vermelho.
  cozinhaAlertaMin: 15,
  cozinhaAtrasoMin: 30
};

function num(v, min, max, padrao) {
  const n = Number(v);
  return isFinite(n) ? Math.max(min, Math.min(max, n)) : padrao;
}
function inteiro(v, min, max, padrao) { return Math.round(num(v, min, max, padrao)); }
function horaOk(v) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || "")) ? String(v) : ""; }

// Aceita o que veio do painel e devolve só valores sãos, completando com
// o atual/padrão. Campo ausente mantém o atual.
export function normalizarOperacao(b, atual) {
  const a = { ...OPERACAO_PADRAO, ...(atual || {}) };
  if (!b || typeof b !== "object") return a;
  const tem = (k) => b[k] != null;
  return {
    pausado: tem("pausado") ? !!b.pausado : a.pausado,
    mensagemPausa: tem("mensagemPausa") ? String(b.mensagemPausa).trim().slice(0, 200) : a.mensagemPausa,
    limiteAtivos: tem("limiteAtivos") ? inteiro(b.limiteAtivos, 0, 500, a.limiteAtivos) : a.limiteAtivos,
    limiteJanela: tem("limiteJanela") ? inteiro(b.limiteJanela, 0, 500, a.limiteJanela) : a.limiteJanela,
    janelaMin: tem("janelaMin") ? inteiro(b.janelaMin, 5, 240, a.janelaMin) : a.janelaMin,
    preparoBaseMin: tem("preparoBaseMin") ? inteiro(b.preparoBaseMin, 1, 180, a.preparoBaseMin) : a.preparoBaseMin,
    preparoPorPedidoMin: tem("preparoPorPedidoMin") ? inteiro(b.preparoPorPedidoMin, 0, 60, a.preparoPorPedidoMin) : a.preparoPorPedidoMin,
    preparoTetoMin: tem("preparoTetoMin") ? inteiro(b.preparoTetoMin, 5, 300, a.preparoTetoMin) : a.preparoTetoMin,
    picoValor: tem("picoValor") ? Math.round(num(b.picoValor, 0, 200, a.picoValor) * 100) / 100 : a.picoValor,
    picoPercentual: tem("picoPercentual") ? inteiro(b.picoPercentual, 0, 200, a.picoPercentual) : a.picoPercentual,
    picoInicio: tem("picoInicio") ? horaOk(b.picoInicio) : a.picoInicio,
    picoFim: tem("picoFim") ? horaOk(b.picoFim) : a.picoFim,
    cozinhaAlertaMin: tem("cozinhaAlertaMin") ? inteiro(b.cozinhaAlertaMin, 1, 240, a.cozinhaAlertaMin) : a.cozinhaAlertaMin,
    cozinhaAtrasoMin: tem("cozinhaAtrasoMin") ? inteiro(b.cozinhaAtrasoMin, 1, 480, a.cozinhaAtrasoMin) : a.cozinhaAtrasoMin
  };
}

// Minutos do dia no fuso da loja (America/Sao_Paulo, sem horário de verão).
export function minutosNaLoja(agora = Date.now()) {
  const d = new Date(agora - 3 * 3600e3);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
function paraMin(h) { const [a, b] = String(h).split(":").map(Number); return a * 60 + b; }

// Pico vale se houver valor/percentual e (sem janela, vale sempre;
// com janela, só dentro dela; janela virando a meia-noite funciona).
export function picoAtivo(op, agora = Date.now()) {
  const o = { ...OPERACAO_PADRAO, ...(op || {}) };
  if (!(o.picoValor > 0) && !(o.picoPercentual > 0)) return false;
  if (!o.picoInicio || !o.picoFim) return true;
  const ini = paraMin(o.picoInicio), fim = paraMin(o.picoFim), m = minutosNaLoja(agora);
  return ini <= fim ? (m >= ini && m < fim) : (m >= ini || m < fim);
}

// Taxa final com pico. Desligado: devolve a taxa exatamente como veio.
export function taxaComPico(taxa, op, agora = Date.now()) {
  if (taxa == null || !picoAtivo(op, agora)) return { taxa, extra: 0, pico: false };
  const o = { ...OPERACAO_PADRAO, ...(op || {}) };
  const extra = Math.round((o.picoValor + taxa * o.picoPercentual / 100) * 100) / 100;
  return { taxa: Math.round((taxa + extra) * 100) / 100, extra, pico: extra > 0 };
}

// Previsão honesta, sem trânsito em tempo real: preparo conforme a fila
// + deslocamento estimado pela distância (cerca de 20 km/h + 5 min).
export function previsao(op, fila, km, modo) {
  const o = { ...OPERACAO_PADRAO, ...(op || {}) };
  const preparo = Math.min(o.preparoTetoMin, o.preparoBaseMin + Math.max(0, fila || 0) * o.preparoPorPedidoMin);
  const deslocamento = modo === "Entrega" && km != null && isFinite(km) ? Math.round(5 + km * 3) : 0;
  return { preparoMin: preparo, deslocamentoMin: deslocamento, totalMin: preparo + deslocamento, fila: Math.max(0, fila || 0) };
}

// Quantos pedidos estão na cozinha agora (novo/preparo).
export async function filaCozinha(db, antesDe) {
  const sql = antesDe
    ? "SELECT COUNT(*) AS n FROM pedidos WHERE status IN ('novo','preparo') AND criado < ?"
    : "SELECT COUNT(*) AS n FROM pedidos WHERE status IN ('novo','preparo')";
  const r = antesDe ? await db.prepare(sql).bind(antesDe).first("n") : await db.prepare(sql).first("n");
  return r || 0;
}

// O site pode receber pedido novo agora? Garçom/balcão não passam por aqui.
export async function estadoCapacidade(db, op, agora = Date.now()) {
  const o = { ...OPERACAO_PADRAO, ...(op || {}) };
  const fila = await filaCozinha(db);
  const base = { fila, previsaoPreparoMin: previsao(o, fila, null, "").preparoMin };
  if (o.pausado) return { ...base, aceitando: false, motivo: o.mensagemPausa || "Estamos com os pedidos do site pausados por alguns minutos. Tente de novo já já ou fale com a gente no WhatsApp." };
  if (o.limiteAtivos > 0 && fila >= o.limiteAtivos) {
    return { ...base, aceitando: false, motivo: "A cozinha está cheia agora (" + fila + " pedidos na fila). Tente de novo em alguns minutos ou fale com a gente no WhatsApp." };
  }
  if (o.limiteJanela > 0) {
    const recentes = await db.prepare("SELECT COUNT(*) AS n FROM pedidos WHERE origem = 'site' AND status != 'cancelado' AND criado > ?")
      .bind(agora - o.janelaMin * 60e3).first("n");
    if ((recentes || 0) >= o.limiteJanela) {
      return { ...base, aceitando: false, motivo: "Recebemos muitos pedidos nos últimos " + o.janelaMin + " minutos e pausamos o site um pouquinho para dar conta. Tente de novo já já." };
    }
  }
  return { ...base, aceitando: true, motivo: "" };
}

// ---------- Rota sugerida de entregas ----------
// Vizinho mais próximo a partir da loja, com distância em linha reta
// (a rua de verdade quem decide é o Maps). Sem coordenadas, agrupa por
// bairro e mantém a ordem de chegada dentro do bairro.
export function distanciaKm(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function ponto(p) {
  const lat = Number(p.lat), lon = Number(p.lon);
  return isFinite(lat) && isFinite(lon) && lat !== 0 && lon !== 0 ? { lat, lon } : null;
}

export function rotaSugerida(pedidos) {
  const lista = (pedidos || []).filter((p) => p && p.modo === "Entrega" && ["novo", "preparo", "pronto"].includes(p.status) && !p.saiu);
  if (!lista.length) return null;
  const comPonto = lista.filter((p) => ponto(p));
  const semPonto = lista.filter((p) => !ponto(p));
  const paradas = [];
  let atual = { lat: LOJA.lat, lon: LOJA.lon }, restantes = comPonto.slice(), totalKm = 0;
  while (restantes.length) {
    let melhor = 0, melhorKm = Infinity;
    restantes.forEach((p, i) => {
      const km = distanciaKm(atual, ponto(p));
      // Empate (mesmo prédio): quem chegou primeiro vai primeiro.
      if (km < melhorKm - 0.01 || (Math.abs(km - melhorKm) <= 0.01 && p.criado < restantes[melhor].criado)) { melhor = i; melhorKm = km; }
    });
    const p = restantes.splice(melhor, 1)[0];
    // Linha reta subestima a rua: fator 1,3, só para estimar tempo.
    const kmRua = Math.round(melhorKm * 1.3 * 10) / 10;
    totalKm += kmRua;
    paradas.push({ id: p.id, codigo: p.codigo, bairro: p.bairro || "", kmTrecho: kmRua, minTrecho: Math.max(2, Math.round(kmRua * 3)), comCoordenada: true });
    atual = ponto(p);
  }
  // Sem coordenada: junta por bairro (ordem de chegada) no fim da rota.
  semPonto.sort((a, b) => String(a.bairro || "").localeCompare(String(b.bairro || ""), "pt-BR") || a.criado - b.criado);
  semPonto.forEach((p) => paradas.push({ id: p.id, codigo: p.codigo, bairro: p.bairro || "", kmTrecho: p.km != null ? p.km : null, minTrecho: p.km != null ? Math.max(2, Math.round(p.km * 3)) : null, comCoordenada: false }));
  paradas.forEach((p, i) => { p.posicao = i + 1; });
  const porId = {};
  lista.forEach((p) => { porId[p.id] = p; });
  const destinos = paradas.map((p) => {
    const ped = porId[p.id], pt = ponto(ped);
    return pt ? pt.lat + "," + pt.lon : String(ped.endereco || "").trim();
  }).filter(Boolean);
  let link = "";
  if (destinos.length) {
    link = "https://www.google.com/maps/dir/?api=1&origin=" + encodeURIComponent(LOJA.lat + "," + LOJA.lon) +
      "&destination=" + encodeURIComponent(destinos[destinos.length - 1]) +
      (destinos.length > 1 ? "&waypoints=" + encodeURIComponent(destinos.slice(0, -1).join("|")) : "") +
      "&travelmode=driving";
  }
  const totalMin = paradas.reduce((s, p) => s + (p.minTrecho || 0), 0);
  return {
    paradas,
    ordem: paradas.map((p) => p.id),
    totalKm: Math.round(totalKm * 10) / 10,
    totalMin,
    link,
    // Agrupamento por bairro, para a loja decidir a saída de relance.
    bairros: [...new Set(paradas.map((p) => p.bairro).filter(Boolean))]
  };
}
