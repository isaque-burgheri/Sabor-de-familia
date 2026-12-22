import "../site/loja.js";
import { OPERACAO_PADRAO } from "./operacao.js";
const LOJA = globalThis.LOJA;

// Pedidos ficam no D1 (SQLite do Cloudflare), binding BANCO.
export const STATUS = ["novo", "preparo", "pronto", "finalizado", "cancelado"];

let pronto = null;
export function banco(env) {
  if (!pronto) {
    pronto = env.BANCO.batch([
      env.BANCO.prepare(`CREATE TABLE IF NOT EXISTS pedidos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        codigo TEXT UNIQUE NOT NULL,
        origem TEXT NOT NULL,
        status TEXT NOT NULL,
        cliente TEXT, modo TEXT, endereco TEXT, pagamento TEXT, troco TEXT, obs TEXT,
        itens TEXT NOT NULL,
        total REAL NOT NULL DEFAULT 0,
        consultar INTEGER NOT NULL DEFAULT 0,
        ip TEXT,
        criado INTEGER NOT NULL,
        atualizado INTEGER NOT NULL)`),
      env.BANCO.prepare("CREATE INDEX IF NOT EXISTS pedidos_atualizado ON pedidos(atualizado)"),
      env.BANCO.prepare("CREATE INDEX IF NOT EXISTS pedidos_ip ON pedidos(ip, criado)")
    ])
      // Tabelas antigas ganham as colunas novas aqui.
      .then(() => coluna(env, "telefone"))
      .then(() => coluna(env, "mesa"))
      .then(() => coluna(env, "fechado"))
      .then(() => coluna(env, "saiu"))
      .then(() => coluna(env, "taxa", "REAL"))
      .then(() => coluna(env, "km", "REAL"))
      .then(() => coluna(env, "chave"))
      .then(() => coluna(env, "bairro"))
      .then(() => coluna(env, "lat", "REAL"))
      .then(() => coluna(env, "lon", "REAL"))
      .then(() => coluna(env, "fone").then((nova) => nova && env.BANCO.prepare(
        // Telefone só com números, para reconhecer o cliente que volta.
        "UPDATE pedidos SET fone = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(telefone,''),' ',''),'(',''),')',''),'-',''),'+',''),'.','')"
      ).run()))
      .then(() => env.BANCO.prepare("CREATE INDEX IF NOT EXISTS pedidos_fone ON pedidos(fone)").run())
      .catch((e) => { pronto = null; throw e; });
  }
  return pronto.then(() => env.BANCO);
}

function coluna(env, nome, tipo = "TEXT") {
  return env.BANCO.prepare(`ALTER TABLE pedidos ADD COLUMN ${nome} ${tipo}`).run().then(() => true)
    .catch((e) => { if (!/duplicate column/i.test(String(e && e.message))) throw e; return false; });
}

function txt(v, max) { return String(v == null ? "" : v).trim().slice(0, max); }
function preco(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return isFinite(n) ? Math.round(Math.max(0, Math.min(10000, n)) * 100) / 100 : null;
}

export function limparPedido(b) {
  const itens = (Array.isArray(b.itens) ? b.itens : []).slice(0, 80).map((i) => ({
    q: Math.max(1, Math.min(99, Math.round(Number(i && i.q) || 1))),
    nome: txt(i && i.nome, 80),
    opcao: txt(i && i.opcao, 40),
    preco: preco(i && i.preco),
    obs: txt(i && i.obs, 200),
    pessoa: txt(i && i.pessoa, 24),
    // Estação da cozinha (chapa, fritura...). O servidor confere no cardápio.
    estacao: txt(i && i.estacao, 24).toLowerCase()
  })).filter((i) => i.nome);
  let total = 0, consultar = 0;
  itens.forEach((i) => { if (i.preco == null) consultar = 1; else total += i.q * i.preco; });
  // Taxa de entrega por km (só em entrega). null = a combinar.
  const entrega = txt(b.modo, 30) === "Entrega";
  const taxa = entrega ? preco(b.taxa) : null;
  const km = entrega && b.km != null && isFinite(Number(b.km)) ? Math.round(Math.max(0, Math.min(500, Number(b.km))) * 10) / 10 : null;
  // Coordenadas do endereço (para a rota sugerida). Arredondadas: ~10 m basta.
  const coord = (v, max) => entrega && v != null && isFinite(Number(v)) && Math.abs(Number(v)) <= max && Number(v) !== 0
    ? Math.round(Number(v) * 10000) / 10000 : null;
  const lat = coord(b.lat, 90), lon = coord(b.lon, 180);
  if (taxa != null) total += taxa;
  return {
    cliente: txt(b.cliente, 60), mesa: txt(b.mesa, 10), telefone: txt(b.telefone, 20).replace(/[^\d()+\s-]/g, ""), modo: txt(b.modo, 30), endereco: txt(b.endereco, 200),
    pagamento: txt(b.pagamento, 30), troco: txt(b.troco, 30), obs: txt(b.obs, 400),
    itens, total: Math.round(total * 100) / 100, consultar, taxa, km, lat, lon,
    fone: foneDe(b.telefone), bairro: entrega ? txt(b.bairro, 60) : ""
  };
}

// Telefone só com dígitos, sem o 55 do Brasil.
export function foneDe(t) {
  let d = String(t || "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  return d.slice(0, 13);
}
export function chaveNova() {
  let s = "";
  for (const x of crypto.getRandomValues(new Uint8Array(8))) s += "abcdefghjkmnpqrstuvwxyz23456789"[x % 31];
  return s;
}
export function chaveValida(k) { return typeof k === "string" && /^[a-z0-9]{8}$/.test(k); }

// Ajustes da loja (Pix, avaliação no Google, raio de entrega e a regra do
// cartão fidelidade), guardados no KV. A fidelidade nasce desligada: só liga
// no painel depois que a dona validar selos e prêmio.
export const AJUSTES_PADRAO = {
  pix: { ...LOJA.padroes.pix },
  avaliacao: LOJA.padroes.avaliacao,
  raioKm: LOJA.entrega.raioKmPadrao,
  fidelidade: { ativo: false, selos: 8, premio: "", minimo: 0 },
  // Cozinha/delivery em pico: nasce desligado/neutro (ver lib/operacao.js).
  operacao: { ...OPERACAO_PADRAO }
};
export async function lerAjustes(env) {
  let a = null;
  try { a = env.DADOS && await env.DADOS.get("ajustes", "json"); } catch (e) {}
  return {
    ...AJUSTES_PADRAO, ...(a || {}),
    pix: { ...AJUSTES_PADRAO.pix, ...((a && a.pix) || {}) },
    fidelidade: { ...AJUSTES_PADRAO.fidelidade, ...((a && a.fidelidade) || {}) },
    operacao: { ...AJUSTES_PADRAO.operacao, ...((a && a.operacao) || {}) }
  };
}

const LETRAS = "ACDEFHJKMNPRTUVWXY34679";
export function codigoNovo() {
  let s = "";
  for (const x of crypto.getRandomValues(new Uint8Array(4))) s += LETRAS[x % LETRAS.length];
  return s;
}
// Pedido do site: nome sempre; telefone com DDD para entrega e retirada.
export function faltaContato(p) {
  if (p.cliente.length < 2) return "Informe o nome.";
  if (p.modo !== "Comer no local" && p.telefone.replace(/\D/g, "").length < 10) return "Informe um telefone com DDD.";
  return "";
}

export function codigoValido(c) { return typeof c === "string" && /^[A-Z0-9]{4}$/.test(c); }

export async function resumoIp(ip) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tm:" + ip));
  return btoa(String.fromCharCode(...new Uint8Array(h))).slice(0, 16);
}

export function saida(r) {
  const { ip, ...resto } = r;
  return { ...resto, itens: JSON.parse(r.itens || "[]"), consultar: !!r.consultar };
}
