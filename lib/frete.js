// Taxa de entrega por distância pela rua, da loja até o cliente.
// Coordenadas e regra da taxa vêm da config central (site/loja.js).
import "../site/loja.js";
const CONFIG = globalThis.LOJA;
export const REGRA = CONFIG.entrega.taxa;
export const LOJA = { lat: CONFIG.entrega.lat, lon: CONFIG.entrega.lon };

export function taxaPorKm(km) {
  if (km == null || !isFinite(km)) return null;
  return Math.round((km <= REGRA.kmBase ? REGRA.base : REGRA.base + (km - REGRA.kmBase) * REGRA.porKm) * 100) / 100;
}

const UA = { "User-Agent": "site-de-pedidos/1.0 (entregas)", "Accept-Language": "pt-BR" };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function linhaReta(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

export function limparCep(c) { const d = String(c || "").replace(/\D/g, ""); return d.length === 8 ? d : ""; }

async function viaCep(cep) {
  if (!cep) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { headers: UA });
    const j = await r.json();
    return j && !j.erro ? j : null;
  } catch (e) { return null; }
}

async function nominatim(q) {
  const u = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
    q, format: "jsonv2", limit: "1", countrycodes: "br", addressdetails: "1",
    viewbox: `${LOJA.lon - .35},${LOJA.lat + .3},${LOJA.lon + .35},${LOJA.lat - .3}`
  });
  const r = await fetch(u, { headers: UA });
  if (!r.ok) throw new Error("mapa indisponível");
  const j = await r.json();
  return j[0] || null;
}

// Rota de carro pelas ruas (serve para moto). Dois servidores gratuitos do OpenStreetMap.
async function rota(dest) {
  const trecho = `${LOJA.lon},${LOJA.lat};${dest.lon},${dest.lat}?overview=false`;
  for (const base of ["https://router.project-osrm.org/route/v1/driving/", "https://routing.openstreetmap.de/routed-car/route/v1/driving/"]) {
    try {
      const r = await fetch(base + trecho, { headers: UA });
      const j = await r.json();
      if (j.code === "Ok" && j.routes && j.routes[0]) return j.routes[0].distance / 1000;
    } catch (e) {}
  }
  return null;
}

function separar(endereco) {
  const t = String(endereco || "").replace(/\b(ap|apto|apartamento|casa|bloco|bl|sala|cj|lote|lt|quadra|qd)\.?\s*\d+[a-z]?\b/gi, "")
    .replace(/\s+/g, " ").replace(/(,\s*)+/g, ", ").trim();
  const m = /^(.*?),\s*(?:n[º°o.]*\s*)?(\d{1,5})\b(.*)$/i.exec(t) || /^(.*\D)\s(?:n[º°o.]*\s*)?(\d{1,5})\b(.*)$/i.exec(t);
  if (!m) return { rua: t.split(/[,-]/)[0].trim(), numero: "", resto: "" };
  // O que vem depois do número costuma ser o bairro ("- Itaim Paulista"); complemento (apto, casa, bloco) é descartado.
  const resto = m[3].split(/[,-]/).map((x) => x.trim()).filter((x) => x && !/^(ap|apto|apartamento|casa|bloco|bl|fundos|sala|cj|conj\.?$)/i.test(x) && !/^\d/.test(x));
  return { rua: m[1].replace(/[,\s-]+$/, "").trim(), numero: m[2], resto: resto[resto.length - 1] || "" };
}

// Encontra o endereço no mapa e mede o caminho. Resultado: { km, taxa, local, precisao } ou { erro }.
export async function calcularFrete(env, endereco, cepBruto) {
  endereco = String(endereco || "").trim().slice(0, 200);
  const cep = limparCep(cepBruto);
  if (endereco.length < 4 && !cep) return { erro: "Informe o endereço." };
  const chave = "frete:" + await resumo(endereco.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + "|" + cep);
  const guardado = env.DADOS && await env.DADOS.get(chave, "json");
  if (guardado) return guardado;

  const via = await viaCep(cep);
  const p = separar(endereco);
  // "S.Carvalho" (como vem do CEP) vira "S. Carvalho" (como está no mapa).
  const rua = (via && via.logradouro ? via.logradouro : p.rua).replace(/\.(?=\p{L})/gu, ". ");
  const bairro = via && via.bairro ? via.bairro : p.resto;
  const cidade = via && via.localidade ? via.localidade + " - " + via.uf : CONFIG.cidade + " - SP";
  // Do mais exato ao mais aproximado.
  const tentativas = [];
  if (p.numero) {
    tentativas.push([[rua, p.numero, bairro, cidade], "numero"]);
    tentativas.push([[rua, p.numero, cidade], "numero"]);
    if (via && p.rua) tentativas.push([[p.rua, p.numero, cidade], "numero"]);
  }
  tentativas.push([[rua, bairro, cidade], "rua"]);
  tentativas.push([[rua, cidade], "rua"]);
  if (bairro) tentativas.push([[bairro, cidade], "bairro"]);

  let achado = null, precisao = "", feitas = new Set();
  for (const [partes, nivel] of tentativas) {
    const q = partes.filter(Boolean).join(", ");
    if (feitas.has(q)) continue;
    if (feitas.size) await espera(1100); // regra de uso do mapa gratuito: 1 consulta por segundo
    feitas.add(q);
    let r = null;
    try { r = await nominatim(q); } catch (e) { return { erro: "O mapa não respondeu. Tente de novo em instantes." }; }
    if (!r) continue;
    const ponto = { lat: Number(r.lat), lon: Number(r.lon) };
    if (linhaReta(LOJA, ponto) > 40) continue; // achou outra cidade com o mesmo nome de rua
    achado = { ...r, ponto };
    precisao = r.address && r.address.house_number ? "numero" : nivel === "numero" ? "rua" : nivel;
    break;
  }
  let res;
  if (!achado) res = { erro: "Não achamos esse endereço no mapa." };
  else {
    const dist = await rota(achado.ponto);
    if (dist == null) return { erro: "O mapa não respondeu. Tente de novo em instantes." };
    const km = Math.round(dist * 10) / 10;
    const a = achado.address || {};
    const local = [[a.road, a.house_number].filter(Boolean).join(", "), a.suburb || a.neighbourhood || a.quarter || a.city_district].filter(Boolean).join(" · ");
    res = { km, taxa: taxaPorKm(km), local: local || achado.display_name.split(",").slice(0, 2).join(","), precisao,
      bairro: a.suburb || a.neighbourhood || a.quarter || a.city_district || "",
      // Coordenadas para a rota sugerida de entregas (arredondadas, ~10 m).
      lat: Math.round(achado.ponto.lat * 10000) / 10000, lon: Math.round(achado.ponto.lon * 10000) / 10000 };
  }
  if (env.DADOS) await env.DADOS.put(chave, JSON.stringify(res), { expirationTtl: res.erro ? 6 * 3600 : 30 * 86400 }).catch(() => {});
  return res;
}

async function resumo(t) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return btoa(String.fromCharCode(...new Uint8Array(h))).replace(/[+/=]/g, "").slice(0, 24);
}
